import express, { Request, Response, NextFunction } from "express";
import createError from 'http-errors';
import db from "../database/db";
import { QueryError } from "mysql2";
import dotenv from 'dotenv';

//helpers
import { formatDate } from '../helpers/dateUtils'; 


dotenv.config();
const router = express.Router();



//retorno eventos futuros
router.get("/events/future", (req: Request, res: Response, next: NextFunction) => {
    const query = `
        SELECT 
            id, 
            title, 
            highlight_image, 
            eventstart_datetime, 
            eventend_datetime, 
            opening_datetime, 
            closing_datetime, 
            location_name, 
            address, 
            address_number, 
            address_neighborhood, 
            city, 
            state, 
            country
        FROM events
        WHERE status = 'publicado' 
            AND visibility = 'publico'
            AND eventstart_datetime > NOW()
    `;
    
    db.query(query, (err: QueryError | null, rows: any[]) => {
        if (err) return next(createError(500, "Erro ao buscar eventos futuros"));

        if (rows.length === 0) {
            return next(createError(404, "Nenhum evento futuro encontrado"));
        }

        // Formatando as datas dos eventos retornados
        const formattedEvents = rows.map((event) => ({
            id: event.id,
            title: event.title,
            highlight_image: event.highlight_image,
            start_date: formatDate(event.eventstart_datetime),
            end_date: formatDate(event.eventend_datetime),
            opening_datetime: formatDate(event.opening_datetime),
            closing_datetime: formatDate(event.closing_datetime),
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
        }));

        const total = formattedEvents.length;
        res.json({ events: formattedEvents, total });
    });
});

// Exporta o router para que possa ser importado em outros arquivos
export default router;