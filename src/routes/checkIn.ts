import express, { Request, Response, NextFunction } from 'express';
import db from '../database/db';
import { checkAuth } from '../middlewares/checkAuth';
import createError from 'http-errors';

const router = express.Router();

interface CustomRequest extends Request {
    user?: { id: string; name: string; role: string; type: string };
    file?: Express.Multer.File;
  }
  
  router.get(
    '/checkin',
    checkAuth,
    async (req: CustomRequest, res: Response, next: NextFunction) => {
      try {
        const userId = req.user?.id;
        const userRole = req.user?.role;
        const searchTerm = req.query.search as string;
  
        if (!userId) {
          return next(createError(403, 'Usuário não autenticado'));
        }
  
        // Query otimizada com JOIN e subqueries
        let baseQuery = `
          SELECT 
            ec.id, 
            ec.event_id, 
            e.title AS event_name,
            e.owner_event,
            ec.created_at,
            ec.gifts_quantity,
            (
              SELECT COUNT(*) 
              FROM event_checkin_records ecr 
              WHERE ecr.checkin_id = ec.id
            ) AS total_participants,
            (
              SELECT COUNT(*) 
              FROM event_checkin_records ecr 
              WHERE ecr.checkin_id = ec.id AND ecr.checked_in = 1
            ) AS checked_in_count,
            (
              SELECT COUNT(*) 
              FROM event_checkin_records ecr 
              WHERE ecr.checkin_id = ec.id AND ecr.checked_in = 1 AND ecr.has_gift = 1
            ) AS gifts_distributed
          FROM event_checkins ec
          JOIN events e ON ec.event_id = e.id
          WHERE ${userRole === 'admin' ? '1=1' : '(ec.created_by = ? OR e.owner_event = ?)'}
        `;
  
        const queryParams = userRole === 'admin' ? [] : [userId, userId];
  
        if (searchTerm) {
          baseQuery += ` AND (e.title LIKE ? OR e.id LIKE ?)`;
          queryParams.push(`%${searchTerm}%`, `%${searchTerm}%`);
        }
  
        baseQuery += ` ORDER BY ec.created_at DESC`;
  
        const [checkins]: any = await db.promise().query(baseQuery, queryParams);
  
        res.status(200).json({
          success: true,
          data: checkins,
          count: checkins.length
        });
      } catch (error) {
        console.error('Erro ao listar check-ins:', error);
        return next(createError(500, 'Erro interno ao listar check-ins'));
      }
    }
  );

router.get(
  '/checkin/:checkinId',
  checkAuth,
  async (req: CustomRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.user?.id;
      const userRole = req.user?.role;
      const checkinId = req.params.checkinId;
      const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
      const page = Math.max(1, parseInt(req.query.page as string) || 1);
      const limit = Math.min(Math.max(1, parseInt(req.query.limit as string) || 20), 100);
      const checkedIn = req.query.checkedIn;

      if (!userId) {
        return next(createError(403, 'Usuário não autenticado'));
      }

      if (!checkinId) {
        return next(createError(400, 'ID do check-in é obrigatório'));
      }

      // Fetch check-in information including event name
      const [checkinInfo]: any = await db.promise().query(
        `SELECT 
          ec.id,
          e.title AS event_name,
          e.id AS event_id
         FROM event_checkins ec
         JOIN events e ON ec.event_id = e.id
         WHERE ec.id = ?`,
        [checkinId]
      );

      if (checkinInfo.length === 0) {
        return next(createError(404, 'Check-in não encontrado'));
      }

      const eventName = checkinInfo[0].event_name;
      const eventId = checkinInfo[0].event_id;

      // Check permissions for non-admin users
      if (userRole !== 'admin') {
        const [checkinAccess]: any = await db.promise().query(
          `SELECT 1 FROM event_checkins ec
           JOIN events e ON ec.event_id = e.id
           WHERE ec.id = ? AND (ec.created_by = ? OR e.owner_event = ?)
           LIMIT 1`,
          [checkinId, userId, userId]
        );

        if (checkinAccess.length === 0) {
          return next(createError(403, 'Acesso não autorizado a este check-in'));
        }
      }

      // Build WHERE conditions
      const baseConditions = ['ecr.checkin_id = ?'];
      const queryParams: any[] = [checkinId];

      // Add checkedIn filter if provided
      if (checkedIn === 'true' || checkedIn === 'false') {
        baseConditions.push('ecr.checked_in = ?');
        queryParams.push(checkedIn === 'true');
      }

      // Add search filter if provided
      if (search) {
        baseConditions.push(`
          (
            LOWER(ecr.full_name) LIKE ? OR
            LOWER(ecr.email) LIKE ? OR
            CAST(ecr.registration_number AS CHAR) LIKE ?
          )
        `);
        const searchPattern = `%${search}%`;
        queryParams.push(searchPattern, searchPattern, searchPattern);
      }

      // Construct WHERE clause
      const whereClause = baseConditions.length > 0 
        ? `WHERE ${baseConditions.join(' AND ')}` 
        : '';

      // Stats query
      const statsQuery = `
        SELECT 
          COUNT(*) as total_participants,
          SUM(CASE WHEN checked_in = true THEN 1 ELSE 0 END) as checked_in_count,
          SUM(CASE WHEN checked_in = true AND has_gift = true THEN 1 ELSE 0 END) as gifts_distributed
        FROM event_checkin_records ecr
        ${whereClause}
      `;

      const [statsResult]: any = await db.promise().query(statsQuery, queryParams);

      // Total count query
      const [countResult]: any = await db.promise().query(
        `SELECT COUNT(*) as total FROM event_checkin_records ecr ${whereClause}`,
        queryParams
      );
      const totalRecords = countResult[0]?.total || 0;
      const totalPages = Math.ceil(totalRecords / limit);

      // Main records query with pagination
      const recordsQuery = `
        SELECT 
          ecr.id,
          ecr.registration_number,
          ecr.full_name,
          ecr.cpf,
          ecr.birth_date,
          ecr.gender,
          ecr.modality,
          ecr.phone,
          ecr.tshirt_size,
          ecr.team_name,
          ecr.has_gift,
          ecr.email,
          ecr.checked_in,
          ecr.retrieved_by,
          ecr.checked_at
        FROM event_checkin_records ecr
        ${whereClause}
        ORDER BY ecr.registration_number ASC 
        LIMIT ? OFFSET ?
      `;

      const recordsParams = [...queryParams, limit, (page - 1) * limit];
      const [checkinRecords]: any = await db.promise().query(recordsQuery, recordsParams);

      res.status(200).json({
        success: true,
        data: {
          event: {
            id: eventId,
            name: eventName
          },
          records: checkinRecords,
          stats: statsResult[0],
          pagination: {
            currentPage: page,
            totalPages,
            totalRecords,
            limit,
            hasSearch: !!search,
            searchTerm: search,
          },
        },
      });
    } catch (error) {
      console.error('Erro ao obter detalhes do check-in:', error);
      return next(createError(500, 'Erro interno ao obter detalhes do check-in'));
    }
  }
);
  
export default router;