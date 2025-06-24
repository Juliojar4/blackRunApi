import express, { Request, Response, NextFunction } from 'express';
import createError from 'http-errors';
import db from '../database/db';
import { checkAuth } from '../middlewares/checkAuth';
import { body, validationResult } from 'express-validator';
import { v4 as uuidv4 } from 'uuid';

const router = express.Router();

// Sanitização do carrinho
const sanitizeCartData = [
  body('eventId').isInt().withMessage('ID do evento deve ser um número inteiro.').toInt(),
  body('variationId').isInt().withMessage('ID da variação deve ser um número inteiro.').toInt(),
  body('addonIds').optional().isArray().withMessage('AddonIds devem ser um array.')
    .custom((value) => value.every((id: any) => Number.isInteger(id)) || 'Todos os addonIds devem ser números inteiros.'),
  body('quantity').optional().isInt({ min: 1 }).withMessage('Quantidade deve ser um número inteiro positivo.').toInt(),
];

// Sanitização do checkout
const sanitizeCheckoutData = [
  body('contactId').optional().isInt().withMessage('ID do contato deve ser um número inteiro.').toInt(),
  body('coupon').optional().isString().trim().withMessage('Cupom deve ser uma string.'),
];

function queryAsync(sql: string, params: any[] = []): Promise<any> {
  return new Promise((resolve, reject) => {
    db.query(sql, params, (err, results) => {
      if (err) return reject(err);
      resolve(results);
    });
  });
}

// Função para validar contato ou usuário
async function validateContact(userId: number, contactId?: number): Promise<{ contact: any, missingFields: string[] }> {
  let contact: any;
  const missingFields: string[] = [];

  if (contactId) {
    const contactResult = await queryAsync('SELECT * FROM contacts WHERE user_id = ? AND id = ?', [userId, contactId]);
    if (contactResult.length === 0) {
      throw createError(400, 'Contato não existe ou não pertence ao usuário atual.');
    }
    contact = contactResult[0];
  } else {
    const userResult = await queryAsync('SELECT * FROM users WHERE id = ?', [userId]);
    if (userResult.length === 0) {
      throw createError(400, 'Usuário não encontrado.');
    }
    contact = {
      ...userResult[0],
      emergency_contact_name: userResult[0].emergency_contact_name || null,
      emergency_contact_phone: userResult[0].emergency_contact_phone || null,
    };
  }

  // Verifica campos obrigatórios
  if (!contact.first_name) missingFields.push('nome');
  if (!contact.last_name) missingFields.push('sobrenome');
  if (!contact.cpf) missingFields.push('cpf');
  if (!contact.birth_date) missingFields.push('data nascimento');
  if (!contact.gender) missingFields.push('sexo');
  if (!contact.phone) missingFields.push('celular');
  if (!contact.email) missingFields.push('email');
  if (!contact.emergency_contact_name) missingFields.push('nome contato emergencia');
  if (!contact.emergency_contact_phone) missingFields.push('celular contato emergencia');

  return { contact, missingFields };
}

