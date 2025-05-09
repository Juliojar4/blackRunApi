import express, { Request, Response, NextFunction } from 'express';
import createError from 'http-errors';
import db from '../database/db';
import { checkAuth } from '../middlewares/checkAuth';
import { checkRole } from '../middlewares/checkRole';
const router = express.Router();

// Nova Rota GET para obter todos os usuários (somente para admin)
router.get(
  '/allcontacts/:userId',
  checkAuth, // O usuário precisa estar autenticado
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const loggedUser = (req as any).user;
    const loggedUserRole = loggedUser.role;
    const loggedUserId = loggedUser.id;

    const requestedUserId = req.params.userId;

    // Log para mostrar que a API foi chamada
    console.log(`API chamada para buscar contatos. Usuário logado: ${loggedUserId} (${loggedUserRole}), tentando acessar os contatos do usuário: ${requestedUserId}`);

    try {
      let query: string;
      let params: any[] = [];

      if (loggedUserRole === 'admin' || loggedUserId === requestedUserId) {
        // Admins ou o próprio usuário podem ver os contatos
        query = 'SELECT * FROM contacts WHERE user_id = ?';
        params = [requestedUserId];

        // Log para mostrar a consulta SQL
        console.log(`Consulta SQL gerada: ${query} com parâmetros: ${JSON.stringify(params)}`);
      } else {
        // Usuário comum tentando acessar dados de outro usuário
        return next(createError(403, 'Você não tem permissão para acessar os contatos deste usuário.'));
      }

      const [contacts]: any[] = await db.promise().query(query, params);

      if (contacts.length === 0) {
        console.log(`Nenhum contato encontrado para o usuário ${requestedUserId}`);
        return next(createError(404, 'Nenhum contato encontrado.'));
      }

      console.log(`Contatos encontrados para o usuário ${requestedUserId}: ${contacts.length} contatos`);
      res.status(200).json({
        message: 'Contatos encontrados.',
        data: contacts,
      });
    } catch (error) {
      console.error('Erro ao buscar contatos:', error);
      return next(createError(500, 'Erro interno ao buscar contatos.'));
    }
  }
);



// Rota para buscar todos os meus contatos do usuário logado
router.get(
    '/mycontacts',
    checkAuth, // O usuário precisa estar autenticado
    async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      const userId = (req as any).user.id; // ID do usuário logado
  
      try {
        // Consulta para buscar todos os contatos do usuário
        const query = 'SELECT * FROM contacts WHERE user_id = ?';
        const [contacts]: any[] = await db.promise().query(query, [userId]);
  
        if (contacts.length === 0) {
          return next(createError(404, 'Nenhum contato encontrado.'));
        }
  
        res.status(200).json({
          message: 'Contatos encontrados.',
          data: contacts,
        });
      } catch (error) {
        console.error('Erro ao buscar contatos:', error);
        return next(createError(500, 'Erro interno ao buscar contatos.'));
      }
    }
  );

  // Rota para buscar um contato específico do usuário logado
  router.get(
    '/contact/:id',
    checkAuth, // O usuário precisa estar autenticado
    async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      const userId = (req as any).user.id; // ID do usuário logado
      const isAdmin = (req as any).user.role === 'admin'; // Verifica se o usuário é admin
      const contactId = req.params.id; // ID do contato na URL
  
      try {
        let query = 'SELECT * FROM contacts WHERE id = ?';
        let queryParams: any[] = [contactId];
  
        // Se o usuário não for admin, só poderá acessar seus próprios contatos
        if (!isAdmin) {
          query += ' AND user_id = ?';
          queryParams.push(userId); // Garante que o contato é do usuário logado
        }
  
        // Realiza a consulta para buscar o contato
        const [contact]: any[] = await db.promise().query(query, queryParams);
  
        if (contact.length === 0) {
          return next(createError(404, 'Contato não encontrado ou você não tem permissão para visualizá-lo.'));
        }
  
        // Retorna o contato encontrado
        res.status(200).json({
          message: isAdmin ? 'Contato encontrado.' : 'Seu contato encontrado.',
          data: contact[0], // Retorna o primeiro contato encontrado
        });
      } catch (error) {
        console.error('Erro ao buscar contato:', error);
        return next(createError(500, 'Erro interno ao buscar contato.'));
      }
    }
  );
  
  

export default router;
