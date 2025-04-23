import express, { Request, Response, NextFunction } from 'express';
import createError from 'http-errors';
import db from '../database/db';
import { QueryError } from 'mysql2';

// Middlewares
import { checkAuth } from '../middlewares/checkAuth';
import { checkRole } from '../middlewares/checkRole';

const router = express.Router();

router.delete(
  '/delete-coupon/:id',
  checkAuth,
  checkRole(['admin', 'events_owner']),
  async (req: Request, res: Response, next: NextFunction) => {
    const couponId = req.params.id;
    const requester = (req as any).user;
    const requesterRole = requester.role;
    const requesterId = requester.id;

    try {
      // Verifica se o cupom existe
      const existingCoupon: any = await new Promise((resolve, reject) => {
        db.query('SELECT * FROM coupons WHERE id = ?', [couponId], (err, results) => {
          const rows = results as any[];
          if (err) return reject(err);
          if (rows.length === 0) return reject(new createError.NotFound('Cupom não encontrado.'));
          resolve(rows[0]);
        });
      });

      // Se for dono de evento, só pode deletar se o evento for dele
      if (requesterRole === 'events_owner') {
        const ownerId = await getEventOwnerId(existingCoupon.event_id);
        if (ownerId !== requesterId) {
          return next(createError(403, 'Você só pode deletar cupons de seus próprios eventos.'));
        }
      }

      db.query('DELETE FROM coupons WHERE id = ?', [couponId], (err: QueryError | null) => {
        if (err) {
          console.error('Erro ao deletar cupom:', err.message);
          return next(createError(500, 'Erro ao deletar cupom.'));
        }

        res.status(200).json({
          message: 'Cupom deletado com sucesso.',
          couponId
        });
      });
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