// Função para validar e calcular valores do carrinho
async function validateAndCalculateCart(eventId: number, variationId: number, addonIds: number[], quantity: number) {
    // Valida evento
    const eventResult = await queryAsync('SELECT id, maximum_capacity FROM events WHERE id = ? AND status = "publicado"', [eventId]);
    if (eventResult.length === 0) throw createError(404, 'Evento não encontrado ou indisponível.');
    const event = eventResult[0];
  
    const countResult = await queryAsync('SELECT COUNT(*) AS total FROM orders WHERE event_id = ? AND status IN ("on-hold", "pago")', [eventId]);
    if (event.maximum_capacity !== null && countResult[0].total + quantity > event.maximum_capacity) {
      throw createError(400, 'Capacidade máxima do evento atingida.');
    }
  
    // Valida variação
    const variationResult = await queryAsync('SELECT id, price, tickets_available FROM variations WHERE id = ? AND event_id = ?', [variationId, eventId]);
    if (variationResult.length === 0) throw createError(404, 'Variação não encontrada.');
    const variation = variationResult[0];  
  
    if (variation.tickets_available !== null && variation.tickets_available < quantity) {
      throw createError(400, 'Ingressos insuficientes para esta variação.');
    }
  
    // Valida addons
    let totalAddonPrice = 0;
    let validAddons: number[] = [];
    if (addonIds && addonIds.length > 0) {
      for (const addonId of addonIds) {
        const addonResult = await queryAsync('SELECT id, price, quantity_available FROM addons WHERE id = ? AND variation_id = ?', [addonId, variationId]);
        if (addonResult.length === 0) throw createError(400, `Addon ${addonId} inválido.`);
        const addon = addonResult[0];
        if (addon.quantity_available !== null && addon.quantity_available < quantity) {
          throw createError(400, `Addon ${addonId} esgotado.`);
        }
        totalAddonPrice += parseFloat(addon.price) * quantity;
        validAddons.push(addon.id);
      }
    }
  
    // Calcula valores
    const partialValue = parseFloat(variation.price) * quantity;
    const totalValue = (partialValue + totalAddonPrice).toFixed(2);
    const finalValue = totalValue; // Sem descontos no carrinho
  
    return { partialValue, totalValue, finalValue, validAddons };
  }
  
  // Rota para adicionar ou atualizar item no carrinho
  router.post('/cart', checkAuth, sanitizeCartData, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        throw createError(400, errors.array().map(e => e.msg).join(', '));
      }
  
      const { eventId, variationId, addonIds = [], quantity = 1 } = req.body;
      const userId = (req as any).user.id;
  
      // Verifica se já existe um carrinho ativo para o evento
      const existingCart = await queryAsync(
        'SELECT cart_hash FROM carts WHERE user_id = ? AND event_id = ? AND status = FALSE',
        [userId, eventId]
      );
  
      let cartHash: string;
  
      const { partialValue, totalValue, finalValue, validAddons } = await validateAndCalculateCart(eventId, variationId, addonIds, quantity);
  
      if (existingCart.length > 0) {
        // Atualiza o carrinho existente
        cartHash = existingCart[0].cart_hash;
        await queryAsync(
          'UPDATE carts SET variation_id = ?, quantity = ?, addon_ids = ?, partial_value = ?, total_value = ?, final_value = ?, discounts_applied = ? WHERE cart_hash = ? AND user_id = ?',
          [variationId, quantity, JSON.stringify(validAddons), partialValue, totalValue, finalValue, JSON.stringify(null), cartHash, userId]
        );
        res.status(200).json({ message: 'Carrinho atualizado com sucesso.', cartHash });
      } else {
        // Cria um novo carrinho
        cartHash = uuidv4();
        await queryAsync(
          'INSERT INTO carts (user_id, cart_hash, event_id, variation_id, quantity, addon_ids, partial_value, total_value, final_value, discounts_applied) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
          [userId, cartHash, eventId, variationId, quantity, JSON.stringify(validAddons), partialValue, totalValue, finalValue, JSON.stringify(null)]
        );
        res.status(201).json({ message: 'Item adicionado ao carrinho.', cartHash });
      }
    } catch (err) {
      next(err);
    }
  });
  
  // Rota para editar um item específico do carrinho
  router.put('/cart/:cartHash', checkAuth, sanitizeCartData, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        throw createError(400, errors.array().map(e => e.msg).join(', '));
      }
  
      const { cartHash } = req.params;
      const { eventId, variationId, addonIds = [], quantity = 1 } = req.body;
      const userId = (req as any).user.id;
  
      // Verifica se o carrinho existe
      const cartResult = await queryAsync(
        'SELECT * FROM carts WHERE cart_hash = ? AND user_id = ? AND status = FALSE',
        [cartHash, userId]
      );
      if (cartResult.length === 0) {
        throw createError(404, 'Carrinho não encontrado ou já processado.');
      }
  
      const { partialValue, totalValue, finalValue, validAddons } = await validateAndCalculateCart(eventId, variationId, addonIds, quantity);
  
      // Atualiza o carrinho
      await queryAsync(
        'UPDATE carts SET event_id = ?, variation_id = ?, quantity = ?, addon_ids = ?, partial_value = ?, total_value = ?, final_value = ?, discounts_applied = ? WHERE cart_hash = ? AND user_id = ?',
        [eventId, variationId, quantity, JSON.stringify(validAddons), partialValue, totalValue, finalValue, JSON.stringify(null), cartHash, userId]
      );
  
      res.status(200).json({ message: 'Carrinho atualizado com sucesso.', cartHash });
    } catch (err) {
      next(err);
    }
  });

