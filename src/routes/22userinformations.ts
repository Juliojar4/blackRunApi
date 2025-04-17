import express, { Request, Response, NextFunction } from 'express';
import createError from 'http-errors';
import db from '../database/db';
import { QueryError } from 'mysql2';
import dotenv from 'dotenv';
import { formatDate } from '../helpers/dateUtils';

import { checkAuth } from '../middlewares/checkAuth';
import { checkRole } from '../middlewares/checkRole';

dotenv.config();
const router = express.Router();

// Buscar dados do usuário
router.get(
  '/user/:id',
  checkAuth,
  checkRole(['admin', 'events_owner', 'user']),
  (req: Request, res: Response, next: NextFunction) => {
    const { id } = req.params;
    const requesterRole = (req as any).user.role;
    const requesterId = (req as any).user.id;

    // Permissão: user e events_owner só podem buscar seus próprios dados
    if ((requesterRole === 'user' || requesterRole === 'events_owner') && requesterId != parseInt(id)) {
      return next(createError(403, 'Você só pode acessar os próprios dados.'));
    }

    db.query(
      `
        SELECT 
          id,
          role,
          first_name,
          last_name,
          email,
          address,
          house_number,
          neighborhood,
          postal_code,
          city,
          state,
          country,
          phone,
          emergency_contact_name,
          emergency_contact_phone,
          birth_date,
          gender,
          marketing_opt_in,
          created_at,
          updated_at,
          updated_by
        FROM users
        WHERE id = ?
      `,
      [id],
      (err: QueryError | null, rows: any[]) => {
        if (err) return next(createError(500, 'Erro ao buscar usuário'));
        if (rows.length === 0) return next(createError(404, 'Usuário não encontrado'));

        const user = rows[0];

        const formattedUser = {
          id: user.id,
          role: user.role,
          name: {
            first: user.first_name,
            last: user.last_name,
          },
          email: user.email,
          address: {
            street: user.address,
            number: user.house_number,
            neighborhood: user.neighborhood,
            postal_code: user.postal_code,
            city: user.city,
            state: user.state,
            country: user.country,
          },
          phone: user.phone,
          emergency_contact: {
            name: user.emergency_contact_name,
            phone: user.emergency_contact_phone,
          },
          birth_date: user.birth_date ? formatDate(user.birth_date) : null,
          gender: user.gender,
          marketing_opt_in: !!user.marketing_opt_in,
          created_at: formatDate(user.created_at),
          updated_at: formatDate(user.updated_at),
          updated_by: user.updated_by,
        };

        res.json({ user: formattedUser });
      }
    );
  }
);

export default router;
