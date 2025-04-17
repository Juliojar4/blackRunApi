import express, { Request, Response, NextFunction } from "express";
import createError from 'http-errors';
import db from "../database/db";
import { QueryError } from "mysql2";
import dotenv from 'dotenv';


dotenv.config();
const router = express.Router();

//rota retorna anunciantes
router.get("/event/sponsors/:id", (req: Request, res: Response, next: Function) => {
    const { id } = req.params; // Pega o ID do evento pela URL
  
    // Query para pegar os patrocinadores do evento específico
    db.query(`
        SELECT sponsors 
        FROM events 
        WHERE id = ?`, 
        [id], 
        (err: QueryError | null, rows: any[]) => {
            if (err) return next(createError(500, "Erro interno ao buscar patrocinadores"));
  
            // Se o evento não for encontrado
            if (rows.length === 0) {
                return next(createError(404, "Evento não encontrado"));
            }
  
            const sponsors = rows[0].sponsors;
  
            // Se não houver patrocinadores
            if (!sponsors || sponsors.length === 0) {
                return res.status(200).json({ sponsors: [] });
            }
  
            // Retornar os patrocinadores
            res.json({ sponsors: sponsors });
        });
  });

// Exporta o router para que possa ser importado em outros arquivos
export default router;