// Rota para visualizar o carrinho
router.get('/cart', checkAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = (req as any).user.id;
    const cartItems = await queryAsync('SELECT * FROM carts WHERE user_id = ? AND status = FALSE', [userId]);
    res.status(200).json({ cart: cartItems });
  } catch (err) {
    next(err);
  }
});

// Rota para remover item do carrinho
router.delete('/cart/:cartHash', checkAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { cartHash } = req.params;
    const userId = (req as any).user.id;

    const result = await queryAsync('DELETE FROM carts WHERE cart_hash = ? AND user_id = ?', [cartHash, userId]);
    if (result.affectedRows === 0) {
      throw createError(404, 'Item do carrinho não encontrado.');
    }

    res.status(200).json({ message: 'Item removido do carrinho.' });
  } catch (err) {
    next(err);
  }
});

// Rota de checkout
router.post('/checkout', checkAuth, sanitizeCheckoutData, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        throw createError(400, errors.array().map(e => e.msg).join(', '));
      }
  
      const { contactId, coupon } = req.body;
      const userId = (req as any).user.id;
  
      // Busca itens do carrinho
      const cartItems = await queryAsync('SELECT * FROM carts WHERE user_id = ? AND status = FALSE', [userId]);
      if (cartItems.length === 0) {
        throw createError(400, 'Carrinho vazio.');
      }
  
      // Valida contato
      const { contact, missingFields } = await validateContact(userId, contactId);
      if (missingFields.length > 0) {
        throw createError(400, `Preencha os dados: ${missingFields.join(', ')}`);
      }
  
      // Calcula idade para desconto de 60+
      const birthDate = new Date(contact.birth_date);
      const age = new Date().getFullYear() - birthDate.getFullYear();
      const isSenior = age > 60;
  
      // Inicia transação
      await queryAsync('START TRANSACTION');
  
      const orders: any[] = [];
  
      try {
        // Processa cada item do carrinho
        for (const item of cartItems) {
          const { event_id: eventId, variation_id: variationId, quantity, addon_ids, partial_value } = item;
          const addonIds = JSON.parse(addon_ids || '[]');
  
          // Revalida evento
          const eventResult = await queryAsync('SELECT id, maximum_capacity FROM events WHERE id = ? AND status = "publicado"', [eventId]);
          if (eventResult.length === 0) throw createError(404, 'Evento não encontrado ou indisponível.');
          const event = eventResult[0];
  
          const countResult = await queryAsync('SELECT COUNT(*) AS total FROM orders WHERE event_id = ? AND status IN ("on-hold", "pago")', [eventId]);
          if (event.maximum_capacity !== null && countResult[0].total + quantity > event.maximum_capacity) {
            throw createError(400, 'Capacidade máxima do evento atingida.');
          }
  
          // Revalida variação
          const variationResult = await queryAsync('SELECT id, price, tickets_available FROM variations WHERE id = ? AND event_id = ?', [variationId, eventId]);
          if (variationResult.length === 0) throw createError(404, 'Variação não encontrada.');
          const variation = variationResult[0];
  
          if (variation.tickets_available !== null && variation.tickets_available < quantity) {
            throw createError(400, 'Ingressos insuficientes para esta variação.');
          }
  
          // Revalida addons
          let totalAddonPrice = 0;
          let validAddons: number[] = [];
          if (addonIds.length > 0) {
            for (const addonId of addonIds) {
              const addonResult = await queryAsync('SELECT id, price, quantity_available FROM addons WHERE id = ? AND variation_id = ?', [addonId, variationId]);
              if (addonResult.length === 0) throw createError(400, `Addon ${addonId} inválido.`);
              const addon = addonResult[0];
              if (addon.quantity_available !== null && addon.quantity_available < quantity) {
                throw createError(400, `Addon ${addonId} esgotado.`);
              }
              totalAddonPrice += parseFloat(addon.price) * quantity;
              validAddons.push(addon.id);
            }
          }
  
          // Calcula valores
          const totalValue = (parseFloat(variation.price) * quantity + totalAddonPrice).toFixed(2); // Valor bruto (sem descontos)
          let discountAmount = 0;
          let couponUsed: any = null;
  
          // Aplica desconto para 60+
          if (isSenior) {
            discountAmount = parseFloat(variation.price) * quantity * 0.5;
            couponUsed = {
              code: '60MAIS',
              discount: '50',
              type: 'percentage',
              description: 'Desconto para maiores de 60 anos.',
            };
          } else if (coupon) {
            const couponResult = await queryAsync(
              'SELECT * FROM coupons WHERE code = ? AND status = TRUE AND expiration_date >= NOW() AND (usage_limit IS NULL OR usage_count < usage_limit)',
              [coupon]
            );
            if (couponResult.length === 0) throw createError(400, 'Cupom inválido ou indisponível.');
            const validCoupon = couponResult[0];
  
            if (validCoupon.event_id !== eventId) throw createError(400, 'Cupom não é válido para este evento.');
            if (validCoupon.usage_limit !== null && validCoupon.usage_count >= validCoupon.usage_limit) {
              throw createError(400, 'Limite de uso do cupom atingido.');
            }
  
            if (validCoupon.discount_type === 'percentage') {
              discountAmount = parseFloat(variation.price) * quantity * (parseFloat(validCoupon.discount_value) / 100);
            } else if (validCoupon.discount_type === 'fixed') {
              discountAmount = parseFloat(validCoupon.discount_value);
            }
  
            discountAmount = Math.min(discountAmount, parseFloat(variation.price) * quantity);
            couponUsed = {
              code: validCoupon.code,
              discount: validCoupon.discount_value,
              type: validCoupon.discount_type,
            };
  
            await queryAsync('UPDATE coupons SET usage_count = usage_count + 1 WHERE id = ?', [validCoupon.id]);
          }
  
          // Calcula o finalValue após o desconto
          const finalValue = (parseFloat(totalValue) - discountAmount).toFixed(2);
  
          // Configura expiração da reserva
          const reservationExpiry = new Date();
          reservationExpiry.setSeconds(0);
          reservationExpiry.setMilliseconds(0);
          reservationExpiry.setMinutes(reservationExpiry.getMinutes() + 15);
          reservationExpiry.setHours(reservationExpiry.getHours() - 3); // UTC-3
  
          // Insere o pedido
          const insertResult = await queryAsync(
            'INSERT INTO orders (user_id, event_id, variation_id, partial_value, total_value, final_value, discount, addons, discounts_applied, contact_id, status, reservation_expiry) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [
              userId,
              eventId,
              variationId,
              partial_value,
              totalValue, // Salva o valor bruto
              finalValue, // Salva o valor com desconto
              discountAmount.toFixed(2),
              JSON.stringify(validAddons),
              JSON.stringify(couponUsed),
              contactId || null,
              'on-hold',
              reservationExpiry.toISOString().slice(0, 19).replace('T', ' ')
            ]
          );
  
          // Insere dados no order_meta
          await queryAsync(
            'INSERT INTO order_meta (order_id, first_name, last_name, cpf, birth_date, gender, phone, email, emergency_contact_name, emergency_contact_phone) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [
              insertResult.insertId,
              contact.first_name,
              contact.last_name,
              contact.cpf,
              contact.birth_date,
              contact.gender,
              contact.phone,
              contact.email,
              contact.emergency_contact_name,
              contact.emergency_contact_phone
            ]
          );
  
          // Adiciona nota de sistema
          await queryAsync(
            'INSERT INTO order_notes (order_id, description, type) VALUES (?, ?, ?)',
            [insertResult.insertId, 'Pedido criado e aguardando pagamento.', 'system']
          );
  
          // Atualiza estoque
          await queryAsync('UPDATE variations SET tickets_available = tickets_available - ? WHERE id = ?', [quantity, variationId]);
          for (const addonId of validAddons) {
            await queryAsync('UPDATE addons SET quantity_available = quantity_available - ? WHERE id = ?', [quantity, addonId]);
          }
  
          orders.push({
            orderId: insertResult.insertId,
            eventId,
            variationId,
            quantity,
            addons: validAddons,
            totalValue, // Valor bruto
            discount: discountAmount.toFixed(2),
            finalValue, // Valor com desconto
            coupon: couponUsed,
            participantData: contact,
          });
        }
  
        // Marca carrinho como processado
        await queryAsync('UPDATE carts SET status = TRUE WHERE user_id = ? AND status = FALSE', [userId]);
  
        //apagar carrinho
        await queryAsync('DELETE FROM carts WHERE user_id = ?', [userId]);

        // Confirma transação
        await queryAsync('COMMIT');
  
        res.status(201).json({ message: 'Checkout concluído com sucesso!', orders });
      } catch (err) {
        await queryAsync('ROLLBACK');
        throw err;
      }
    } catch (err) {
      next(err);
    }
  });

export default router;