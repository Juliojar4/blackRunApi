import express, { Request, Response, NextFunction } from 'express';
import createError from 'http-errors';
import db from '../database/db';
import { QueryError } from 'mysql2';
import { checkAuth } from '../middlewares/checkAuth';
import { body } from 'express-validator';

const router = express.Router();

const sanitizeOrderData = [
  // Sanitização do ID do evento
  body('eventId')
    .optional()
    .isInt()
    .withMessage('ID do evento deve ser um número inteiro.')
    .toInt(),  // Sanitiza transformando em número inteiro

  // Sanitização do ID da variação
  body('variationId')
    .optional()
    .isInt()
    .withMessage('ID da variação deve ser um número inteiro.')
    .toInt(),  // Sanitiza transformando em número inteiro

  // Sanitização do array de IDs dos addons
  body('addonIds')
    .optional()
    .isArray()
    .withMessage('AddonIds devem ser um array.')
    .custom((value) => {
      if (value && value.some((addonId: any) => !Number.isInteger(addonId))) {
        throw new Error('Todos os addonIds devem ser números inteiros.');
      }
      return true;
    }),

  // Sanitização das notas (string)
  body('notes')
    .optional()
    .isString()
    .withMessage('Notas devem ser uma string.')
    .trim() // Remove espaços extras antes e depois da string
    .escape(), // Escapa caracteres especiais (como <, >, &, etc.) para prevenir XSS
];

function queryAsync(sql: string, params: any[] = []): Promise<any> {
  return new Promise((resolve, reject) => {
    db.query(sql, params, (err, results) => {
      if (err) return reject(err);
      resolve(results); // Pode ser OkPacket (INSERT) ou array (SELECT)
    });
  });
}

