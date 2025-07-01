import express, { Request, Response, NextFunction } from 'express';
import db from '../database/db';
import { checkAuth } from '../middlewares/checkAuth';
import createError from 'http-errors';

const router = express.Router();

// Interface for custom request
interface CustomRequest extends Request {
  user?: { id: string; name: string; role: string; type: string };
}

interface CheckinUpdateData {
  checkinRecords?: Array<{
    registrationNumber: number;
    checkedIn?: boolean;
    retrievedBy?: string | null;
  }>;
}

router.put(
  '/checkin/:checkinId',
  checkAuth,
  async (req: CustomRequest, res: Response, next: NextFunction) => {
    try {
      const { checkinId } = req.params;
      const { checkinRecords } = req.body as CheckinUpdateData;
      const userId = req.user?.id;
      const userRole = req.user?.role;

      // Basic validations
      if (!userId) return next(createError(403, 'Usuário não autenticado'));
      if (!checkinId) return next(createError(400, 'ID do check-in é obrigatório'));

      // Parse checkinId
      const parsedCheckinId = parseInt(checkinId);
      if (isNaN(parsedCheckinId)) return next(createError(400, 'ID do check-in inválido'));

      // Get check-in information including event owner
      const [checkinInfo]: any = await db.promise().query(
        `SELECT 
          ec.id,
          e.owner_event
         FROM event_checkins ec
         JOIN events e ON ec.event_id = e.id
         WHERE ec.id = ?`,
        [parsedCheckinId]
      );

      if (checkinInfo.length === 0) {
        return next(createError(404, 'Check-in não encontrado'));
      }

      // Check permissions (admin or event owner)
      if (userRole !== 'admin' && checkinInfo[0].owner_event !== userId) {
        return next(createError(403, 'Sem permissão para atualizar este check-in'));
      }

      // Process individual check-in records if provided
      if (checkinRecords && Array.isArray(checkinRecords)) {
        for (const record of checkinRecords) {
          if (!record.registrationNumber) continue;

          const updateFields: string[] = [];
          const updateValues: any[] = [];

          if (record.checkedIn !== undefined) {
            updateFields.push('checked_in = ?');
            updateValues.push(record.checkedIn);
            
            if (record.checkedIn) {
              updateFields.push('checked_at = CURRENT_TIMESTAMP');
              updateFields.push('retrieved_by = ?');
              updateValues.push(record.retrievedBy ?? null);
            } else {
              updateFields.push('checked_at = NULL');
              updateFields.push('retrieved_by = NULL');
            }
          }

          if (updateFields.length > 0) {
            await db.promise().query(
              `UPDATE event_checkin_records 
               SET ${updateFields.join(', ')} 
               WHERE checkin_id = ? AND registration_number = ?`,
              [...updateValues, parsedCheckinId, record.registrationNumber]
            );
          }
        }
      }

      // Get updated statistics
      const [stats]: any = await db.promise().query(
        `SELECT 
           COUNT(*) as total_participants,
           SUM(CASE WHEN checked_in = true THEN 1 ELSE 0 END) as checked_in_count
         FROM event_checkin_records 
         WHERE checkin_id = ?`,
        [parsedCheckinId]
      );

      res.status(200).json({
        success: true,
        message: 'Check-in atualizado com sucesso',
        data: {
          stats: stats[0],
          updatedRecords: checkinRecords || [],
        },
      });
    } catch (err: any) {
      console.error('Erro ao atualizar check-in:', {
        message: err.message,
        stack: err.stack,
        sqlMessage: err.sqlMessage,
        sqlState: err.sqlState,
        code: err.code,
      });

      if (err.status) {
        return next(err);
      }

      return next(createError(500, 'Erro interno ao atualizar o check-in'));
    }
  }
);

export default router;