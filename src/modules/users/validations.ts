import rateLimit from 'express-rate-limit';
import { body } from 'express-validator';

export const loginValidation = [
  body('email').trim().isEmail().withMessage('Email inválido').normalizeEmail(),
  body('password').trim().isLength({ min: 8 }).withMessage('Senha muito curta'),
  body('deviceType')
    .optional()
    .trim()
    .isIn(['web_login', 'mobile_login'])
    .withMessage('Tipo de dispositivo inválido'),
];

export const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 1000,
  handler: (req, res, next, options) => {
    return res.status(options.statusCode).json({
      status: options.statusCode,
      error: 'Too Many Requests',
      message: 'Muitas tentativas. Tente novamente em 15 minutos.',
    });
  },
});
