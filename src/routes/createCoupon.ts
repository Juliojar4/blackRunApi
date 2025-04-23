import express, { Request, Response, NextFunction } from 'express';
import createError from 'http-errors';
import db from '../database/db';
import { QueryError } from 'mysql2';
import { body, validationResult } from 'express-validator';

// Middlewares
import { checkAuth } from '../middlewares/checkAuth';
import { checkRole } from '../middlewares/checkRole';

const router = express.Router();

// Validações com express-validator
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

router.post(
  '/create-coupon',
  checkAuth,
  checkRole(['admin', 'events_owner']),
  validateCouponInput,
  async (req: Request, res: Response, next: NextFunction) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return next(createError(400, { errors: errors.array() }));
    }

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

    const roleHierarchy: { [key: string]: number } = {
      admin: 2,
      events_owner: 1,
      user: 0,
    };

    if (roleHierarchy[requesterRole] < 1) {
      return next(createError(403, 'Você não tem permissão para criar cupons.'));
    }

    if (requesterRole === 'events_owner') {
      try {
        const ownerId = await getEventOwnerId(event_id);
        if (ownerId !== requesterId) {
          return next(createError(403, 'Você só pode criar cupons para seus próprios eventos.'));
        }
      } catch (err) {
        return next(createError(500, 'Erro ao verificar o proprietário do evento.'));
      }
    }

    db.query(
      'SELECT * FROM coupons WHERE code = ?',
      [code],
      (err: QueryError | null, result: any[]) => {
        if (err) {
          console.error('Erro ao verificar cupom:', err.message);
          return next(createError(500, 'Erro ao verificar cupom.'));
        }

        if (result.length > 0) {
          return next(createError(400, 'Cupom já existe.'));
        }

        db.query(
          `INSERT INTO coupons (
            code, discount_type, discount_value,
            expiration_date, event_id, usage_limit, status, created_by, updated_by
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            code,
            discount_type,
            discount_value,
            expiration_date || null,
            event_id,
            usage_limit,
            status === undefined ? true : status,
            requesterId,
            requesterId  // Definindo o mesmo ID para `created_by` e `updated_by` na criação
          ],
          
          (insertErr: QueryError | null, insertResult: any) => {
            if (insertErr) {
              console.error('Erro ao criar cupom:', insertErr.message);
              return next(createError(500, 'Erro ao criar cupom.'));
            }
        
            res.status(201).json({
              message: 'Cupom criado com sucesso!',
              couponId: insertResult.insertId,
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

    async function getEventOwnerId(eventId: string): Promise<string> {
      return new Promise((resolve, reject) => {
        db.query(
          'SELECT owner_event FROM events WHERE id = ?',
          [eventId],
          (err, results: any[]) => {
            if (err) return reject(err);
            if (results.length === 0) return reject(new Error('Evento não encontrado'));
            resolve(results[0].owner_event);
          }
        );
      });
    }
  }
);

export default router;
