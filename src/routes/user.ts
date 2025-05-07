import express, { Request, Response, NextFunction } from 'express';
import createError from 'http-errors';
import db from '../database/db';
import dotenv from 'dotenv';
import { checkAuth } from '../middlewares/checkAuth';
import { checkRole } from '../middlewares/checkRole';

dotenv.config();

const router = express.Router();

// Rota GET para obter informações de um usuário
router.get(
  '/user/:id',
  checkAuth,
  checkRole(['admin', 'events_owner', 'user']),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const { id } = req.params;
    const userId = (req as any).user.id;
    const requesterRole = (req as any).user.role;

    // Verifica se o ID é válido
    if (!/^\d+$/.test(id)) {
      return next(createError(400, 'ID do usuário deve conter apenas números.'));
    }

    // Verifica permissão: user e events_owner só podem acessar a si mesmos
    if (userId !== parseInt(id, 10) && requesterRole !== 'admin') {
      return next(createError(403, 'Você não tem permissão para acessar este usuário.'));
    }

    try {
      const [rows]: any[] = await db.promise().query(
        'SELECT id, first_name, last_name, email, cpf, address, house_number, neighborhood, postal_code, city, state, country, phone, emergency_contact_phone, emergency_contact_name, birth_date, gender, marketing_opt_in FROM users WHERE id = ?',
        [id]
      );

      if (!rows || rows.length === 0) {
        return next(createError(404, 'Usuário não encontrado.'));
      }

      res.status(200).json({ user: rows[0] });
    } catch (error) {
      console.error('Erro ao buscar usuário:', error);
      return next(createError(500, 'Erro interno ao buscar usuário.'));
    }
  }
);

// Nova Rota GET para obter todos os usuários (somente para admin)
router.get(
  '/users',
  checkAuth,
  checkRole(['admin']),  // Apenas admin pode acessar
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const [rows]: any[] = await db.promise().query(
        'SELECT id, first_name, last_name, email, cpf, address, house_number, neighborhood, postal_code, city, state, country, phone, emergency_contact_phone, emergency_contact_name, birth_date, gender, marketing_opt_in, role FROM users'
      );

      if (!rows || rows.length === 0) {
        return next(createError(404, 'Nenhum usuário encontrado.'));
      }

      res.status(200).json({ users: rows });
    } catch (error) {
      console.error('Erro ao buscar usuários:', error);
      return next(createError(500, 'Erro interno ao buscar usuários.'));
    }
  }
);

export default router;
