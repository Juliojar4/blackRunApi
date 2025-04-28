import { Request, Response, NextFunction } from 'express';
import createError from 'http-errors';

// Função de middleware para verificar se o usuário tem a role necessária
export function checkRole(roles: string[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    const userRole = (req as any).user?.role; // A role do usuário vem do token decodificado

    if (!userRole) {
      return next(createError(403, 'Acesso negado, role do usuário não encontrada.'));
    }

    if (!roles.includes(userRole)) {
      // Utilizando http-errors para erro de permissão insuficiente
      return next(createError(403, 'Permissão insuficiente'));
    }

    next(); // Role válida, segue para a próxima função
  };
}
