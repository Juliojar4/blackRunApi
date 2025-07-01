import express, { Request, Response, NextFunction } from 'express';
import createError from 'http-errors';
import db from '../database/db';
import { QueryError } from 'mysql2';
import dotenv from 'dotenv';

//middlewares
import { checkAuth } from '../middlewares/checkAuth';
import { checkRole } from '../middlewares/checkRole';

dotenv.config();
const router = express.Router();

//deletar evento
router.delete(
  '/deleteevent/:id',
  checkAuth,
  async (req: Request, res: Response<any, any>, next: NextFunction): Promise<any> => {
    const eventId = req.params.id;
    const requester = (req as any).user;
    const requesterRole = requester.role;
    const requesterId = requester.id;

    if (!eventId || isNaN(Number(eventId))) {
      return res.status(400).json({
        error: 'ID inválido',
        details: 'O ID do evento fornecido é inválido'
      });
    }

    const roleHierarchy: { [key: string]: number } = {
      admin: 2,
      events_owner: 1,
      user: 0,
    };

    if (roleHierarchy[requesterRole] < 1) {
      return res.status(403).json({
        error: 'Acesso negado', 
        details: 'Você não tem permissão para deletar eventos'
      });
    }

    try {
      const ownerId = await new Promise<string | null>((resolve, reject) => {
        db.query(
          'SELECT owner_event FROM events WHERE id = ?',
          [eventId],
          (err: QueryError | null, results: any[]) => {
            if (err) {
              console.error('Erro ao buscar evento:', err);
              return reject(err);
            }
            if (results.length === 0) return resolve(null);
            resolve(results[0].owner_event);
          }
        );
      });

      if (!ownerId) {
        return res.status(404).json({
          error: 'Evento não encontrado',
          details: 'O evento que você está tentando deletar não existe'
        });
      }

      if (requesterRole === 'events_owner' && ownerId !== requesterId) {
        return res.status(403).json({
          error: 'Acesso negado',
          details: 'Você só pode deletar eventos que você criou'
        });
      }

      // Deletar relacionamentos com tags
      await new Promise<void>((resolve, reject) => {
        db.query('DELETE FROM events_tags WHERE event_id = ?', [eventId], (err: QueryError | null) => {
          if (err) return reject(err);
          resolve();
        });
      });

      // Deletar variações
      await new Promise<void>((resolve, reject) => {
        db.query('DELETE FROM variations WHERE event_id = ?', [eventId], (err: QueryError | null) => {
          if (err) return reject(err);
          resolve();
        });
      });

      // Deletar evento principal
      await new Promise<void>((resolve, reject) => {
        db.query('DELETE FROM events WHERE id = ?', [eventId], (err: QueryError | null, result: any) => {
          if (err) {
            console.error('Erro ao deletar evento:', err);
            
            if (err.code === 'ER_ROW_IS_REFERENCED_2') {
              return (res as any).status(409).json({
                error: 'Não é possível deletar o evento',
                details: 'Este evento possui registros associados (como check-ins) e não pode ser removido'
              });
            }
            reject(err);
          }
          
          if (result.affectedRows === 0) {
            return (res as any).status(404).json({
              error: 'Evento não encontrado',
              details: 'O evento já foi removido ou não existe'
            });
          }
          resolve();
        });
      });

      // Limpar tags órfãs
      await new Promise<void>((resolve, reject) => {
        db.query(
          'DELETE FROM tags WHERE id NOT IN (SELECT DISTINCT tag_id FROM events_tags)',
          (err: QueryError | null) => {
            if (err) console.error('Erro ao limpar tags órfãs:', err);
            resolve();
          }
        );
      });

      return (res as any).status(200).json({
        success: true,
        message: 'Evento e dados relacionados deletados com sucesso',
        eventId,
        deletedBy: requesterId,
      });

    } catch (error: any) {
      console.error('Erro ao deletar evento:', error);
      
      if (!res.headersSent) {
        return (res as any).status(500).json({
          error: 'Erro ao deletar evento',
          details: 'Ocorreu um erro inesperado ao tentar deletar o evento'
        });
      }
    }
  }
);

export default router;