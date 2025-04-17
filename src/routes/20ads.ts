import express, { Request, Response, NextFunction } from "express";
import createError from 'http-errors';
import db from "../database/db";
import { QueryError } from "mysql2";
import dotenv from 'dotenv';


dotenv.config();
const router = express.Router();

//rota retorna os anuncios
router.get("/event/ads/:id", (req: Request, res: Response, next: Function) => {
    const { id } = req.params; // Pega o ID do evento pela URL
  
    // Query para pegar os anúncios do evento específico
    db.query(`
        SELECT ads 
        FROM events 
        WHERE id = ?`, 
        [id], 
        (err: QueryError | null, rows: any[]) => {
            if (err) return next(createError(500, "Erro interno ao buscar anúncios"));
  
            // Se o evento não for encontrado
            if (rows.length === 0) {
                return next(createError(404, "Evento não encontrado"));
            }
  
            const ads = rows[0].ads;
  
            // Se não houver anúncios
            if (!ads || Object.keys(ads).length === 0) {
                return res.status(200).json({ ads: {} });
            }
  
            // Retornar os anúncios
            res.json({ ads: ads });
        });
  });

// Exporta o router para que possa ser importado em outros arquivos
export default router;