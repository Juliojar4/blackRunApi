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
    const { type, search, status, checkin } = req.query; // Add checkin query parameter

    try {
      // Validação e sanitização dos parâmetros
      const page = Math.max(1, parseInt(req.query.page as string) || 1);
      const limit = Math.min(Math.max(1, parseInt(req.query.limit as string) || 20), 100);
      const offset = (page - 1) * limit;
      const eventType = type === 'future' || type === 'past' ? type : undefined;
      const eventStatus = status === 'publicado' || status === 'rascunho' ? status : undefined;
      const filterCheckin = checkin === 'true'; // Check if checkin filter is active

      // Base da consulta SQL
      let query = `
        SELECT 
          e.id, 
          e.title, 
          e.city, 
          e.state, 
          e.status
        FROM events e
      `;
      let countQuery = `SELECT COUNT(*) as total FROM events e`;

      // Adiciona LEFT JOIN para verificar check-ins
      if (filterCheckin) {
        query += ` LEFT JOIN event_checkins ec ON e.id = ec.event_id`;
        countQuery += ` LEFT JOIN event_checkins ec ON e.id = ec.event_id`;
      }

      query += ` WHERE 1=1`;
      countQuery += ` WHERE 1=1`;

      const conditions: string[] = [];
      const params: any[] = [];

      // Filtro por tipo (future/past)
      if (eventType === 'future') {
        conditions.push(` AND e.eventstart_datetime >= NOW()`);
      } else if (eventType === 'past') {
        conditions.push(` AND e.eventend_datetime < NOW()`);
      }

      // Filtro por search
      if (search && typeof search === 'string') {
        const searchTerm = `%${search.toLowerCase()}%`;
        conditions.push(` AND (LOWER(e.title) LIKE ? OR LOWER(e.city) LIKE ?)`);
        params.push(searchTerm, searchTerm);
      }

      // Filtro por status
      if (eventStatus) {
        conditions.push(` AND e.status = ?`);
        params.push(eventStatus);
      }

      // Filtro por owner
      if (user.role === 'events_owner') {
        conditions.push(` AND e.owner_event = ?`);
        params.push(user.id);
      }

      // Filtro por eventos sem check-in
      if (filterCheckin) {
        conditions.push(` AND ec.event_id IS NULL`);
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
          searchTerm: search?.toString() || '',
          hasCheckinFilter: filterCheckin
        }
      });
    } catch (error) {
      console.error('Erro ao buscar eventos:', error);
      return next(createError(500, 'Erro interno ao buscar eventos.'));
    }
  }
);

export default router;