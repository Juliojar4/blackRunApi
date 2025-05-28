import express, { Request, Response, NextFunction } from 'express';
import createError from 'http-errors';
import db from '../database/db';
import dotenv from 'dotenv';
import { checkAuth } from '../middlewares/checkAuth';
import { checkRole } from '../middlewares/checkRole';

dotenv.config();

const router = express.Router();

// Rota GET para obter informações de um usuário
router.get(
  '/user/:id',
  checkAuth,
  checkRole(['admin', 'events_owner', 'user']),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const { id } = req.params;
    const userId = (req as any).user.id;
    const requesterRole = (req as any).user.role;

    // Verifica se o ID é válido
    if (!/^\d+$/.test(id)) {
      return next(createError(400, 'ID do usuário deve conter apenas números.'));
    }

    // Verifica permissão: user e events_owner só podem acessar a si mesmos
    if (userId !== parseInt(id, 10) && requesterRole !== 'admin') {
      return next(createError(403, 'Você não tem permissão para acessar este usuário.'));
    }

    try {
      const [rows]: any[] = await db.promise().query(
        'SELECT id, role, first_name, last_name, email, cpf, address, house_number, neighborhood, postal_code, city, state, country, phone, emergency_contact_phone, emergency_contact_name, birth_date, gender, marketing_opt_in FROM users WHERE id = ?',
        [id]
      );

      if (!rows || rows.length === 0) {
        return next(createError(404, 'Usuário não encontrado.'));
      }

      res.status(200).json({ user: rows[0] });
    } catch (error) {
      console.error('Erro ao buscar usuário:', error);
      return next(createError(500, 'Erro interno ao buscar usuário.'));
    }
  }
);

// Nova Rota GET para obter todos os usuários (somente para admin)
router.get(
  '/users',
  checkAuth,
  checkRole(['admin']), // Apenas admin pode acessar
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      // Sanitização e validação dos parâmetros de entrada
      const page = Math.max(1, parseInt(req.query.page as string) || 1);
      const limit = Math.min(Math.max(1, parseInt(req.query.limit as string) || 20), 100); // Máximo de 100
      const offset = (page - 1) * limit;

      const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';

      // Base da query SQL
      const baseQuery = `
        SELECT id, role, first_name, last_name, email, cpf, address, house_number,
               neighborhood, postal_code, city, state, country, phone,
               emergency_contact_phone, emergency_contact_name, birth_date,
               gender, marketing_opt_in, role
        FROM users
      `;

      const whereClauses: string[] = [];
      const params: any[] = [];

      // Adiciona cláusula WHERE se houver termo de busca
      if (search) {
        whereClauses.push(`
          LOWER(CONCAT_WS(' ', role, first_name, last_name, email, cpf)) LIKE ?
        `);
        params.push(`%${search}%`);
      }

      const whereSQL = whereClauses.length ? `WHERE ${whereClauses.join(' AND ')}` : '';

      // Query de contagem total
      const countQuery = `SELECT COUNT(*) as total FROM users ${whereSQL}`;
      const [countResult]: any[] = await db.promise().query(countQuery, params);
      const totalUsers = countResult[0].total;
      const totalPages = Math.ceil(totalUsers / limit);

      // Query final com paginação
      const paginatedQuery = `${baseQuery} ${whereSQL} LIMIT ? OFFSET ?`;
      const paginatedParams = [...params, limit, offset];

      const [rows]: any[] = await db.promise().query(paginatedQuery, paginatedParams);

      // Envia resposta
      res.status(200).json({
        users: rows,
        pagination: {
          currentPage: page,
          totalPages,
          totalUsers,
          limit,
          hasSearch: !!search,
          searchTerm: search
        },
      });
    } catch (error) {
      console.error('Erro ao buscar usuários:', error);
      return next(createError(500, 'Erro interno ao buscar usuários.'));
    }
  }
);

export default router;
