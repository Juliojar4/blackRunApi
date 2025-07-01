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

//apagar conta
router.delete(
  '/user/delete/:id',
  checkAuth,
  checkRole(['admin', 'events_owner', 'user']),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const { id } = req.params;
    const requesterRole = (req as any).user.role;
    const requesterId = (req as any).user.id;

    // Busca o role do usuário que será deletado
    db.query(
      'SELECT role FROM users WHERE id = ?',
      [id],
      (err: QueryError | null, result: any[]) => {
        if (err) {
          console.error('Erro ao buscar usuário:', err);
          return res.status(500).json({
            error: 'Erro ao verificar usuário',
            details: 'Ocorreu um erro inesperado ao verificar o usuário'
          });
        }
        
        if (result.length === 0) {
          return res.status(404).json({
            error: 'Usuário não encontrado',
            details: 'O usuário que você está tentando deletar não foi encontrado'
          });
        }

        const targetRole = result[0].role;

        // Verificações de permissão
        if (requesterRole === 'user' && requesterId != id) {
          return res.status(403).json({
            error: 'Acesso negado',
            details: 'Você só pode deletar a sua própria conta'
          });
        }

        if (requesterRole === 'events_owner' && requesterId != id) {
          return res.status(403).json({
            error: 'Acesso negado',
            details: 'Você só pode deletar a sua própria conta'
          });
        }

        // Executar a exclusão
        db.query('DELETE FROM users WHERE id = ?', [id], (err: QueryError | null, result: any) => {
          if (err) {
            console.error('Erro ao deletar usuário:', err);
            
            // Tratamento especial para erro de foreign key
            if (err.code === 'ER_ROW_IS_REFERENCED_2') {
              return res.status(409).json({
                error: 'Não é possível deletar o usuário',
                details: 'Este usuário possui registros associados no sistema (como check-ins em eventos) e não pode ser removido'
              });
            }

            // Erro genérico de banco de dados
            return res.status(500).json({
              error: 'Erro ao deletar usuário',
              details: 'Ocorreu um erro inesperado ao tentar deletar o usuário'
            });
          }

          if (result.affectedRows === 0) {
            return res.status(404).json({
              error: 'Usuário não encontrado',
              details: 'O usuário já foi removido ou não existe'
            });
          }

          console.log(`Usuário com ID ${id} deletado por ${requesterRole} (${requesterId})`);
          res.status(200).json({ 
            success: true,
            message: 'Usuário deletado com sucesso', 
            userId: id 
          });
        });
      }
    );
  }
);
// Exporta o router para que possa ser importado em outros arquivos
export default router;
