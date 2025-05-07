import express, { Request, Response, NextFunction } from 'express';
import createError from 'http-errors';
import db from '../database/db';
import { checkAuth } from '../middlewares/checkAuth';
import { checkRole } from '../middlewares/checkRole';
const router = express.Router();

// Nova Rota GET para obter todos os usuários (somente para admin)
router.get(
  '/allcontacts',
  checkAuth, // O usuário precisa estar autenticado
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const user = (req as any).user;
    const userId = user.id;
    const userRole = user.role;

    try {
      let query: string;
      let params: any[] = [];

      if (userRole === 'admin') {
        // Admin pode ver todos os contatos
        query = 'SELECT * FROM contacts';
      } else {
        // Usuários comuns só veem seus próprios contatos
        query = 'SELECT * FROM contacts WHERE user_id = ?';
        params = [userId];
      }

      const [contacts]: any[] = await db.promise().query(query, params);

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
