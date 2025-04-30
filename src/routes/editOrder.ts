import express, { Request, Response, NextFunction } from 'express';
import createError from 'http-errors';
import db from '../database/db';
import { checkAuth } from '../middlewares/checkAuth';
import { checkRole } from '../middlewares/checkRole';
import { body, validationResult } from 'express-validator';
import { sanitizeText } from '../helpers/sanitizeText';

const router = express.Router();


// Validação e sanitização
const sanitizeEditOrder = [
  body('variationId').optional().isInt().withMessage('variationId inválido').toInt(),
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
  body('coupon').optional().isString().withMessage('O cupom deve ser uma string válida').trim().escape(),
  body('notePrivate').optional().isString().withMessage('notePrivate deve ser uma string válida').trim().customSanitizer((value) => sanitizeText(value)),
  body('noteCustomer').optional().isString().withMessage('noteCustomer deve ser uma string válida').trim().customSanitizer((value) => sanitizeText(value)),

  body('first_name').optional().isString().withMessage('Nome inválido').trim().escape(),
  body('last_name').optional().isString().withMessage('Sobrenome inválido').trim().escape(),
  body('cpf').optional().isString().withMessage('CPF inválido').trim(),
  body('birth_date').optional().isISO8601().withMessage('Data de nascimento inválida'),
  body('gender').optional().isIn(['masculino', 'feminino', 'outro']).withMessage('Gênero inválido'),
  body('phone').optional().isString().withMessage('Telefone inválido').trim(),
  body('email').optional().isEmail().withMessage('Email inválido').normalizeEmail(),
  body('emergency_contact_name').optional().isString().trim(),
  body('emergency_contact_phone').optional().isString().trim(),
  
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
    const { variationId, addonIds, coupon, status, notePrivate, noteCustomer } = req.body;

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
          await db.promise().query('UPDATE orders SET status = ? WHERE id = ?', ['refund', id]);
        } else {
          throw createError(400, 'Pedidos com status "cancelled" só podem ser alterados para "refund", e sem alterar outros campos.');
        }
      }

      if (order.status === 'paid') {
        if (status && status !== 'cancelled' && status !== 'paid') {
          throw createError(400, 'Pedidos com status "paid" só podem ser cancelados ou mantidos como "paid".');
        }
      }

      if (status && status !== order.status) {
        let statusDescription = '';

        if (status === 'cancelled') {
          if (order.status === 'paid' || order.status === 'on-hold') {
            if (order.status === 'paid' || !order.stock_reverted) {
              // Devolver variação
              await db.promise().query(
                'UPDATE variations SET tickets_available = tickets_available + 1 WHERE id = ?',
                [order.variation_id]
              );
        
              // Devolver addons
              const addons = JSON.parse(order.addons || '[]');
              for (const addonId of addons) {
                await db.promise().query(
                  'UPDATE addons SET quantity_available = quantity_available + 1 WHERE id = ?',
                  [addonId]
                );
              }
        
              // Marca stock_reverted como TRUE
              await db.promise().query(
                'UPDATE orders SET stock_reverted = TRUE WHERE id = ?',
                [id]
              );
            }
        
            // Atualiza o status para "cancelled", independente de o estoque ter sido revertido ou não
            await db.promise().query('UPDATE orders SET status = ? WHERE id = ?', ['cancelled', id]);
            statusDescription = 'Pedido cancelado';
        
          } else {
            throw createError(400, 'Não é possível cancelar este pedido no status atual.');
          }
        }
        
        
        else if (status === 'paid') {
          if (order.status !== 'on-hold') {
            throw createError(400, 'Só é possível mover um pedido para "paid" a partir de "on-hold".');
          }
        
          if (order.stock_reverted) {
            // Se o estoque foi revertido (pedido cancelado antes), agora precisa descontar novamente
            await db.promise().query(
              'UPDATE variations SET tickets_available = tickets_available - 1 WHERE id = ?',
              [order.variation_id]
            );
        
            const addons = JSON.parse(order.addons || '[]');
            for (const addonId of addons) {
              await db.promise().query(
                'UPDATE addons SET quantity_available = quantity_available - 1 WHERE id = ?',
                [addonId]
              );
            }
          }
        
          // Sempre marcar como stock_reverted = 1 para indicar que já foi tratado (evita reprocessamento por scripts externos)
          await db.promise().query(
            'UPDATE orders SET stock_reverted = TRUE WHERE id = ?',
            [id]
          );
        
          // Atualizar status para paid
          await db.promise().query('UPDATE orders SET status = ? WHERE id = ?', ['paid', id]);
          statusDescription = 'Pedido pago';

        } else if (status === 'on-hold') {
          if (order.status === 'paid' || order.status === 'cancelled') {
            throw createError(400, 'Não é possível mover um pedido de "paid" ou "cancelled" para "on-hold".');
          }
          await db.promise().query('UPDATE orders SET status = ? WHERE id = ?', ['on-hold', id]);
          statusDescription = 'Pedido colocado em espera';
        } else if (status === 'refund') {
          if (order.status !== 'cancelled') {
            throw createError(400, 'Só é possível mover um pedido para "refund" a partir de "cancelled".');
          }
          await db.promise().query('UPDATE orders SET status = ? WHERE id = ?', ['refund', id]);
          statusDescription = 'Pedido reembolsado';
        } else {
          throw createError(400, 'Status inválido.');
        }

        await db.promise().query(
          'INSERT INTO order_notes (order_id, description, type) VALUES (?, ?, ?)',
          [id, statusDescription, 'system']
        );
      }

      if (notePrivate) {
        await db.promise().query(
          'INSERT INTO order_notes (order_id, description, type) VALUES (?, ?, ?)',
          [id, notePrivate, 'private']
        );
      }

      if (noteCustomer) {
        await db.promise().query(
          'INSERT INTO order_notes (order_id, description, type) VALUES (?, ?, ?)',
          [id, noteCustomer, 'customer']
        );
      }

      
      // editar order_meta
      const metaFieldMap = {
        firstName: 'first_name',
        lastName: 'last_name',
        cpf: 'cpf',
        birthDate: 'birth_date',
        gender: 'gender',
        phone: 'phone',
        email: 'email',
        emergencyContactName: 'emergency_contact_name',
        emergencyContactPhone: 'emergency_contact_phone',
     };
     
     // Lista de colunas válidas (as colunas que podem ser usadas no banco de dados)
     const allowedColumns = [
        'first_name',
        'last_name',
        'cpf',
        'birth_date',
        'gender',
        'phone',
        'email',
        'emergency_contact_name',
        'emergency_contact_phone',
     ];
     
     // Loop para atualizar o banco
     for (const [reqKey, dbColumn] of Object.entries(metaFieldMap)) {
        if (req.body[reqKey]) {
           // Verifica se a coluna é permitida
           if (allowedColumns.includes(dbColumn)) {
              await db.promise().query(
                 'UPDATE order_meta SET ?? = ? WHERE order_id = ?',
                 [dbColumn, req.body[reqKey], id]
              );
           } else {
              // Caso a coluna não seja permitida
              throw createError(400, `A coluna ${dbColumn} não pode ser atualizada.`);
           }
        }
     }
     
      
      

      // 🔍 Buscar data de nascimento em order_meta
      const [metaResult]: any = await db.promise().query('SELECT birth_date FROM order_meta WHERE order_id = ?', [id]);
      if (metaResult.length === 0 || !metaResult[0].birth_date) {
        throw createError(400, 'Data de nascimento não encontrada para este pedido.');
      }

      const birthDate = metaResult[0].birth_date;
      const birth = new Date(birthDate);
      const today = new Date();
      let age = today.getFullYear() - birth.getFullYear();
      const m = today.getMonth() - birth.getMonth();
      if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) age--;

      // 🧮 Cálculo de valores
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

      totalValue += parseFloat(variationResult[0].price);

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

      finalValue = totalValue + totalAddonPrice;

      if (age > 60) {
        discount = totalValue * 0.50;
        finalValue -= discount;
        couponsUsed = JSON.stringify({
          code: '60MAIS',
          discount: '50',
          type: 'percentage',
          description: 'Desconto para 60 anos ou mais',
        });
      } else {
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

      await db.promise().query(
        `UPDATE orders SET 
          variation_id = ?, 
          addons = ?, 
          final_value = ?, 
          total_value = ?, 
          discount = ?, 
          discounts_applied = ?
        WHERE id = ?`,
        [
          currentVariationId,
          JSON.stringify(updatedAddons),
          finalValue.toFixed(2),
          totalValue.toFixed(2),
          discount.toFixed(2),
          couponsUsed,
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
