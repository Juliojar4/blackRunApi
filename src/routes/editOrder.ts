import express, { Request, Response, NextFunction } from 'express';
import createError from 'http-errors';
import db from '../database/db';
import { checkAuth } from '../middlewares/checkAuth';
import { checkRole } from '../middlewares/checkRole';
import { body, validationResult } from 'express-validator';
import { sanitizeText } from '../helpers/sanitizeText';

const router = express.Router();

// Sanitização e validação dos campos
const sanitizeEditOrder = [
  // Sanitiza o participant_id, garantindo que seja um inteiro válido
  body('participant_id').optional().isInt().withMessage('participant_id inválido').toInt(),

  // Sanitiza variationId, garantindo que seja um inteiro válido
  body('variationId').optional().isInt().withMessage('variationId inválido').toInt(),

  // Sanitiza addonIds, garantindo que seja um array de inteiros
  body('addonIds').optional().isArray().withMessage('addonIds deve ser um array de inteiros').custom((value) => { 
    if (Array.isArray(value)) { 
      value.forEach((addonId) => { 
        if (!Number.isInteger(addonId)) { 
          throw new Error('Cada addonId deve ser um número inteiro'); 
        } 
      }); 
    } 
    return true; 
  }),

  // Sanitiza o campo coupon, garantindo que seja uma string válida
  body('coupon').optional().isString().withMessage('O cupom deve ser uma string válida').trim().escape(),

  // Sanitiza notePrivate, removendo tags HTML e caracteres especiais
  body('notePrivate').optional().isString().withMessage('notePrivate deve ser uma string válida').trim().customSanitizer((value) => sanitizeText(value)),

  // Sanitiza noteCustomer, removendo tags HTML e caracteres especiais
  body('noteCustomer').optional().isString().withMessage('noteCustomer deve ser uma string válida').trim().customSanitizer((value) => sanitizeText(value)),
];

