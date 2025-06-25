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
        
        if (!userId) {
          return next(createError(403, 'Usuário não autenticado'));
        }
  
        const query = `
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
          WHERE ec.created_by = ? OR e.owner_event = ?
          GROUP BY ec.id, ec.event_id, e.title, e.owner_event, ec.created_at, ec.gifts_quantity
          ORDER BY ec.created_at DESC
        `;
  
        const [checkins]: any = await db.promise().query(query, [userId, userId]);
  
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
  
        if (!userId) {
          return next(createError(403, 'Usuário não autenticado'));
        }
  
        if (!checkinId) {
          return next(createError(400, 'ID do check-in é obrigatório'));
        }
  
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
  
        const [checkinInfo]: any = await db.promise().query(
          `SELECT 
            ec.id, 
            ec.event_id, 
            e.title AS event_name,
            e.owner_event,
            ec.created_at,
            ec.gifts_quantity,
            ec.created_by
           FROM event_checkins ec
           JOIN events e ON ec.event_id = e.id
           WHERE ec.id = ?`,
          [checkinId]
        );
  
        if (checkinInfo.length === 0) {
          return next(createError(404, 'Check-in não encontrado'));
        }
  
        const [checkinRecords]: any = await db.promise().query(
          `SELECT 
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
           ORDER BY ecr.checked_in DESC, ecr.first_name ASC`,
          [checkinId]
        );
  
        const stats = {
          total_participants: checkinRecords.length,
          checked_in: checkinRecords.filter((r: any) => r.checked_in).length,
          gifts_distributed: checkinRecords.filter((r: any) => r.has_gift).length,
          pending_payments: checkinRecords.filter((r: any) => r.order_status === 'on-hold').length
        };
  
        res.status(200).json({
          success: true,
          data: {
            info: checkinInfo[0],
            records: checkinRecords,
            stats: stats
          }
        });
      } catch (error) {
        console.error('Erro ao obter detalhes do check-in:', error);
        return next(createError(500, 'Erro interno ao obter detalhes do check-in'));
      }
    }
  );
  

export default router;