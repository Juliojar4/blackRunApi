import express, { Request, Response, NextFunction } from "express";
import createError from 'http-errors';
import bcrypt from "bcrypt";
import db from "../database/db";
import { QueryError } from "mysql2";
import dotenv from 'dotenv';


import { body, validationResult } from 'express-validator';
import sanitizeHtml from 'sanitize-html';

//middlewares
import { checkAuth } from '../middlewares/checkAuth'; 
import { checkRole } from '../middlewares/checkRole'; 

dotenv.config();

const router = express.Router();




const sanitizeAndValidateUserRole = (id: string, role: string, requesterRole: string, allowedRoles: string[]): { userId: number, sanitizedRole: string, error?: string } => {
    // Sanitização do ID do usuário
    const userId = parseInt(id, 10);
    if (isNaN(userId) || userId <= 0) {
        return { userId: -1, sanitizedRole: "", error: "ID de usuário inválido." };
    }
  
    // Sanitização e validação do role
    const sanitizedRole = role.trim().toLowerCase();
    if (!allowedRoles.includes(sanitizedRole)) {
        return { userId: -1, sanitizedRole: "", error: "Role inválido." };
    }
  
    // Impedir que "user" e "events_owner" alterem cargos
    if (requesterRole === "user" || requesterRole === "events_owner") {
        return { userId: -1, sanitizedRole: "", error: "Você não tem permissão para alterar cargos." };
    }
  
    return { userId, sanitizedRole };
  };
  
  router.put("/user/role/:id", checkAuth, checkRole(["admin", "events_owner"]), async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const { id } = req.params;
    const { role } = req.body;
    const requesterRole = (req as any).user.role;
    const requesterId = (req as any).user.id;
  
    const allowedRoles = ["admin", "events_owner", "user"];
  
    // Sanitizar e validar os dados de entrada
    const { userId, sanitizedRole, error } = sanitizeAndValidateUserRole(id, role, requesterRole, allowedRoles);
  
    if (error) {
        return next(createError(400, error));
    }
  
    // Buscar o cargo atual do usuário alvo de forma segura
    db.query("SELECT role FROM users WHERE id = ?", [userId], (err: QueryError | null, result: any) => {
        if (err) return next(createError(500, "Erro ao consultar usuário"));
        if (result.length === 0) return next(createError(404, "Usuário não encontrado"));
  
        const targetRole = result[0].role;
  
        // Atualizar o cargo do usuário de forma segura
        const updateQuery = `
            UPDATE users SET 
            role = ?, 
            updated_by = ?
            WHERE id = ?
        `;
  
        db.query(updateQuery, [sanitizedRole, requesterId, userId], (err: QueryError | null, result: any) => {
            if (err) return next(createError(500, "Erro ao atualizar role do usuário"));
            if (result.affectedRows === 0) return next(createError(404, "Usuário não encontrado"));
  
            console.log(`Role do usuário ${userId} atualizado para '${sanitizedRole}' por ${requesterRole} (${requesterId})`);
            res.status(200).json({ message: "Role do usuário atualizado com sucesso", userId });
        });
    });
  });

// Exporta o router para que possa ser importado em outros arquivos
export default router;
