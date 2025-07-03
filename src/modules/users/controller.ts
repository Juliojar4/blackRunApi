import { Request, Response, NextFunction } from 'express';
import createError from 'http-errors';
import { validationResult } from 'express-validator';
import { loginUser } from './service';

export async function login(req: Request, res: Response, next: NextFunction) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return next(createError(400, { errors: errors.array() }));
  }

  const { email, password, deviceType } = req.body;

  try {
    const { token, user, tokenType } = await loginUser(email, password, deviceType);

    if (tokenType === 'web_login') {
      res.cookie('token', token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'strict',
        maxAge: 90 * 24 * 60 * 60 * 1000,
      });
    }

    res.json({
      message: 'Login realizado com sucesso',
      token,
      user: {
        id: user.id,
        name: user.first_name,
        last_name: user.last_name,
        role: user.role,
      },
    });
  } catch (error: any) {
    if (error.status) return next(error);
    console.error(error);
    return next(createError(401, error.message || 'Erro ao fazer login'));
  }
}
