import express, { Request, Response, NextFunction } from 'express';
import createError from 'http-errors';
import bcrypt from 'bcrypt';
import db from '../database/db';
import { QueryError } from 'mysql2';
import dotenv from 'dotenv';

import { body, header, cookie, validationResult } from 'express-validator';
import sanitizeHtml from 'sanitize-html';

dotenv.config();

const router = express.Router();

// Função de sanitização e validação do corpo da requisição
const validateAndSanitizeNewUser = [
  body('first_name')
    .isLength({ min: 1 })
    .withMessage('Nome não pode ser vazio.')
    .isAlpha('pt-BR', { ignore: ' ' })
    .withMessage('Nome deve conter apenas letras.')
    .customSanitizer((value) => sanitizeHtml(value)), // Remove caracteres especiais para evitar XSS

  body('last_name')
    .isLength({ min: 1 })
    .withMessage('Sobrenome não pode ser vazio.')
    .isAlpha('pt-BR', { ignore: ' ' })
    .withMessage('Sobrenome deve conter apenas letras.')
    .customSanitizer((value) => sanitizeHtml(value)), // Remove caracteres especiais para evitar XSS

  body('email').isEmail().withMessage('E-mail inválido.').normalizeEmail(), // Normaliza o e-mail (ex: converte para minúsculo)

  body('password').isLength({ min: 6 }).withMessage('A senha deve ter pelo menos 6 caracteres.'),
];

// Rota para registrar um novo usuário
router.post(
  '/newuser',
  validateAndSanitizeNewUser,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const errors = validationResult(req);

    // Se houver erros de validação, retornamos um erro com detalhes
    if (!errors.isEmpty()) {
      return next(
        createError(400, {
          message: 'Erro de validação',
          errors: errors.array(),
        })
      );
    }

    const { first_name, last_name, email, password } = req.body;

    try {
      // Primeiro, verificar se o email já existe
      const checkEmailQuery = 'SELECT id FROM users WHERE email = ?';
      db.query(checkEmailQuery, [email], (err: QueryError | null, result: any) => {
        if (err) {
          console.error('Erro ao verificar email:', err);
          return next(createError(500, 'Erro ao verificar se o email é válido.'));
        }

        if (result.length > 0) {
          // Email já existe, retorna erro 409
          return next(createError(409, 'Não foi possível criar conta com esse email.'));
        }

        // Se o email não existe, continua com a criação do usuário
        const hashedPassword = bcrypt.hashSync(password, 10);

        const query = `
        INSERT INTO users (
          first_name, last_name, email, password, role
        ) VALUES (?, ?, ?, ?, ?)
      `;

        const values = [
          first_name,
          last_name,
          email,
          hashedPassword,
          'user', // Sempre 'user' por padrão
        ];

        db.query(query, values, (err: QueryError | null) => {
          if (err) {
            console.error('Erro ao registrar usuário:', err);
            return next(createError(500, 'Erro ao registrar usuário.'));
          }

          // Log de sucesso
          console.log(`Novo usuário criado: ${first_name} ${last_name} - Email: ${email}`);

          res.status(201).json({ message: 'Usuário registrado com sucesso!' });
        });
      });
    } catch (error) {
      console.error('Erro ao criar conta:', error);
      return next(createError(500, 'Erro ao criar conta.'));
    }
  }
);

// Exporta o router para que possa ser importado em outros arquivos
export default router;
