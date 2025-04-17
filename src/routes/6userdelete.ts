import express, { Request, Response, NextFunction } from 'express';
import createError from 'http-errors';
import bcrypt from 'bcrypt';
import db from '../database/db';
import { QueryError } from 'mysql2';
import dotenv from 'dotenv';

import { body, header, cookie, validationResult } from 'express-validator';
import sanitizeHtml from 'sanitize-html';

//middlewares
import { checkAuth } from '../middlewares/checkAuth';
import { checkRole } from '../middlewares/checkRole';

dotenv.config();

const router = express.Router();

//apagar conta
router.delete(
  '/user/delete/:id',
  checkAuth,
  checkRole(['admin', 'events_owner', 'user']),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const { id } = req.params;
    const requesterRole = (req as any).user.role;
    const requesterId = (req as any).user.id;

    const roleHierarchy: { [key: string]: number } = {
      admin: 3,
      events_owner: 2,
      user: 1,
    };

    // Busca o role do usuário que será deletado
    db.query(
      'SELECT role FROM users WHERE id = ?',
      [id],
      (err: QueryError | null, result: any[]) => {
        if (err) return next(createError(500, 'Erro ao buscar usuário'));
        if (result.length === 0) return next(createError(404, 'Usuário não encontrado'));

        const targetRole = result[0].role;

        // Verificações de permissão
        if (requesterRole === 'user' && requesterId != id) {
          return next(createError(403, 'Você só pode deletar a própria conta.'));
        }

        if (requesterRole === 'events_owner' && requesterId != id) {
          return next(createError(403, 'Você só pode deletar a própria conta.'));
        }

        // Admin pode deletar qualquer um
        // Executar a exclusão
        db.query('DELETE FROM users WHERE id = ?', [id], (err: QueryError | null, result: any) => {
          if (err) return next(createError(500, 'Erro ao deletar usuário'));

          if (result.affectedRows === 0) {
            return next(createError(404, 'Usuário não encontrado ou já deletado'));
          }

          console.log(`Usuário com ID ${id} deletado por ${requesterRole} (${requesterId})`);
          res.status(200).json({ message: 'Usuário deletado com sucesso', userId: id });
        });
      }
    );
  }
);

// Exporta o router para que possa ser importado em outros arquivos
export default router;
