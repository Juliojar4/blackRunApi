import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import createError from 'http-errors';
import db from '../database/db';

const JWT_SECRET = process.env.JWT_SECRET || 'blackrunteste';

export async function checkAuth(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers['authorization'];
  const cookieToken = req.cookies?.token;

  let token: string | undefined;

  // 🔍 Prioriza token do cabeçalho Authorization
  if (authHeader?.startsWith('Bearer ')) {
    token = authHeader.split(' ')[1];
  } else if (cookieToken) {
    token = cookieToken;
  }

  if (!token) {
    console.warn('🚫 [Auth] Token não fornecido');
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
      console.warn('⚠️ [Auth] Tipo de token inválido');
      return next(createError(403, 'Tipo de token inválido'));
    }

    // 🔍 Busca usuário no banco para garantir dados atualizados
    const [rows]: any[] = await db
      .promise()
      .query('SELECT id, first_name, last_name, role FROM users WHERE id = ?', [decoded.id]);

    if (!rows.length) {
      console.warn(`❌ [Auth] Usuário ID ${decoded.id} não encontrado no banco`);
      return next(createError(404, 'Usuário não encontrado'));
    }

    const user = rows[0];

    // 🔄 Verifica se o role mudou
    if (user.role !== decoded.role) {
      console.log(
        `🔄 [Auth] Role mudou de '${decoded.role}' para '${user.role}'. Gerando novo token...`
      );

      const newToken = jwt.sign(
        {
          id: user.id,
          name: user.first_name,
          role: user.role,
          type: decoded.type,
        },
        JWT_SECRET,
        { expiresIn: '90d' }
      );

      // 🔐 Atualiza cookie se for web_login
      if (decoded.type === 'web_login') {
        res.cookie('token', newToken, {
          httpOnly: true,
          secure: process.env.NODE_ENV === 'production',
          sameSite: 'strict',
          maxAge: 90 * 24 * 60 * 60 * 1000, // 90 dias
        });
      }

      token = newToken;
    }

    // ✅ Injeta o usuário atualizado no request
    req.user = {
      id: user.id,
      name: user.first_name,
      role: user.role,
      type: decoded.type,
    };

    return next();
  } catch (err) {
    if (err instanceof jwt.TokenExpiredError) {
      console.warn('⏳ [Auth] Sessão expirada');
      return next(createError(401, 'Sessão expirada'));
    }

    console.error('❌ [Auth] Token inválido ou erro:', err);
    return next(createError(403, 'Token inválido'));
  }
}

// 🌟 Extensão da interface Request para incluir `user`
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
