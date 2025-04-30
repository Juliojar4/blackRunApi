import express, { Request, Response, NextFunction } from 'express';
import createError from 'http-errors';
import db from '../database/db';
import { body, validationResult } from 'express-validator';
import { checkAuth } from '../middlewares/checkAuth';
import { checkRole } from '../middlewares/checkRole';
import { isValidCPF } from '../helpers/cpfHelper';
import { sanitizeText } from '../helpers/sanitizeText';
import { convertToDatabaseFormat } from '../helpers/dateUtils';

const router = express.Router();

// Rota para buscar todos os contatos do usuário logado
router.get(
    '/contacts',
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
