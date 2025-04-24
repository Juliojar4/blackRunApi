import express, { Request, Response, NextFunction } from 'express';
import createError from 'http-errors';
import db from '../database/db';
import { QueryError } from 'mysql2';
import { body, validationResult } from 'express-validator';

// Middlewares
import { checkAuth } from '../middlewares/checkAuth';
import { checkRole } from '../middlewares/checkRole';

const router = express.Router();

const validateCouponInput = [
  body('code')
    .notEmpty().withMessage('Código do cupom é obrigatório.')
    .isString().withMessage('Código deve ser uma string.')
    .trim().escape(),

  body('discount_type')
    .notEmpty().withMessage('Tipo de desconto é obrigatório.')
    .isIn(['percentage', 'fixed']).withMessage('Tipo de desconto deve ser "percentage" ou "fixed".'),

  body('discount_value')
    .notEmpty().withMessage('Valor do desconto é obrigatório.')
    .isFloat({ gt: 0 }).withMessage('Valor do desconto deve ser um número positivo.'),

  body('expiration_date')
    .optional()
    .isISO8601().withMessage('Data de expiração deve estar no formato ISO 8601 (YYYY-MM-DD).'),

  body('event_id')
    .notEmpty().withMessage('ID do evento é obrigatório.')
    .isNumeric().withMessage('ID do evento deve ser numérico.'),

  body('usage_limit')
    .notEmpty().withMessage('Limite de uso é obrigatório.')
    .isInt({ min: 1 }).withMessage('Limite de uso deve ser um inteiro positivo.'),

  body('status')
    .optional()
    .isBoolean().withMessage('Status deve ser um booleano (true ou false).'),
];

router.put(
  '/edit-coupon/:id',
  checkAuth,
  checkRole(['admin', 'events_owner']),
  validateCouponInput,
  async (req: Request, res: Response, next: NextFunction) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return next(createError(400, { errors: errors.array() }));
    }

    const couponId = req.params.id;
    const {
      code,
      discount_type,
      discount_value,
      expiration_date,
      event_id,
      status,
      usage_limit
    } = req.body;

    const requester = (req as any).user;
    const requesterRole = requester.role;
    const requesterId = requester.id;

    try {
      const existingCoupon: any = await new Promise((resolve, reject) => {
        db.query('SELECT * FROM coupons WHERE id = ?', [couponId], (err, results) => {
            const rows = results as any[]; // ou tipar melhor como: Coupon[] se tiver interface
            if (err) return reject(err);
            if (rows.length === 0) return reject(new createError.NotFound('Cupom não encontrado.'));
            resolve(rows[0]);
          });
          
      });

      if (requesterRole === 'events_owner') {
        const ownerId = await getEventOwnerId(existingCoupon.event_id);
        if (ownerId !== requesterId) {
          return next(createError(403, 'Você só pode editar cupons de seus próprios eventos.'));
        }
      }

      // Verificar duplicidade de código em outro cupom
      db.query(
        'SELECT id FROM coupons WHERE code = ? AND id != ?',
        [code, couponId],
        (checkErr: QueryError | null, result: any[]) => {
          if (checkErr) return next(createError(500, 'Erro ao verificar duplicidade de código.'));
          if (result.length > 0) return next(createError(400, 'Outro cupom já usa esse código.'));

          db.query(
            `UPDATE coupons SET
              code = ?, discount_type = ?, discount_value = ?,
              expiration_date = ?, event_id = ?, usage_limit = ?,
              status = ?, updated_by = ?
             WHERE id = ?`,
            [
              code,
              discount_type,
              discount_value,
              expiration_date || null,
              event_id,
              usage_limit,
              status === undefined ? true : status,
              requesterId,
              couponId
            ],
            (updateErr: QueryError | null) => {
              if (updateErr) {
                console.error('Erro ao atualizar cupom:', updateErr.message);
                return next(createError(500, 'Erro ao atualizar cupom.'));
              }

              res.status(200).json({
                message: 'Cupom atualizado com sucesso!',
                couponId,
                code,
                discount_type,
                discount_value,
                expiration_date,
                event_id,
                usage_limit,
                status: status === undefined ? true : status
              });
            }
          );
        }
      );
    } catch (err) {
      return next(err);
    }

    async function getEventOwnerId(eventId: string): Promise<string> {
      return new Promise((resolve, reject) => {
        db.query(
          'SELECT owner_event FROM events WHERE id = ?',
          [eventId],
          (err, results: any[]) => {
            if (err) return reject(err);
            if (results.length === 0) return reject(new Error('Evento não encontrado.'));
            resolve(results[0].owner_event);
          }
        );
      });
    }
  }
);

export default router;
