import express, { Request, Response, NextFunction } from 'express';
import createError from 'http-errors';
import dotenv from 'dotenv';

dotenv.config();

const router = express.Router();

router.get('/logout', async (req: Request, res: Response, next: NextFunction) => {
  try {
    // Limpa o cookie de login
    res.clearCookie('token', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
    });

    // Limpa a sessão do servidor
    req.session.destroy((err) => {
      if (err) {
        return next(createError(500, 'Erro ao finalizar a sessão'));
      }

      res.json({ message: 'Logout realizado com sucesso' });
    });
  } catch (err: any) {
    console.error(err);
    return next(createError(500, 'Erro interno ao fazer logout'));
  }
});

// Exporta o router para que possa ser importado em outros arquivos
export default router;
