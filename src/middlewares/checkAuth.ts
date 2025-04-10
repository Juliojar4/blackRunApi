// src/middlewares/checkAuth.ts
import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import createError from "http-errors";

const JWT_SECRET = process.env.JWT_SECRET || "blackrun_jwt_super_seguro";

export function checkAuth(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers["authorization"];
  const cookieToken = req.cookies?.token;

  let token: string | undefined;

  if (authHeader?.startsWith("Bearer ")) {
    token = authHeader.split(" ")[1];
  } else if (cookieToken) {
    token = cookieToken;
  }

  if (!token) {
    // Utilizando http-errors para erro de Token não fornecido
    return next(createError(401, "Token não fornecido"));
  }

  jwt.verify(token, JWT_SECRET, (err, decoded) => {
    if (err) {
      // Utilizando http-errors para erro de Token inválido
      return next(createError(403, "Token inválido"));
    }

    (req as any).user = decoded; // Salvando o usuário decodificado no req
    next(); // Token válido, segue para a próxima função
  });
}
