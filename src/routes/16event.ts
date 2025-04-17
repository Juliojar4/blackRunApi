import express, { Request, Response, NextFunction } from "express";
import createError from 'http-errors';
import db from "../database/db";
import { QueryError } from "mysql2";
import dotenv from 'dotenv';

//helpers
import { formatDate } from '../helpers/dateUtils'; 

dotenv.config();
const router = express.Router();

//retornar todos os dados de um evento
router.get("/event/:id", (req: Request, res: Response, next: Function) => {
    const { id } = req.params; // Pega o ID do evento pela URL

    // Query para pegar os dados do evento específico
    db.query(`
        SELECT 
            id, 
            title, 
            eventstart_datetime, 
            eventend_datetime, 
            opening_datetime, 
            closing_datetime, 
            highlight_image, 
            location_name, 
            address, 
            address_number, 
            address_neighborhood, 
            city, 
            state, 
            country
        FROM events
        WHERE id = ?`, 
        [id], 
        (err: QueryError | null, rows: any[]) => {
            if (err) return next(createError(500, "Erro interno ao buscar evento"));

            // Se o evento não for encontrado
            if (rows.length === 0) {
                return next(createError(404, "Evento não encontrado"));
            }

            const event = rows[0];

            // Formatando os dados do evento com as datas e endereço detalhado
            const formattedEvent = {
                id: event.id,
                title: event.title,
                start_date: formatDate(event.eventstart_datetime),
                end_date: formatDate(event.eventend_datetime),
                opening_datetime: formatDate(event.opening_datetime),
                closing_datetime: formatDate(event.closing_datetime),
                highlight_image: event.highlight_image,
                location: {
                    name: event.location_name,
                    address: {
                        street: event.address,
                        number: event.address_number,
                        neighborhood: event.address_neighborhood,
                        city: event.city,
                        state: event.state,
                        country: event.country
                    }
                }
            };

            // Retornar o evento formatado
            res.json({ event: formattedEvent });
        });
});

// Exporta o router para que possa ser importado em outros arquivos
export default router;