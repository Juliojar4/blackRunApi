import express, { Request, Response, NextFunction } from "express";
import createError from 'http-errors';
import db from "../database/db";
import { QueryError } from "mysql2";
import dotenv from 'dotenv';

dotenv.config();
const router = express.Router();

//api de busca
router.get("/search", (req: Request, res: Response, next: NextFunction) => {
    const term = (req.query.term as string) || "";
    const tags = (req.query.tags as string) || "";
    const date = (req.query.date as string) || "";

    const filters: string[] = [];
    const values: any[] = [];

    // Filtro por termo (título ou descrição)
    if (term) {
        filters.push("(e.title LIKE ? OR e.description LIKE ?)");
        values.push(`%${term}%`, `%${term}%`);
    }

    // Filtro por tags
    if (tags) {
        const tagList = tags.split(",").map(tag => tag.trim());
        const tagPlaceholders = tagList.map(() => "?").join(",");
        filters.push(`t.name IN (${tagPlaceholders})`);
        values.push(...tagList);
    }

    // Filtro por data
    if (date) {
        filters.push("DATE(e.eventstart_datetime) = ?");
        values.push(date);
    }

    // Base query
    const query = `
        SELECT DISTINCT 
            e.id, 
            e.title, 
            e.description,
            e.highlight_image, 
            e.eventstart_datetime, 
            e.eventend_datetime, 
            e.opening_datetime, 
            e.closing_datetime, 
            e.location_name, 
            e.address, 
            e.address_number, 
            e.address_neighborhood, 
            e.city, 
            e.state, 
            e.country
        FROM events e
        LEFT JOIN events_tags et ON e.id = et.event_id
        LEFT JOIN tags t ON et.tag_id = t.id
        WHERE e.status = 'publicado'
        AND e.visibility = 'publico'
        ${filters.length ? "AND " + filters.join(" AND ") : ""}
        ORDER BY e.eventstart_datetime ASC
    `;

    db.query(query, values, (err: QueryError | null, rows: any[]) => {
        if (err) {
            console.error("Erro ao buscar eventos:", err.message);
            return next(createError(500, "Erro ao buscar eventos"));
        }

        if (rows.length === 0) {
            return next(createError(404, "Nenhum evento encontrado"));
        }

        const formatDate = (dateInput: any) => {
            const date = new Date(dateInput);
            if (isNaN(date.getTime())) return "Data inválida";
            const day = String(date.getDate()).padStart(2, "0");
            const month = String(date.getMonth() + 1).padStart(2, "0");
            const year = date.getFullYear();
            return `${day}/${month}/${year}`;
        };

        const formattedEvents = rows.map((event: any) => ({
            id: event.id,
            title: event.title,
            description: event.description,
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

        res.json({ events: formattedEvents, total: formattedEvents.length });
    });
});

// Exporta o router para que possa ser importado em outros arquivos
export default router;