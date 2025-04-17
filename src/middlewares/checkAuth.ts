import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import createError from 'http-errors';

const JWT_SECRET = process.env.JWT_SECRET || 'blackrun_jwt_super_seguro';

export async function checkAuth(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers['authorization'];
  const cookieToken = req.cookies?.token;

  let token: string | undefined;

  // Obtém o token do cabeçalho ou do cookie
  if (authHeader?.startsWith('Bearer ')) {
    token = authHeader.split(' ')[1];
  } else if (cookieToken) {
    token = cookieToken;
  }

  if (!token) {
    return next(createError(401, 'Usuário não logado'));
  }

  try {
    // Decodifica o token para verificar o conteúdo
    const decoded = jwt.verify(token, JWT_SECRET) as any;

    // Verifica se o tipo de token é válido (web_login ou mobile_login)
    if (decoded.type !== 'web_login' && decoded.type !== 'mobile_login') {
      return next(createError(403, 'Tipo de token inválido'));
    }

    // Passa as informações decodificadas para o request
    (req as any).user = decoded;
    next();
  } catch (err) {
    return next(createError(403, 'Sessão expirada ou token inválido'));
  }
}
