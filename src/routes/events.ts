import express, { Request, Response, NextFunction } from 'express';
import createError from 'http-errors';
import db from '../database/db';
import { checkAuth } from '../middlewares/checkAuth';
import { checkRole } from '../middlewares/checkRole';

interface JwtUser {
  id: string;
  role: 'admin' | 'events_owner' | 'user';
}

const router = express.Router();

router.get(
  '/events',
  checkAuth,
  checkRole(['admin', 'events_owner']),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const user = (req as any).user as JwtUser;
    const { type, search, status } = req.query; // Adiciona status

    try {
      // Validação e sanitização dos parâmetros
      const page = Math.max(1, parseInt(req.query.page as string) || 1);
      const limit = Math.min(Math.max(1, parseInt(req.query.limit as string) || 20), 100);
      const offset = (page - 1) * limit;
      const eventType = type === 'future' || type === 'past' ? type : undefined;
      const eventStatus = status === 'publicado' || status === 'rascunho' ? status : undefined; // Valida status

      // Base da consulta SQL
      let query = `
        SELECT 
          id, 
          title, 
          city, 
          state, 
          status
        FROM events
        WHERE 1=1
      `;
      let countQuery = `SELECT COUNT(*) as total FROM events WHERE 1=1`;
      
      const conditions: string[] = [];
      const params: any[] = [];

      // Filtro por tipo (future/past)
      if (eventType === 'future') {
        conditions.push(` AND eventstart_datetime >= NOW()`);
      } else if (eventType === 'past') {
        conditions.push(` AND eventend_datetime < NOW()`);
      }

      // Filtro por search
      if (search && typeof search === 'string') {
        const searchTerm = `%${search.toLowerCase()}%`;
        conditions.push(` AND (LOWER(title) LIKE ? OR LOWER(city) LIKE ?)`);
        params.push(searchTerm, searchTerm);
      }

      // Filtro por status
      if (eventStatus) {
        conditions.push(` AND status = ?`);
        params.push(eventStatus);
      }

      // Filtro por owner
      if (user.role === 'events_owner') {
        conditions.push(` AND owner_event = ?`);
        params.push(user.id);
      }

      // Adiciona condições às queries
      query += conditions.join('');
      countQuery += conditions.join('');

      // Executa a contagem total
      const [countResult]: any[] = await db.promise().query(countQuery, params);
      const totalEvents = countResult[0].total;
      const totalPages = Math.ceil(totalEvents / limit);

      // Adiciona paginação
      query += ` LIMIT ? OFFSET ?`;
      const queryParams = [...params, limit, offset];
      
      // Executa a query principal
      const [rows]: any[] = await db.promise().query(query, queryParams);

      res.status(200).json({
        events: rows,
        pagination: {
          currentPage: page,
          totalPages,
          totalEvents,
          limit,
          hasSearch: !!search,
          searchTerm: search?.toString() || ''
        }
      });
    } catch (error) {
      console.error('Erro ao buscar eventos:', error);
      return next(createError(500, 'Erro interno ao buscar eventos.'));
    }
  }
);

export default router;