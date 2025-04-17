import express, { Request, Response, NextFunction } from 'express';
import createError from 'http-errors';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import db from '../database/db';
import dotenv from 'dotenv';
import rateLimit from 'express-rate-limit';

import nodemailer from 'nodemailer';

import { body, header, cookie, validationResult } from 'express-validator';

dotenv.config();
const router = express.Router();
const JWT_SECRET = process.env.JWT_SECRET || 'blackrun';

// Rota para recuperar a senha que enviamos o link para recuperar senha

const FRONTEND_URL = process.env.FRONTEND_URL || 'http://127.0.0.1/forgot-password'; // Usa o valor do .env ou o padrão

interface UserRow {
  id: number;
}

const forgotPasswordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutos
  max: 5, // Limita a 5 requisições
  handler: (req: Request, res: Response, next: NextFunction, options: any) => {
    return res.status(options.statusCode).json({
      status: options.statusCode,
      error: 'Too Many Requests',
      message: 'Muitas tentativas. Tente novamente em 15 minutos.',
    });
  },
});

// Middleware de validação e sanitização
const forgotPasswordValidation = [
  body('email')
    .trim() // Remove espaços em branco no começo e no fim
    .isEmail()
    .withMessage('Email inválido') // Verifica se é um email válido
    .normalizeEmail(), // Normaliza o email para um formato padrão
];

// Rota de esqueci a senha
router.post(
  '/forgot-password',
  forgotPasswordLimiter,
  forgotPasswordValidation,
  async (req: Request, res: Response, next: NextFunction) => {
    // Verifica erros de validação
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return next(createError(400, { errors: errors.array() }));
    }

    const { email } = req.body;

    try {
      if (!email) {
        return next(createError(400, 'Email é obrigatório'));
      }

      // Verifica se o e-mail existe no banco
      const [results]: any[] = await db
        .promise()
        .query('SELECT * FROM users WHERE email = ?', [email]);

      // Sempre responde igual, mesmo se o e-mail não existir
      res.json({
        message: 'Se o e-mail estiver cadastrado, você receberá um link de recuperação.',
      });

      if (results.length === 0) return; // Se o e-mail não existir, nada é feito

      const user = results[0];

      // Invalida tokens anteriores de reset de senha para o usuário
      await db
        .promise()
        .query("DELETE FROM tokens WHERE user_id = ? AND type = 'reset_password'", [user.id]);

      // Gera o token de reset de senha
      const token = jwt.sign(
        { id: user.id, email: user.email, type: 'reset_password' },
        JWT_SECRET,
        { expiresIn: '1h' } // Expira em 1 hora
      );

      // Adiciona o novo token à tabela de tokens
      await db
        .promise()
        .query('INSERT INTO tokens (user_id, token, type) VALUES (?, ?, ?)', [
          user.id,
          token,
          'reset_password',
        ]);

      // Gera o link de reset de senha
      const resetLink = `${FRONTEND_URL.replace(/\/$/, '')}/resetar-senha?token=${token}`;

      // Configuração do transporte para envio de e-mail
      const transporter = nodemailer.createTransport({
        service: 'gmail',
        auth: {
          user: process.env.EMAIL_USER,
          pass: process.env.EMAIL_PASS,
        },
      });

      // Envia o e-mail com o link de recuperação
      await transporter.sendMail({
        from: `"Recuperação de Senha - Nome do Projeto" <${process.env.EMAIL_USER}>`,
        to: email,
        subject: 'Recuperação de Senha - Nome do Projeto',
        html: `
        <p>Você solicitou a redefinição de senha. Clique no link abaixo para continuar:</p>
        <p><a href="${resetLink}" style="background:#4CAF50;color:white;padding:10px 15px;text-decoration:none;border-radius:5px;">Redefinir Senha</a></p>
        <p>Ou copie e cole o link no navegador: ${resetLink}</p>
        <br/>
        <p>Se você não solicitou isso, ignore este e-mail.</p>
      `,
      });
    } catch (error: any) {
      console.error('Erro em /forgot-password:', error);
      return next(createError(500, 'Erro interno ao enviar e-mail de recuperação'));
    }
  }
);

// Middleware de rate limiter
const resetPasswordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutos
  max: 5, // Limita a 5 requisições
  handler: (req: Request, res: Response, next: NextFunction, options: any) => {
    return res.status(options.statusCode).json({
      status: options.statusCode,
      error: 'Too Many Requests',
      message: 'Muitas tentativas. Tente novamente em 15 minutos.',
    });
  },
});

// Middleware de validação e sanitização para reset de senha
const resetPasswordValidation = [
  body('token').notEmpty().withMessage('Token é obrigatório').trim(),

  body('newPassword')
    .notEmpty()
    .withMessage('Nova senha é obrigatória')
    .trim()
    .isLength({ min: 8 })
    .withMessage('A nova senha deve ter no mínimo 8 caracteres')
    .matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,}$/)
    .withMessage(
      'A nova senha deve conter pelo menos uma letra maiúscula, uma minúscula, um número e um símbolo.'
    ),
];

// Rota de reset de senha
router.post(
  '/reset-password',
  resetPasswordLimiter,
  resetPasswordValidation,
  async (req: Request, res: Response, next: NextFunction) => {
    // Verifica erros de validação
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return next(createError(400, { errors: errors.array() }));
    }

    const { token, newPassword } = req.body;

    try {
      if (!token || !newPassword) {
        return next(createError(400, 'Token e nova senha são obrigatórios.'));
      }

      // Verifica se o token existe e está válido (a expiração será automaticamente verificada pelo JWT)
      const [tokenResults]: any[] = await db
        .promise()
        .query("SELECT * FROM tokens WHERE token = ? AND type = 'reset_password'", [token]);

      if (tokenResults.length === 0) {
        return next(createError(400, 'Token inválido ou expirado.'));
      }

      const decoded = jwt.verify(token, JWT_SECRET) as any;

      if (decoded.type !== 'reset_password') {
        return next(createError(400, 'Token inválido para redefinição de senha.'));
      }

      const userId = decoded.id;

      // Criptografa a nova senha
      const hashedPassword = await bcrypt.hash(newPassword, 10);

      // Atualiza a senha no banco de dados
      await db
        .promise()
        .query('UPDATE users SET password = ? WHERE id = ?', [hashedPassword, userId]);

      // Marca o token como usado (não é mais necessário, mas podemos marcar no banco para fins de controle)
      await db
        .promise()
        .query("DELETE FROM tokens WHERE token = ? AND type = 'reset_password'", [token]);

      res.json({ message: 'Senha redefinida com sucesso!' });
    } catch (err: any) {
      console.error('Erro em /reset-password:', err);
      if (err.name === 'TokenExpiredError') {
        return next(createError(401, 'Token expirado.'));
      }
      return next(createError(500, 'Erro interno ao redefinir a senha.'));
    }
  }
);

// Exporta o router para que possa ser importado em outros arquivos
export default router;
