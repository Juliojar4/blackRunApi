import express, { Request, Response, NextFunction } from 'express';
import db from '../database/db';
import { checkAuth } from '../middlewares/checkAuth';
import createError from 'http-errors';

const router = express.Router();

// Interface for custom request
interface CustomRequest extends Request {
  user?: { id: string; name: string; role: string; type: string };
}

router.delete(
  '/checkin/:checkinId',
  checkAuth,
  async (req: CustomRequest, res: Response, next: NextFunction) => {
    // Obtenha uma conexão do pool
    const connection = await db.promise().getConnection();
    
    try {
      const { checkinId } = req.params;
      const userId = req.user?.id;

      // Basic validations
      if (!userId) return next(createError(403, 'Usuário não autenticado'));
      if (!checkinId) return next(createError(400, 'ID do check-in é obrigatório'));

      // Parse checkinId
      const parsedCheckinId = parseInt(checkinId);
      if (isNaN(parsedCheckinId)) return next(createError(400, 'ID do check-in inválido'));

      // Inicie a transação
      await connection.beginTransaction();

      try {
        // Get check-in information dentro da transação
        const [checkin]: any = await connection.query(
          'SELECT ec.id, ec.event_id, ec.created_by, e.owner_event FROM event_checkins ec ' +
          'JOIN events e ON ec.event_id = e.id WHERE ec.id = ?',
          [parsedCheckinId]
        );

        if (checkin.length === 0) {
          await connection.rollback();
          return next(createError(404, 'Check-in não encontrado'));
        }

        // Check permissions (admin or event owner)
        if (req.user?.role !== 'admin' && checkin[0].owner_event !== userId && checkin[0].created_by !== userId) {
          await connection.rollback();
          return next(createError(403, 'Sem permissão para deletar este check-in'));
        }

        // Delete all check-in records first
        await connection.query(
          'DELETE FROM event_checkin_records WHERE checkin_id = ?',
          [parsedCheckinId]
        );

        // Then delete the main check-in
        await connection.query(
          'DELETE FROM event_checkins WHERE id = ?',
          [parsedCheckinId]
        );

        // Commit transaction
        await connection.commit();

        res.status(200).json({
          message: 'Check-in deletado com sucesso',
          deletedCheckinId: parsedCheckinId
        });
      } catch (error) {
        // Rollback transaction in case of error
        await connection.rollback();
        throw error;
      }
    } catch (err: any) {
      console.error('Erro ao deletar check-in:', {
        message: err.message,
        stack: err.stack,
        sqlMessage: err.sqlMessage,
        sqlState: err.sqlState,
        code: err.code
      });

      if (err.status) {
        return next(err);
      }

      return next(createError(500, 'Erro interno ao deletar o check-in'));
    } finally {
      // Libere a conexão de volta para o pool
      if (connection) connection.release();
    }
  }
);

export default router;