router.post('/neworder/', checkAuth, sanitizeOrderData, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { eventId, variationId, addonIds, coupon, notes } = req.body;
    const userId = (req as any).user.id;

    const eventResult = await queryAsync('SELECT * FROM events WHERE id = ? AND status = "publicado"', [eventId]);
    if (eventResult.length === 0) throw createError(404, 'Evento não encontrado ou indisponível.');
    const event = eventResult[0];

    // ✅ Verificação da data de abertura e fechamento
    const now = new Date();

    if (new Date(event.opening_datetime) > now) {
      throw createError(400, 'Inscrições ainda não estão abertas.');
    }

    if (new Date(event.closing_datetime) < now) {
      throw createError(400, 'Período de inscrição encerrado.');
    }

    const countResult = await queryAsync('SELECT COUNT(*) AS total FROM orders WHERE event_id = ? AND status IN ("on-hold", "pago")', [eventId]);
    if (event.maximum_capacity !== null && countResult[0].total >= event.maximum_capacity) {
      throw createError(400, 'Capacidade máxima do evento atingida.');
    }

    const variationResult = await queryAsync('SELECT * FROM variations WHERE id = ? AND event_id = ?', [variationId, eventId]);
    if (variationResult.length === 0) throw createError(404, 'Variação não encontrada.');
    const variation = variationResult[0];

    if (variation.tickets_available !== null && variation.tickets_available <= 0) {
      throw createError(400, 'Ingressos esgotados para esta variação.');
    }

    let totalAddonPrice = 0;
    let validAddons: number[] = [];

    // Processando múltiplos addons
    if (addonIds && addonIds.length > 0) {
      for (const addonId of addonIds) {
        const addonResult = await queryAsync('SELECT * FROM addons WHERE id = ? AND variation_id = ?', [addonId, variationId]);
        if (addonResult.length === 0) throw createError(400, `Addon ${addonId} inválido para esta variação.`);
        const addon = addonResult[0];

        if (addon.quantity_available !== null && addon.quantity_available <= 0) {
          throw createError(400, `Addon ${addonId} esgotado.`);
        }

        totalAddonPrice += parseFloat(addon.price);
        validAddons.push(addon.id);
      }
    }

    const totalValue = (parseFloat(variation.price) + totalAddonPrice).toFixed(2);

    const userResult = await queryAsync('SELECT first_name, last_name, cpf, birth_date FROM users WHERE id = ?', [userId]);
    const user = userResult[0];
    const userData = {
      first_name: user.first_name,
      last_name: user.last_name,
      cpf: user.cpf,
      birth_date: user.birth_date,
    };

    let discountAmount = 0;
    let couponUsed: any = null;

    if (coupon) {
      const couponResult = await queryAsync(
        'SELECT * FROM coupons WHERE code = ? AND status = TRUE AND expiration_date >= NOW() AND (usage_limit IS NULL OR usage_count < usage_limit)',
        [coupon]
      );
      if (couponResult.length === 0) throw createError(400, 'Cupom inválido ou indisponível.');
      const validCoupon = couponResult[0];

      if (validCoupon.event_id !== event.id) throw createError(400, 'Cupom não é válido para este evento.');
      if (validCoupon.usage_limit !== null && validCoupon.usage_count >= validCoupon.usage_limit) {
        throw createError(400, 'Limite de uso do cupom atingido.');
      }

      if (validCoupon.discount_type === 'percentage') {
        discountAmount = parseFloat(totalValue) * (parseFloat(validCoupon.discount_value) / 100);
      } else if (validCoupon.discount_type === 'fixed') {
        discountAmount = parseFloat(validCoupon.discount_value);
      }

      discountAmount = Math.min(discountAmount, parseFloat(totalValue));
      couponUsed = {
        code: validCoupon.code,
        discount: validCoupon.discount_value,
        type: validCoupon.discount_type,
      };

      await queryAsync('UPDATE coupons SET usage_count = usage_count + 1 WHERE id = ?', [validCoupon.id]);
    }

    const finalTotal = (parseFloat(totalValue) - discountAmount).toFixed(2);
    const reservationExpiry = new Date();
    reservationExpiry.setMinutes(reservationExpiry.getMinutes() + 15); //padrao 15 minutos 1 minuto para teste interno aqui definimos os minutos para voltarmos o estoque caso o cliente nao pague

    // Inserir o pedido
    const insertResult = await queryAsync(
      'INSERT INTO orders (user_id, event_id, variation_id, partial_value, total_value, final_value, discount, addons, coupons_used, notes, user_data, status, reservation_expiry) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [
        userId,
        eventId,
        variationId,
        parseFloat(variation.price),
        totalValue,
        finalTotal,
        discountAmount.toFixed(2),
        JSON.stringify(validAddons),
        JSON.stringify(couponUsed || null),
        notes,
        JSON.stringify(userData),
        'on-hold',
        reservationExpiry.toISOString().slice(0, 19).replace('T', ' ')
      ]
    );

    // Reduzir quantidade de variation
    await queryAsync('UPDATE variations SET tickets_available = tickets_available - 1 WHERE id = ?', [variationId]);

    // Reduzir quantidade de addons
    for (const addonId of validAddons) {
      await queryAsync('UPDATE addons SET quantity_available = quantity_available - 1 WHERE id = ?', [addonId]);
    }

    // Agendar reversão do estoque caso o pedido não seja pago
    setTimeout(async () => {
      const orderResult = await queryAsync('SELECT status, variation_id, addons FROM orders WHERE id = ?', [insertResult.insertId]);
    
      if (orderResult.length > 0) {
        const order = orderResult[0];
    
        if (order.status === 'on-hold') {
          const variationId = order.variation_id;
          const addons = JSON.parse(order.addons);
    
          console.log(`Voltando estoque do pedido ID: ${insertResult.insertId}. O pedido está "on-hold", revertendo o estoque...`);
    
          await queryAsync('UPDATE variations SET tickets_available = tickets_available + 1 WHERE id = ?', [variationId]);
    
          for (const addonId of addons) {
            await queryAsync('UPDATE addons SET quantity_available = quantity_available + 1 WHERE id = ?', [addonId]);
          }
    
          console.log(`Estoque de variação e addons revertido para o pedido ID: ${insertResult.insertId}`);
        } else if (order.status === 'paid') {
          console.log(`Pedido ID: ${insertResult.insertId} foi pago. Não é necessário voltar o estoque.`);
        } else if (order.status === 'cancelled') {
          console.log(`Pedido ID: ${insertResult.insertId} está cancelado. Estoque já deve ter sido revertido anteriormente ou não precisa de ação.`);
        } else {
          console.warn(`Pedido ID: ${insertResult.insertId} está com status desconhecido: ${order.status}`);
        }
      }
    }, reservationExpiry.getTime() - Date.now());    
    

    res.status(201).json({
      message: 'Inscrição realizada com sucesso!',
      orderId: insertResult.insertId,
      variation,
      addons: validAddons,
      user: userData,
      coupon: couponUsed,
      notes: notes || null,
      totalValue,
      discount: discountAmount.toFixed(2),
      finalValue: finalTotal,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
