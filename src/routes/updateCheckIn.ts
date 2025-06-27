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
  giftsQuantity?: number;
  checkinRecords?: Array<{
    orderId: number;
    checkedIn?: boolean;
    hasGift?: boolean;
    retrievedBy?: string; 
  }>;
}

router.put(
  '/checkin/:checkinId',
  checkAuth,
  async (req: CustomRequest, res: Response, next: NextFunction) => {
    try {
      const { checkinId } = req.params;
      const { giftsQuantity, checkinRecords } = req.body as CheckinUpdateData;
      const userId = req.user?.id;

      // Basic validations
      if (!userId) return next(createError(403, 'Usuário não autenticado'));
      if (!checkinId) return next(createError(400, 'ID do check-in é obrigatório'));

      // Parse checkinId
      const parsedCheckinId = parseInt(checkinId);
      if (isNaN(parsedCheckinId)) return next(createError(400, 'ID do check-in inválido'));

      // Get check-in information
      const [checkin]: any = await db.promise().query(
        'SELECT ec.id, ec.event_id, ec.gifts_quantity, e.owner_event, e.maximum_capacity ' +
        'FROM event_checkins ec JOIN events e ON ec.event_id = e.id WHERE ec.id = ?',
        [parsedCheckinId]
      );

      if (checkin.length === 0) {
        return next(createError(404, 'Check-in não encontrado'));
      }

      // Check permissions (admin or event owner)
      if (req.user?.role !== 'admin' && checkin[0].owner_event !== userId) {
        return next(createError(403, 'Sem permissão para atualizar este check-in'));
      }

      // Validate and process gifts quantity if provided
      if (giftsQuantity !== undefined) {
        const parsedGiftsQty = parseInt(giftsQuantity.toString());
        if (isNaN(parsedGiftsQty) || parsedGiftsQty < 0) {
          return next(createError(400, 'Quantidade de brindes inválida'));
        }

        // Validate against event maximum capacity
        if (checkin[0].maximum_capacity !== null && 
            parsedGiftsQty > checkin[0].maximum_capacity) {
          return next(createError(400, `Quantidade de brindes não pode exceder ${checkin[0].maximum_capacity}`));
        }

        // Get current count of participants with gifts
        const [currentGifts]: any = await db.promise().query(
          'SELECT COUNT(*) as count FROM event_checkin_records WHERE checkin_id = ? AND has_gift = true',
          [parsedCheckinId]
        );

        const currentGiftsCount = currentGifts[0].count;

        // Update gifts quantity
        await db.promise().query(
          'UPDATE event_checkins SET gifts_quantity = ? WHERE id = ?',
          [parsedGiftsQty, parsedCheckinId]
        );

        // Redistribute gifts if quantity changed
        if (parsedGiftsQty !== checkin[0].gifts_quantity) {
          await db.promise().query(
            'UPDATE event_checkin_records SET has_gift = false WHERE checkin_id = ?',
            [parsedCheckinId]
          );

          await db.promise().query(
            `UPDATE event_checkin_records 
             SET has_gift = true 
             WHERE checkin_id = ? 
             ORDER BY 
               checked_in DESC,
               id ASC 
             LIMIT ?`,
            [parsedCheckinId, parsedGiftsQty]
          );
        }
      }

      // Process individual check-in records if provided
      if (checkinRecords && Array.isArray(checkinRecords)) {
        for (const record of checkinRecords) {
          if (!record.orderId) continue;

          const updateFields: string[] = [];
          const updateValues: any[] = [];

          if (record.checkedIn !== undefined) {
            updateFields.push('checked_in = ?');
            updateValues.push(record.checkedIn);
            
            if (record.checkedIn) {
              updateFields.push('checked_at = CURRENT_TIMESTAMP');
              // Se checkedIn é true e retrievedBy foi fornecido
              if (record.retrievedBy) {
                updateFields.push('retrieved_by = ?');
                updateValues.push(record.retrievedBy);
              } else {
                // Se não foi fornecido, usa o nome do próprio usuário
                const [user]: any = await db.promise().query(
                  'SELECT first_name, last_name FROM users WHERE id = ?',
                  [userId]
                );
                const userName = `${user[0].first_name} ${user[0].last_name}`;
                updateFields.push('retrieved_by = ?');
                updateValues.push(userName);
              }
            } else {
              updateFields.push('checked_at = NULL');
              updateFields.push('retrieved_by = NULL');
            }
          }

          if (record.hasGift !== undefined) {
            updateFields.push('has_gift = ?');
            updateValues.push(record.hasGift);
          }

          if (updateFields.length > 0) {
            await db.promise().query(
              `UPDATE event_checkin_records 
               SET ${updateFields.join(', ')} 
               WHERE checkin_id = ? AND order_id = ?`,
              [...updateValues, parsedCheckinId, record.orderId]
            );
          }
        }
      }

      // Get updated check-in data and statistics
      const [updatedCheckin]: any = await db.promise().query(
        'SELECT id, event_id, gifts_quantity FROM event_checkins WHERE id = ?',
        [parsedCheckinId]
      );

      const [stats]: any = await db.promise().query(
        `SELECT 
           COUNT(*) as total_participants,
           SUM(CASE WHEN checked_in = true THEN 1 ELSE 0 END) as checked_in_count,
           SUM(CASE WHEN has_gift = true THEN 1 ELSE 0 END) as gifts_distributed,
           SUM(CASE WHEN order_status != 'paid' THEN 1 ELSE 0 END) as pending_payments
         FROM event_checkin_records 
         WHERE checkin_id = ?`,
        [parsedCheckinId]
      );

      res.status(200).json({
        success: true,
        message: 'Check-in atualizado com sucesso',
        data: {
          checkin: updatedCheckin[0],
          stats: stats[0], // Inclui estatísticas gerais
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