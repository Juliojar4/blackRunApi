import express, { Request, Response, NextFunction } from "express";
import createError from 'http-errors';
import dotenv from 'dotenv';
import rateLimit from 'express-rate-limit';


import { body, header, cookie, validationResult } from 'express-validator';


dotenv.config();
const router = express.Router();

// Configuração do rate limiter
const contactRateLimiter = rateLimit({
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
  
  const contactValidation = [
    body('name')
      .trim()
      .isLength({ min: 3, max: 50 }).withMessage('O nome deve ter entre 3 e 50 caracteres.')
      .escape(),
  
    body('email')
      .trim()
      .isEmail().withMessage('O e-mail deve ser válido.')
      .isLength({ min: 5, max: 100 }).withMessage('O e-mail deve ter entre 5 e 100 caracteres.')
      .escape(),
  
    body('phone')
      .trim()
      .matches(/^\d{10,11}$/).withMessage('O telefone deve conter apenas números e ter entre 10 e 11 dígitos.')
      .escape(),
  
    body('subject')
      .trim()
      .isLength({ min: 3, max: 100 }).withMessage('O assunto deve ter entre 3 e 100 caracteres.')
      .escape(),
  
    body('comments')
      .optional()
      .trim()
      .escape()
  ];
  
  router.post("/contact", contactRateLimiter, contactValidation, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    // Verifica erros de validação
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return next(createError(400, { errors: errors.array() }));
    }
  
    const { name, email, phone, subject, comments } = req.body;
  
    try {
      const message = `Name: ${name || ""}
      Email: ${email || ""}
      Phone: ${phone}
      Subject: ${subject || ""}
      Comments: ${comments || ""}`;
  
      const encodedMessage = encodeURIComponent(message);
  
      // Limpa o telefone (remove qualquer caractere não numérico) e prepara o número para o formato internacional
      const cleanPhone = phone.replace(/\D/g, "");
      const internationalPhone = `55${cleanPhone}`;
  
      // Gera a URL do WhatsApp
      const url = `https://wa.me/${internationalPhone}?text=${encodedMessage}`;
  
      // Retorna a URL gerada
      res.status(200).json({ whatsappUrl: url });
    } catch (error) {
      console.error("Erro ao gerar link de contato", error);
      return next(createError(500, "Erro ao gerar link de contato"));
    }
  });

// Exporta o router para que possa ser importado em outros arquivos
export default router;