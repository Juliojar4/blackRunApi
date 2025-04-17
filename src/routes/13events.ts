import express, { Request, Response, NextFunction } from "express";
import db from "../database/db";
import { QueryError } from "mysql2";
import dotenv from 'dotenv';


//helpers
import { formatDate } from '../helpers/dateUtils'; 

dotenv.config();
const router = express.Router();


//api de todos os eventos so retorna essencial
router.get("/events", (req: Request, res: Response) => {
    // Query otimizada, selecionando apenas os campos necessários, incluindo os campos datetime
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
        WHERE status = 'publicado' AND visibility = 'publico'
    `;
    
    db.query(query, (err: QueryError | null, rows: any[]) => {
        if (err) return res.status(500).json({ error: "Erro ao buscar eventos" });

        if (rows.length === 0) {
            return res.status(404).json({ error: "Nenhum evento encontrado" });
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