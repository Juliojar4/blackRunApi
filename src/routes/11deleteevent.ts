import express, { Request, Response, NextFunction } from "express";
import createError from 'http-errors';
import db from "../database/db";
import dotenv from 'dotenv';


import { body, header, cookie, validationResult } from 'express-validator';
import sanitizeHtml from 'sanitize-html';

//middlewares
import { checkAuth } from '../middlewares/checkAuth'; 
import { checkRole } from '../middlewares/checkRole'; 

dotenv.config();
const router = express.Router();

//deletar evento
router.delete("/deleteevent/:id", checkAuth, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const eventId = req.params.id;
    const requester = (req as any).user;
    const requesterRole = requester.role;
    const requesterId = requester.id;

    if (!eventId || isNaN(Number(eventId))) {
        return next(createError(400, "ID do evento inválido."));
    }

    const roleHierarchy: { [key: string]: number } = {
        "admin": 2,
        "events_owner": 1,
        "user": 0
    };

    if (roleHierarchy[requesterRole] < 1) {
        return next(createError(403, "Você não tem permissão para deletar eventos."));
    }

    try {
        const ownerId = await new Promise<string | null>((resolve, reject) => {
            db.query("SELECT owner_event FROM events WHERE id = ?", [eventId], (err, results: any[]) => {
                if (err) return reject(err);
                if (results.length === 0) return resolve(null);
                resolve(results[0].owner_event);
            });
        });

        if (!ownerId) {
            return next(createError(404, "Evento não encontrado."));
        }

        if (requesterRole === "events_owner" && ownerId !== requesterId) {
            return next(createError(403, "Você só pode deletar eventos que você criou."));
        }

        // Deletar relacionamentos com tags
        await new Promise<void>((resolve, reject) => {
            db.query("DELETE FROM events_tags WHERE event_id = ?", [eventId], (err) => {
                if (err) return reject(err);
                resolve();
            });
        });

        // Deletar variações
        await new Promise<void>((resolve, reject) => {
            db.query("DELETE FROM variations WHERE event_id = ?", [eventId], (err) => {
                if (err) return reject(err);
                resolve();
            });
        });

        // Deletar evento principal
        await new Promise<void>((resolve, reject) => {
            db.query("DELETE FROM events WHERE id = ?", [eventId], (err) => {
                if (err) return reject(err);
                resolve();
            });
        });

        // Limpar tags órfãs
        await new Promise<void>((resolve, reject) => {
            db.query(`
                DELETE FROM tags
                WHERE id NOT IN (SELECT DISTINCT tag_id FROM events_tags)
            `, (err) => {
                if (err) return reject(err);
                resolve();
            });
        });

        res.status(200).json({
            message: "Evento e dados relacionados deletados com sucesso.",
            eventId,
            deletedBy: requesterId
        });

    } catch (error: any) {
        console.error("Erro ao deletar evento:", error.message);
        return next(createError(500, "Erro inesperado ao deletar evento."));
    }
});


// Exporta o router para que possa ser importado em outros arquivos
export default router;