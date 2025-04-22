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

// Armazena tokens usados temporariamente em memória
const usedTokens = new Set<string>();

function markTokenAsUsed(token: string) {
  usedTokens.add(token);
  setTimeout(() => {
    usedTokens.delete(token);
  }, 15 * 60 * 1000); // Remove após 15 minutos
}

function isTokenUsed(token: string) {
  return usedTokens.has(token);
}

// Rota para recuperar a senha que enviamos o link para recuperar senha
const FRONTEND_URL = process.env.FRONTEND_URL || 'http://127.0.0.1/forgot-password';

const forgotPasswordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  handler: (req, res, _next, options) => {
    return res.status(options.statusCode).json({
      status: options.statusCode,
      error: 'Too Many Requests',
      message: 'Muitas tentativas. Tente novamente em 15 minutos.',
    });
  },
});

const forgotPasswordValidation = [
  body('email')
    .trim()
    .isEmail()
    .withMessage('Email inválido')
    .normalizeEmail(),
];

// ROTA DE ESQUECI A SENHA
router.post(
  '/forgot-password',
  forgotPasswordLimiter,
  forgotPasswordValidation,
  async (req: Request, res: Response, next: NextFunction) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return next(createError(400, { errors: errors.array() }));
    }

    const { email } = req.body;

    try {
      if (!email) {
        return next(createError(400, 'Email é obrigatório'));
      }

      // Gera o token com expiração de 15 minutos
      const token = jwt.sign(
        { email, type: 'reset_password' },
        JWT_SECRET,
        { expiresIn: '15m' }
      );

      const resetLink = `${FRONTEND_URL.replace(/\/$/, '')}/resetar-senha?token=${token}`;

      const transporter = nodemailer.createTransport({
        service: 'gmail',
        auth: {
          user: process.env.EMAIL_USER,
          pass: process.env.EMAIL_PASS,
        },
      });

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

      res.json({
        message: 'Se o e-mail estiver cadastrado, você receberá um link de recuperação.',
      });
    } catch (error) {
      console.error('Erro em /forgot-password:', error);
      return next(createError(500, 'Erro interno ao enviar e-mail de recuperação'));
    }
  }
);

const resetPasswordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  handler: (req, res, _next, options) => {
    return res.status(options.statusCode).json({
      status: options.statusCode,
      error: 'Too Many Requests',
      message: 'Muitas tentativas. Tente novamente em 15 minutos.',
    });
  },
});

const resetPasswordValidation = [
  body('token').notEmpty().withMessage('Token é obrigatório').trim(),
  body('newPassword')
    .notEmpty()
    .withMessage('Nova senha é obrigatória')
    .trim()
    .isLength({ min: 8 })
    .withMessage('A nova senha deve ter no mínimo 8 caracteres')
    .matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])/)
    .withMessage('A senha deve conter letra maiúscula, minúscula, número e símbolo.'),
];

// ROTA DE RESET DE SENHA
router.post('/reset-password', resetPasswordLimiter, resetPasswordValidation,
  async (req: Request, res: Response, next: NextFunction) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return next(createError(400, { errors: errors.array() }));
    }

    const { token, newPassword } = req.body;

    try {
      let decoded: any;
      try {
        decoded = jwt.verify(token, JWT_SECRET);
      } catch (err: any) {
        if (err.name === 'TokenExpiredError') {
          return next(createError(401, 'Token expirado.'));
        }
        return next(createError(400, 'Token inválido.'));
      }

      if (decoded.type !== 'reset_password' || !decoded.email) {
        return next(createError(400, 'Token inválido.'));
      }

      // Verifica se o token já foi usado
      if (isTokenUsed(token)) {
        return next(createError(400, 'Este link de redefinição de senha já foi usado.'));
      }

      // Busca o usuário pelo email
      const [results]: any[] = await db
        .promise()
        .query('SELECT * FROM users WHERE email = ?', [decoded.email]);

      if (results.length === 0) {
        return next(createError(400, 'Erro ao enviar email.'));
      }

      const user = results[0];

      // Criptografa e atualiza a senha
      const hashedPassword = await bcrypt.hash(newPassword, 10);

      await db
        .promise()
        .query('UPDATE users SET password = ? WHERE id = ?', [hashedPassword, user.id]);

      // Marca o token como usado
      markTokenAsUsed(token);

      res.json({ message: 'Senha redefinida com sucesso!' });
    } catch (err) {
      console.error('Erro em /reset-password:', err);
      return next(createError(500, 'Erro interno ao redefinir a senha.'));
    }
  }
);

// Exporta o router para que possa ser importado em outros arquivos
export default router;
