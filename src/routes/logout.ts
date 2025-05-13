import express, { Request, Response, NextFunction } from 'express';
import createError from 'http-errors';
import dotenv from 'dotenv';

dotenv.config();

const router = express.Router();

router.get('/logout', (req: Request, res: Response, next: NextFunction) => {
  try {
    // Limpa apenas o cookie (não há sessão no servidor para destruir)
    res.clearCookie('token', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
    });

    res.json({ message: 'Logout realizado com sucesso' });
  } catch (err: any) {
    console.error(err);
    return next(createError(500, 'Erro interno ao fazer logout'));
  }
});

export default router;