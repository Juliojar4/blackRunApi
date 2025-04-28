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

      // Verificar se o contato está associado a um pedido
      const checkOrderQuery = 'SELECT id FROM orders WHERE participant_id = ? LIMIT 1';  // A tabela orders tem 'participant_id' como chave estrangeira para contatos
      const [orderResults]: any[] = await db.promise().query(checkOrderQuery, [contactId]);

      if (orderResults && orderResults.length > 0) {
        const orderId = orderResults[0].id;  // Supondo que a coluna de ID do pedido seja 'id'
        return next(createError(409, `Não é possível deletar o contato porque ele está associado ao pedido ID ${orderId}. Por favor, verifique se o contato está em uso em outro registro.`));
      }

      // Tentar deletar o contato
      const deleteQuery = 'DELETE FROM contacts WHERE id = ?';
      await db.promise().query(deleteQuery, [contactId]);

    } catch (error: any) {
      console.error('Erro interno ao deletar contato:', error);

      // Se o erro for referente à chave estrangeira, dar a explicação
      if (error.code === 'ER_ROW_IS_REFERENCED_2') {
        return next(createError(409, 'Não é possível deletar o contato porque ele está associado a um pedido ou outra referência em outro registro.'));
      }

      // Se for outro erro, retorna erro genérico 500
      return next(createError(500, 'Erro interno ao deletar contato.'));
    }

    // Se não ocorrer erro, responde com sucesso
    res.status(200).json({ message: 'Contato deletado com sucesso.' });
  }
);


export default router;
