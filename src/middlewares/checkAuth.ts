import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import createError from 'http-errors';

const JWT_SECRET = process.env.JWT_SECRET || 'blackrunteste';

export async function checkAuth(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers['authorization'];
  const cookieToken = req.cookies?.token;

  let token: string | undefined;

  // Prioriza token do cabeçalho Authorization
  if (authHeader?.startsWith('Bearer ')) {
    token = authHeader.split(' ')[1];
  } else if (cookieToken) {
    token = cookieToken;
  }

  if (!token) {
    return next(createError(401, 'Usuário não autenticado'));
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET) as {
      id: string;
      name: string;
      role: string;
      type: string;
      iat: number;
      exp: number;
    };

    if (!['web_login', 'mobile_login'].includes(decoded.type)) {
      return next(createError(403, 'Tipo de token inválido'));
    }

    // Injeta o usuário no request
    req.user = {
      id: decoded.id,
      name: decoded.name,
      role: decoded.role,
      type: decoded.type,
    };

    return next();
  } catch (err) {
    if (err instanceof jwt.TokenExpiredError) {
      return next(createError(401, 'Sessão expirada'));
    }
    return next(createError(403, 'Token inválido'));
  }
}

// Extensão da interface Request para incluir `user`
declare global {
  namespace Express {
    interface Request {
      user?: {
        id: string;
        name: string;
        role: string;
        type: string;
      };
    }
  }
}
