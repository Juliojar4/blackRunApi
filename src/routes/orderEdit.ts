import express, { Request, Response, NextFunction } from 'express';
import createError from 'http-errors';
import db from '../database/db';
import { checkAuth } from '../middlewares/checkAuth';
import { checkRole } from '../middlewares/checkRole';
import { body, validationResult } from 'express-validator';
import { isValidCPF } from '../helpers/cpfHelper';

const router = express.Router();

const sanitizeEditOrder = [
  body('variationId').optional().isInt().withMessage('variationId inválido').toInt(),
  body('addonIds').optional().isArray().withMessage('addonIds deve ser um array de inteiros'),
  body('notes').optional().isString().trim().escape(),
  body('coupon').optional().isString().trim().escape(),
  body('userData').optional().isObject().withMessage('userData deve ser um objeto'),
];

router.put(
  '/order/edit/:id',
  checkAuth,
  checkRole(['admin']),
  sanitizeEditOrder,
  async (req: Request, res: Response, next: NextFunction) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return next(createError(422, { errors: errors.array() }));

    const { id } = req.params;
    const { variationId, addonIds, notes, coupon, userData, status } = req.body;

    try {
      const [orderResult]: any = await db.promise().query('SELECT * FROM orders WHERE id = ?', [id]);
      if (orderResult.length === 0) throw createError(404, 'Pedido não encontrado');

      const order = orderResult[0];

      if (order.status === 'cancelled') {
        throw createError(400, 'Não é possível editar pedidos com status "cancelled".');
      }
      
      if (order.status === 'paid' && (!status || status !== 'cancelled')) {
        throw createError(400, 'Pedidos com status "paid" só podem ser cancelados.');
      }
      
      if (status && status !== order.status) {
        if (status === 'cancelled') {
          // Permite cancelar pedidos "on-hold" ou "paid"
          if (order.status === 'paid' || order.status === 'on-hold') {
            await db.promise().query('UPDATE orders SET status = ? WHERE id = ?', ['cancelled', id]);
          } else {
            throw createError(400, 'Não é possível cancelar este pedido no status atual.');
          }
        } else if (status === 'paid') {
          // Permite mover de "on-hold" para "paid"
          if (order.status !== 'on-hold') {
            throw createError(400, 'Não é possível alterar o status para "paid" se o pedido não estiver em "on-hold".');
          }
          await db.promise().query('UPDATE orders SET status = ? WHERE id = ?', ['paid', id]);
        } else if (status === 'on-hold') {
          // Não permite mover "paid" ou "cancelled" para "on-hold"
          if (order.status === 'paid' || order.status === 'cancelled') {
            throw createError(400, 'Não é possível mover um pedido de "paid" ou "cancelled" para "on-hold".');
          }
          await db.promise().query('UPDATE orders SET status = ? WHERE id = ?', ['on-hold', id]);
        } else {
          throw createError(400, 'Status inválido para essa transição.');
        }
      }
      

      if (userData && userData.cpf && !isValidCPF(userData.cpf)) {
        throw createError(400, 'CPF inválido.');
      }
      
      let finalValue = 0;
      let discount = 0;
      let totalAddonPrice = 0;
      let couponsUsed = order.coupons_used;
      
      const currentVariationId = variationId || order.variation_id;
      const [variationResult]: any = await db
        .promise()
        .query('SELECT * FROM variations WHERE id = ? AND event_id = ?', [currentVariationId, order.event_id]);
      
      if (variationResult.length === 0 || variationResult[0].tickets_available <= 0) {
        throw createError(400, 'Variação inválida, indisponível ou não pertence ao evento do pedido.');
      }
      
      finalValue += parseFloat(variationResult[0].price);
      
      // Verificar se addons pertencem à variação
      const updatedAddons = addonIds || JSON.parse(order.addons || '[]');
      if (updatedAddons.length > 0) {
        for (const addonId of updatedAddons) {
          const [addonResult]: any = await db
            .promise()
            .query('SELECT * FROM addons WHERE id = ? AND variation_id = ?', [addonId, currentVariationId]);
      
          if (addonResult.length === 0 || addonResult[0].quantity_available <= 0) {
            throw createError(400, `Addon ${addonId} inválido, esgotado ou não pertence à variação selecionada.`);
          }
      
          totalAddonPrice += parseFloat(addonResult[0].price);
        }
      }
      finalValue += totalAddonPrice;
      
      // Cupom
      if (coupon) {
        const [couponResult]: any = await db
          .promise()
          .query('SELECT * FROM coupons WHERE code = ? AND status = 1', [coupon]);
      
        if (couponResult.length > 0) {
          const c = couponResult[0];
      
          if (c.event_id && c.event_id !== order.event_id) {
            throw createError(400, 'Cupom não é válido para este evento.');
          }
      
          if (c.discount_type === 'percentage') {
            discount = finalValue * (parseFloat(c.discount_value) / 100);
          } else {
            discount = parseFloat(c.discount_value);
          }
      
          finalValue -= discount;
          couponsUsed = JSON.stringify({ code: coupon });
        } else {
          throw createError(400, 'Cupom inválido ou indisponível');
        }
      } else {
        discount = parseFloat(order.discount);
        couponsUsed = order.coupons_used;
        finalValue -= discount;
      }
      
      // Atualizar pedido no banco
      await db.promise().query(
        `UPDATE orders SET 
          variation_id = ?, 
          addons = ?, 
          notes = ?, 
          final_value = ?, 
          discount = ?, 
          coupons_used = ?, 
          user_data = ? 
          WHERE id = ?`,
        [
          currentVariationId,
          JSON.stringify(updatedAddons),
          notes || order.notes,
          finalValue.toFixed(2),
          discount.toFixed(2),
          couponsUsed,
          JSON.stringify(userData || JSON.parse(order.user_data)),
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
