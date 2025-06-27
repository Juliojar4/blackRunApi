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
  
        // Primeiro, obtenha informações básicas do check-in incluindo o nome do evento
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
  
        // Verificação otimizada para admin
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
  
        // Construir condições WHERE comuns
        const baseConditions = ['ecr.checkin_id = ?'];
        const queryParams: any[] = [checkinId];
  
        // Adicionar filtro de checkedIn se fornecido
        if (checkedIn === 'true' || checkedIn === 'false') {
          baseConditions.push('ecr.checked_in = ?');
          queryParams.push(checkedIn === 'true');
        }
  
        // Adicionar filtro de busca se fornecido
        if (search) {
          baseConditions.push(`
            (
              LOWER(CONCAT(ecr.first_name, ' ', ecr.last_name)) LIKE ? OR
              LOWER(ecr.email) LIKE ? OR
              ecr.order_id LIKE ?
            )
          `);
        
          const searchPattern = `%${search}%`;
          queryParams.push(searchPattern, searchPattern, searchPattern);
        }
  
        // Construir a cláusula WHERE completa
        const whereClause = baseConditions.length > 0 
          ? `WHERE ${baseConditions.join(' AND ')}` 
          : '';
  

        const statsQuery = `
          SELECT 
          COUNT(*) as total_participants,
          SUM(CASE WHEN checked_in = true THEN 1 ELSE 0 END) as checked_in_count,
          SUM(CASE WHEN checked_in = true AND has_gift = true THEN 1 ELSE 0 END) as gifts_distributed
          FROM event_checkin_records ecr
          ${whereClause}
        `;
  
        const [statsResult]: any = await db.promise().query(statsQuery, queryParams);
  
        // Query de contagem total
        const [countResult]: any = await db.promise().query(
          `SELECT COUNT(*) as total FROM event_checkin_records ecr ${whereClause}`,
          queryParams
        );
        const totalRecords = countResult[0]?.total || 0;
        const totalPages = Math.ceil(totalRecords / limit);
  
        // Query principal com paginação
        const recordsQuery = `
          SELECT 
            ecr.id,
            ecr.order_id,
            ecr.user_id,
            CONCAT(ecr.first_name, ' ', ecr.last_name) as full_name,
            ecr.order_created_at,
            ecr.discount,
            ecr.final_value,
            ecr.checked_in,
            ecr.retrieved_by,
            ecr.has_gift,
            ecr.checked_at,
            ecr.gender,
            ecr.email,
            birth_date,
            ecr.emergency_contact_name,
            ecr.emergency_contact_phone,
            ecr.team_name
          FROM event_checkin_records ecr
          ${whereClause}
          ORDER BY ecr.order_id ASC 
          LIMIT ? OFFSET ?
        `;
  
        const recordsParams = [...queryParams, limit, (page - 1) * limit];
        const [checkinRecords]: any = await db.promise().query(recordsQuery, recordsParams);
  
      // No final, quando você enviar a resposta, inclua o eventName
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