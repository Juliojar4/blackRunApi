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
        const searchTerm = req.query.search as string; // Novo parâmetro de busca
        
        if (!userId) {
          return next(createError(403, 'Usuário não autenticado'));
        }
  
        let baseQuery = `
          SELECT 
            ec.id, 
            ec.event_id, 
            e.title AS event_name,
            e.owner_event,
            ec.created_at,
            ec.gifts_quantity,
            COUNT(ecr.id) AS total_participants,
            SUM(ecr.checked_in) AS checked_in_count,
            SUM(ecr.has_gift) AS gifts_distributed
          FROM event_checkins ec
          JOIN events e ON ec.event_id = e.id
          LEFT JOIN event_checkin_records ecr ON ec.id = ecr.checkin_id
          WHERE (ec.created_by = ? OR e.owner_event = ?)
        `;
  
        // Adiciona condição de busca se houver termo
        if (searchTerm) {
          baseQuery += ` AND (e.title LIKE ? OR e.id LIKE ?)`;
        }
  
        baseQuery += `
          GROUP BY ec.id, ec.event_id, e.title, e.owner_event, ec.created_at, ec.gifts_quantity
          ORDER BY ec.created_at DESC
        `;
  
        const queryParams = [userId, userId];
        if (searchTerm) {
          queryParams.push(`%${searchTerm}%`, `%${searchTerm}%`);
        }
  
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
        const checkinId = req.params.checkinId;
        const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
        const page = Math.max(1, parseInt(req.query.page as string) || 1);
        const limit = Math.min(Math.max(1, parseInt(req.query.limit as string) || 20), 100); // Igual à primeira rota
  
        if (!userId) {
          return next(createError(403, 'Usuário não autenticado'));
        }
  
        if (!checkinId) {
          return next(createError(400, 'ID do check-in é obrigatório'));
        }
  
        // Verificar acesso ao check-in (mantido igual)
        const [checkinAccess]: any = await db.promise().query(
          `SELECT ec.id 
           FROM event_checkins ec
           JOIN events e ON ec.event_id = e.id
           WHERE ec.id = ? AND (ec.created_by = ? OR e.owner_event = ?)`,
          [checkinId, userId, userId]
        );
  
        if (checkinAccess.length === 0) {
          return next(createError(403, 'Acesso não autorizado a este check-in'));
        }
  
        // Construir a query base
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
  
        // Filtro de busca (igual ao original)
        if (search) {
          baseQuery += `
            AND (
              LOWER(ecr.first_name) LIKE ? OR
              LOWER(ecr.last_name) LIKE ? OR
              LOWER(ecr.cpf) LIKE ? OR
              LOWER(CAST(ecr.order_id AS CHAR)) LIKE ? OR
              LOWER(ecr.email) LIKE ?
            )
          `;
          const searchPattern = `%${search}%`;
          queryParams.push(searchPattern, searchPattern, searchPattern, searchPattern, searchPattern);
        }
  
        // Query de contagem total (igual ao original)
        const countQuery = `SELECT COUNT(*) as total FROM event_checkin_records ecr WHERE ecr.checkin_id = ?` + 
          (search ? `
            AND (
              LOWER(ecr.first_name) LIKE ? OR
              LOWER(ecr.last_name) LIKE ? OR
              LOWER(ecr.cpf) LIKE ? OR
              LOWER(CAST(ecr.order_id AS CHAR)) LIKE ? OR
              LOWER(ecr.email) LIKE ?
            )` : '');
        
        const countParams = search ? [checkinId, ...Array(5).fill(`%${search}%`)] : [checkinId];
        const [countResult]: any = await db.promise().query(countQuery, countParams);
        const totalRecords = countResult[0].total;
        const totalPages = Math.ceil(totalRecords / limit);
  
        // Query principal com paginação (ajustada para ficar igual à primeira rota)
        const recordsQuery = baseQuery + ` ORDER BY ecr.order_id ASC LIMIT ? OFFSET ?`;
        const recordsParams = [...queryParams, limit, (page - 1) * limit];
  
        const [checkinRecords]: any = await db.promise().query(recordsQuery, recordsParams);
  
        // Estrutura de resposta igual à primeira rota
        res.status(200).json({
          records: checkinRecords, // Mantido como "records" por coerência com o contexto
          pagination: {
            currentPage: page,
            totalPages,
            totalRecords, // Chamado de "totalEvents" na primeira rota, mas "totalRecords" faz mais sentido aqui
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