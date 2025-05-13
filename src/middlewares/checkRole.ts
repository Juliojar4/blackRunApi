import { Request, Response, NextFunction } from 'express';
import createError from 'http-errors';

// Middleware para verificar se o usuário tem uma das roles necessárias
export function checkRole(roles: string[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    const user = req.user;

    if (!user || !user.role) {
      return next(createError(403, 'Acesso negado: usuário não autenticado ou sem role.'));
    }

    if (!roles.includes(user.role)) {
      return next(createError(403, 'Permissão insuficiente'));
    }

    return next();
  };
}
