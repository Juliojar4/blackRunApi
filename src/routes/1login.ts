import express, { Request, Response, NextFunction } from "express";
import createError from 'http-errors';
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import db from "../database/db";
import dotenv from 'dotenv';
import rateLimit from 'express-rate-limit';

import { body, header, cookie, validationResult } from 'express-validator';

dotenv.config();

const router = express.Router();
const JWT_SECRET = process.env.JWT_SECRET || "blackrun";
//sanetize
// Middleware de validação e sanitização
const loginValidation = [
    body('email')
      .trim()
      .isEmail().withMessage('Email inválido')
      .normalizeEmail(),
  
    body('password')
      .trim()
      .isLength({ min: 8 }).withMessage('Senha muito curta'),
  
    body('deviceType')
      .optional()
      .trim()
      .isIn(['web_login', 'mobile_login']).withMessage('Tipo de dispositivo inválido')
  ];
  
  // Rate limiter
  const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutos
    max: 5, // Limita a 5 requisições
    handler: (req: Request, res: Response, next: NextFunction, options: any) => {
      return res.status(options.statusCode).json({
        status: options.statusCode,
        error: 'Too Many Requests',
        message: 'Muitas tentativas. Tente novamente em 15 minutos.'
      });
    }
  });
  
  // Rota de login
  router.post("/login", loginLimiter, loginValidation, async (req: Request, res: Response, next: NextFunction) => {
    // Verifica erros de validação
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return next(createError(400, { errors: errors.array() }));
    }
  
    const { email, password, deviceType } = req.body;
  
    try {
      const query = "SELECT * FROM users WHERE email = ?";
      const [results]: any[] = await db.promise().query(query, [email]);
  
      if (results.length === 0) {
        return next(createError(401, "Verifique seus dados"));
      }
  
      const user = results[0];
  
      if (!user.password) {
        return next(createError(401, "Senha não encontrada"));
      }
  
      const match = await bcrypt.compare(password, user.password);
      if (!match) {
        return next(createError(401, "Senha incorreta"));
      }
  
      const tokenType = deviceType === 'mobile_login' ? 'mobile_login' : 'web_login';
      const expiresIn = tokenType === 'mobile_login' ? '365d' : '90d';
  
      // Geração do token JWT
      const token = jwt.sign(
        {
          id: user.id,
          name: user.first_name,
          role: user.role,
          type: tokenType
        },
        JWT_SECRET,
        { expiresIn }
      );
  
      // Se for uma requisição web, o token é enviado como cookie
      if (tokenType === 'web_login') {
        res.cookie("token", token, {
          httpOnly: true,
          secure: process.env.NODE_ENV === "production",
          sameSite: 'strict',
          maxAge: 90 * 24 * 60 * 60 * 1000 // 90 dias
        });
      }
  
      // Envia a resposta com o token
      res.json({
        message: "Login realizado com sucesso",
        token,
        user: {
          id: user.id,
          name: user.first_name,
          last_name: user.last_name,
          role: user.role
        }
      });
  
    } catch (error: any) {
      if (error.status) return next(error);
      console.error(error);
      return next(createError(500, "Erro interno ao fazer login"));
    }
  });

// Exporta o router para que possa ser importado em outros arquivos
export default router;