router.put(
  '/edit/orders/:id',
  checkAuth,
  checkRole(['admin']),
  sanitizeEditOrder,
  async (req: Request, res: Response, next: NextFunction) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return next(createError(422, { errors: errors.array() }));

    const { id } = req.params;
    const { participant_id, variationId, addonIds, coupon, status, notePrivate, noteCustomer } = req.body;

    try {
      const [orderResult]: any = await db.promise().query('SELECT * FROM orders WHERE id = ?', [id]);
      if (orderResult.length === 0) throw createError(404, 'Pedido não encontrado');

      const order = orderResult[0];

      if (order.status === 'refund') {
        throw createError(400, 'Pedidos com status "refund" não podem ser editados.');
      }
      
      if (order.status === 'cancelled') {
        const keys = Object.keys(req.body).filter(key => key !== 'status');
        
        if (status === 'refund' && keys.length === 0) {
          // Só permite alterar para "refund" e mais nada
          await db.promise().query('UPDATE orders SET status = ? WHERE id = ?', ['refund', id]);
        } else {
          // Bloqueia qualquer outra tentativa de edição
          throw createError(400, 'Pedidos com status "cancelled" só podem ser alterados para "refund", e sem alterar outros campos.');
        }
      }
      
      if (order.status === 'paid') {
        // Permite edição, mas só aceita alteração de status para "cancelled" (ou nenhuma mudança)
        if (status && status !== 'cancelled' && status !== 'paid') {
          throw createError(400, 'Pedidos com status "paid" só podem ser cancelados ou mantidos como "paid".');
        }
      }
      
        // Processa mudanças de status válidas
        if (status && status !== order.status) {
        let statusDescription = '';
  
        if (status === 'cancelled') {
        if (order.status === 'paid' || order.status === 'on-hold') {
          await db.promise().query('UPDATE orders SET status = ? WHERE id = ?', ['cancelled', id]);
          statusDescription = 'Pedido cancelado';
          } else {
            throw createError(400, 'Não é possível cancelar este pedido no status atual.');
          }
        } else if (status === 'paid') {
         if (order.status !== 'on-hold') {
           throw createError(400, 'Só é possível mover um pedido para "paid" a partir de "on-hold".');
           }
           await db.promise().query('UPDATE orders SET status = ? WHERE id = ?', ['paid', id]);
           statusDescription = 'Pedido pago';
          } else if (status === 'on-hold') {
           if (order.status === 'paid' || order.status === 'cancelled') {
             throw createError(400, 'Não é possível mover um pedido de "paid" ou "cancelled" para "on-hold".');
           }
           await db.promise().query('UPDATE orders SET status = ? WHERE id = ?', ['on-hold', id]);
         statusDescription = 'Pedido colocado em espera';
         } else if (status === 'refund') {
         // Permitindo refund apenas a partir de 'cancelled'
         if (order.status !== 'cancelled') {
            throw createError(400, 'Só é possível mover um pedido para "refund" a partir de "cancelled".');
         }
       await db.promise().query('UPDATE orders SET status = ? WHERE id = ?', ['refund', id]);
          statusDescription = 'Pedido reembolsado';
        } else {
         throw createError(400, 'Status inválido.');
        }

      // Agora, insere a nota de sistema sobre a mudança de status
        await db.promise().query(
         'INSERT INTO order_notes (order_id, description, type) VALUES (?, ?, ?)',
          [id, statusDescription, 'system']
       );
      }

      // Se o admin enviou uma nota privada (notePrivate), insere no banco
      if (notePrivate) {
        await db.promise().query(
          'INSERT INTO order_notes (order_id, description, type) VALUES (?, ?, ?)',
          [id, notePrivate, 'private']  // 'private' é o tipo da nota
        );
      }

      // Se o cliente enviou uma nota (noteCustomer), insere no banco
      if (noteCustomer) {
        await db.promise().query(
          'INSERT INTO order_notes (order_id, description, type) VALUES (?, ?, ?)',
          [id, noteCustomer, 'customer']  // 'customer' é o tipo da nota
        );
      }

      

      // Verificar a idade do participante
      const [participantResult]: any = await db.promise().query('SELECT * FROM contacts WHERE id = ?', [participant_id]);
      if (participantResult.length === 0) {
        throw createError(400, 'Participante não encontrado.');
      }

      const birthDate = participantResult[0].birth_date;
      const age = new Date().getFullYear() - new Date(birthDate).getFullYear();

      // Processa o valor total, addons, cupom, etc.
      let totalValue = 0;
      let finalValue = 0;
      let discount = 0;
      let totalAddonPrice = 0;
      let couponsUsed = order.discounts_applied;

      const currentVariationId = variationId || order.variation_id;
      const [variationResult]: any = await db
        .promise()
        .query('SELECT * FROM variations WHERE id = ? AND event_id = ?', [currentVariationId, order.event_id]);

      if (variationResult.length === 0 || variationResult[0].tickets_available <= 0) {
        throw createError(400, 'Variação inválida ou indisponível.');
      }

      // Calcular total value (sem addons)
      totalValue += parseFloat(variationResult[0].price);

      // Se houver addons, adiciona ao valor total
      const updatedAddons = addonIds || JSON.parse(order.addons || '[]');
      if (updatedAddons.length > 0) {
        for (const addonId of updatedAddons) {
          const [addonResult]: any = await db
            .promise()
            .query('SELECT * FROM addons WHERE id = ? AND variation_id = ?', [addonId, currentVariationId]);

          if (addonResult.length === 0 || addonResult[0].quantity_available <= 0) {
            throw createError(400, `Addon ${addonId} inválido ou esgotado.`);
          }

          totalAddonPrice += parseFloat(addonResult[0].price);
        }
      }

      finalValue = totalValue + totalAddonPrice; // Não aplica o desconto nos addons

      // Se o participante tem mais de 60 anos, aplica desconto de 50% na variação
      if (age > 60) {
        discount = totalValue * 0.50; // Desconto de 50% na variação
        finalValue -= discount; // Aplica o desconto diretamente na variação
        couponsUsed = JSON.stringify({
          code: '60MAIS',  // Marca que o desconto foi dado por idade
          discount: '50',
          type: 'percentage',
          description: 'Desconto para 60 anos ou mais',  // Uma descrição opcional
        }); // Marcar o cupom como usado com código '60mais'
      } else {
        // Lógica do cupom (se fornecido)
        if (coupon) {
          const [couponResult]: any = await db.promise().query('SELECT * FROM coupons WHERE code = ? AND status = 1', [coupon]);
          if (couponResult.length > 0) {
            const c = couponResult[0];
            if (c.event_id && c.event_id !== order.event_id) {
              throw createError(400, 'Cupom não é válido para este evento.');
            }

            if (c.discount_type === 'percentage') {
              discount = totalValue * (parseFloat(c.discount_value) / 100);
            } else {
              discount = parseFloat(c.discount_value);
            }

            finalValue -= discount;
            couponsUsed = JSON.stringify({ code: coupon });
          } else {
            throw createError(400, 'Cupom inválido ou indisponível');
          }
        }
      }

      // Atualizar o pedido com todos os valores calculados
      await db.promise().query(
        `UPDATE orders SET 
          variation_id = ?, 
          addons = ?, 
          final_value = ?, 
          total_value = ?, 
          discount = ?, 
          discounts_applied = ?, 
          participant_id = ? 
        WHERE id = ?`,
        [
          currentVariationId,
          JSON.stringify(updatedAddons),
          finalValue.toFixed(2),
          totalValue.toFixed(2),
          discount.toFixed(2),
          couponsUsed,
          participant_id || order.participant_id, // Atualiza participant_id se fornecido
          id,
        ]
      );

      res.status(200).json({ message: 'Pedido atualizado com sucesso.', orderId: id });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
