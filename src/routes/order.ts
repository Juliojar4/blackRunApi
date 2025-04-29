import express, { Request, Response, NextFunction } from 'express';
import createError from 'http-errors';
import db from '../database/db';
import { QueryError } from 'mysql2';
import dotenv from 'dotenv';

// middlewares
import { checkAuth } from '../middlewares/checkAuth';
import { checkRole } from '../middlewares/checkRole';

// helpers
import { formatDateWithHyphen } from '../helpers/dateUtils';

dotenv.config();
const router = express.Router();

/**
 * GET /orders/:id
 * Detalhes completos de um pedido
 */
router.get('/orders/:id', checkAuth, checkRole(['admin']), (req: Request, res: Response, next: NextFunction) => {
  const orderId = req.params.id;

  db.query(
    `
      SELECT 
        *
      FROM orders
      WHERE id = ?
    `,
    [orderId],
    (err: QueryError | null, rows: any[]) => {
      if (err) {
        console.error('Erro SQL:', err);
        return next(createError(500, 'Erro ao buscar detalhes do pedido'));
      }

      if (rows.length === 0) {
        return next(createError(404, 'Pedido não encontrado'));
      }

      const row = rows[0];

      const order = {
        id: row.id,
        user_id: row.user_id,
        created_at: formatDateWithHyphen(row.created_at),
        updated_at: formatDateWithHyphen(row.updated_at),
        status: row.status,
        event_id: row.event_id,
        variation_id: row.variation_id,
        reservation_expiry: formatDateWithHyphen(row.reservation_expiry),
        partial_value: row.partial_value,
        total_value: row.total_value,
        discount: row.discount,
        final_value: row.final_value,
        team_name: row.team_name,
        addons: row.addons ? JSON.parse(row.addons) : [],
        discounts_applied: row.discounts_applied ? JSON.parse(row.discounts_applied) : [],
        user_data: row.user_data ? JSON.parse(row.user_data) : {},
      };

      res.json({ order });
    }
  );
});

export default router;
