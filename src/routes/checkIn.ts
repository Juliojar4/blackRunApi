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
  
        // Otimização: Query mais eficiente com filtro por role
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
              WHERE ecr.checkin_id = ec.id AND ecr.has_gift = 1
            ) AS gifts_distributed
          FROM event_checkins ec
          JOIN events e ON ec.event_id = e.id
          WHERE ${userRole === 'admin' ? '1=1' : '(ec.created_by = ? OR e.owner_event = ?)'}
        `;
  
        const queryParams = userRole === 'admin' ? [] : [userId, userId];
  
        // Adiciona condição de busca se houver termo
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
  
        if (!userId) {
          return next(createError(403, 'Usuário não autenticado'));
        }
  
        if (!checkinId) {
          return next(createError(400, 'ID do check-in é obrigatório'));
        }
  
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
  
        // Query base
        let baseQuery = `
          SELECT 
            ecr.id,
            ecr.order_id,
            ecr.user_id,
            ecr.first_name,
            ecr.last_name,
            ecr.order_created_at,
            ecr.order_status,
            ecr.discount,
            ecr.final_value,
            ecr.checked_in,
            ecr.has_gift,
            ecr.checked_at,
            ecr.cpf,
            ecr.birth_date,
            ecr.gender,
            ecr.phone,
            ecr.email,
            ecr.emergency_contact_name,
            ecr.emergency_contact_phone,
            ecr.team_name
          FROM event_checkin_records ecr
          WHERE ecr.checkin_id = ?
        `;
        const queryParams: any[] = [checkinId];
  
        // Filtro de busca
        if (search) {
          baseQuery += `
            AND (
              LOWER(CONCAT(ecr.first_name, ' ', ecr.last_name)) LIKE ? OR
              LOWER(ecr.cpf) LIKE ? OR
              ecr.order_id LIKE ? OR
              LOWER(ecr.email) LIKE ?
            )
          `;
          const searchPattern = `%${search}%`;
          queryParams.push(searchPattern, searchPattern, searchPattern, searchPattern);
        }
  
        // Query de contagem total - corrigida
        let countQuery = `
          SELECT COUNT(*) as total 
          FROM event_checkin_records ecr
          WHERE ecr.checkin_id = ?
        `;
        let countParams: any[] = [checkinId];
  
        if (search) {
          countQuery += `
            AND (
              LOWER(CONCAT(ecr.first_name, ' ', ecr.last_name)) LIKE ? OR
              LOWER(ecr.cpf) LIKE ? OR
              ecr.order_id LIKE ? OR
              LOWER(ecr.email) LIKE ?
            )
          `;
          const searchPattern = `%${search}%`;
          countParams.push(searchPattern, searchPattern, searchPattern, searchPattern);
        }
  
        const [countResult]: any = await db.promise().query(countQuery, countParams);
        const totalRecords = countResult[0]?.total || 0; // Proteção contra undefined
        const totalPages = Math.ceil(totalRecords / limit);
  
        // Query principal com paginação
        const recordsQuery = baseQuery + ` ORDER BY ecr.order_id ASC LIMIT ? OFFSET ?`;
        const recordsParams = [...queryParams, limit, (page - 1) * limit];
  
        const [checkinRecords]: any = await db.promise().query(recordsQuery, recordsParams);
  
        res.status(200).json({
          records: checkinRecords,
          pagination: {
            currentPage: page,
            totalPages,
            totalRecords,
            limit,
            hasSearch: !!search,
            searchTerm: search
          }
        });
      } catch (error) {
        console.error('Erro ao obter detalhes do check-in:', error);
        return next(createError(500, 'Erro interno ao obter detalhes do check-in'));
      }
    }
  );
  
export default router;