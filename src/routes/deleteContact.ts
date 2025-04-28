import express, { Request, Response, NextFunction } from 'express';
import createError from 'http-errors';
import db from '../database/db';
import { checkAuth } from '../middlewares/checkAuth';
import { checkRole } from '../middlewares/checkRole';

const router = express.Router();

// Rota para deletar um contato
router.delete(
  '/deletecontact/:id',
  checkAuth, // O usuário precisa estar autenticado
  checkRole(['user', 'admin']), // Apenas 'user' ou 'admin' podem deletar os contatos
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const contactId = req.params.id;
    const userId = (req as any).user.id;
    const isAdmin = (req as any).user.role === 'admin'; // Verifica se o usuário é admin

    try {
      // Verificar se o contato existe e se o usuário tem permissão para deletá-lo
      let checkContactQuery = 'SELECT id, user_id FROM contacts WHERE id = ?';
      let queryParams = [contactId];

      // Adiciona a verificação de user_id se não for admin
      if (!isAdmin) {
        checkContactQuery += ' AND user_id = ?';
        queryParams.push(userId); // Garante que o contato é do usuário autenticado
      }

      const [checkContact]: any[] = await db.promise().query(checkContactQuery, queryParams);

      if (!checkContact || checkContact.length === 0) {
        return next(createError(404, 'Contato não encontrado ou você não tem permissão para deletá-lo.'));
      }

      // Deletar o contato
      const deleteQuery = 'DELETE FROM contacts WHERE id = ?';
      await db.promise().query(deleteQuery, [contactId]);

      console.log(`Contato ${contactId} deletado pelo usuário ${userId}`);

      res.status(200).json({ message: 'Contato deletado com sucesso.' });
    } catch (error) {
      console.error('Erro interno ao deletar contato:', error);
      return next(createError(500, 'Erro interno ao deletar contato.'));
    }
  }
);

export default router;
