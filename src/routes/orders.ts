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
 * GET /orders
 * Lista resumida de pedidos (campos principais)
 */
router.get('/orders', checkAuth, checkRole(['admin']), (req: Request, res: Response, next: NextFunction) => {
  db.query(
    `
      SELECT 
        id,
        user_id,
        created_at,
        status,
        final_value,
        team_name
      FROM orders
      ORDER BY created_at DESC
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
        status: row.status,
        final_value: row.final_value,
        team_name: row.team_name,
      }));

      res.json({ orders });
    }
  );
});

export default router;
