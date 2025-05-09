// middlewares/checkAuthOptional.ts
import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';

const JWT_SECRET = process.env.JWT_SECRET || 'blackrun_jwt_super_seguro';

export async function checkAuthOptional(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers['authorization'];
  const cookieToken = req.cookies?.token;

  let token: string | undefined;

  if (authHeader?.startsWith('Bearer ')) {
    token = authHeader.split(' ')[1];
  } else if (cookieToken) {
    token = cookieToken;
  }

  if (token) {
    try {
      const decoded = jwt.verify(token, JWT_SECRET) as any;
      (req as any).user = decoded;
    } catch (err) {
      // Token inválido, mas como é opcional, seguimos
    }
  }

  next();
}
