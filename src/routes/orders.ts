import express, { Request, Response, NextFunction } from 'express';
import createError from 'http-errors';
import db from '../database/db';
import { QueryError } from 'mysql2';
import dotenv from 'dotenv';

// middlewares
import { checkAuth } from '../middlewares/checkAuth'; // Verificar se o usuário está autenticado
import { checkRole } from '../middlewares/checkRole'; // Verificar se o usuário tem permissão de admin

// helpers
import { formatDateWithHyphen } from '../helpers/dateUtils';

dotenv.config();
const router = express.Router();

// Rota para pegar todos os pedidos
router.get('/orders', checkAuth, checkRole(['admin']), (req: Request, res: Response, next: NextFunction) => {
  db.query(
    `
      SELECT 
        id,
        user_id,
        created_at,
        updated_at,
        status,
        event_id,
        variation_id,
        addons,
        reservation_expiry,
        partial_value,
        total_value,
        discount,
        final_value,
        team_name,
        coupons_used,
        notes,
        user_data
      FROM orders
    `,
    (err: QueryError | null, rows: any[]) => {
      if (err) {
        console.error('Erro SQL:', err);
        return next(createError(500, 'Erro interno ao buscar pedidos'));
      }

      if (rows.length === 0) {
        return next(createError(404, 'Nenhum pedido encontrado'));
      }

      const orders = rows.map((row) => ({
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
        notes: row.notes,
        addons: row.addons ? JSON.parse(row.addons) : [],
        coupons_used: row.coupons_used ? JSON.parse(row.coupons_used) : [],
        user_data: row.user_data ? JSON.parse(row.user_data) : {},
      }));

      res.json({ orders });
    }
  );
});

export default router;
