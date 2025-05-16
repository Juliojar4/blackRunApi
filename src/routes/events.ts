import express, { Request, Response } from 'express';
import db from '../database/db';
import { QueryError } from 'mysql2';
import dotenv from 'dotenv';
import { formatDate } from '../helpers/dateUtils';

import { checkAuth } from '../middlewares/checkAuth';
import { checkRole } from '../middlewares/checkRole';

dotenv.config();
const router = express.Router();

interface JwtUser {
  id: string;
  role: 'admin' | 'events_owner' | 'user';
}

router.get(
  '/events',
  checkAuth,                // obrigatório estar logado
  checkRole(['admin', 'events_owner']), // apenas admin ou events_owner
  (req: Request, res: Response) => {
    const { type } = req.query;
    const user = (req as any).user as JwtUser;

    let query = `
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
          postal_code,  
          city, 
          state, 
          country,
          owner_event,
          status,
          visibility
      FROM events
      WHERE 1=1
    `;

    // Modificação: Removido o filtro por status e visibility
    // Agora mostra todos os eventos (publicados e rascunhos)

    const params: any[] = [];

    // Filtro por tipo (future/past)
    if (type === 'future') {
      query += ` AND eventstart_datetime >= NOW()`;
    } else if (type === 'past') {
      query += ` AND eventend_datetime < NOW()`;
    }

    // Se for events_owner, filtra eventos só dele
    if (user.role === 'events_owner') {
      query += ` AND owner_event = ?`;
      params.push(user.id);
    }

    db.query(query, params, (err: QueryError | null, rows: any[]) => {
      if (err) {
        console.error('Erro ao buscar eventos:', err);
        return res.status(500).json({ error: 'Erro ao buscar eventos', details: err.message });
      }

      if (rows.length === 0) {
        return res.status(404).json({ error: 'Nenhum evento encontrado' });
      }

      const formattedEvents = rows.map((event) => ({
        id: event.id,
        title: event.title,
        highlight_image: event.highlight_image,
        eventstart_datetime: formatDate(event.eventstart_datetime),
        eventend_datetime: formatDate(event.eventend_datetime),
        opening_datetime: formatDate(event.opening_datetime),
        closing_datetime: formatDate(event.closing_datetime),
        location_name: event.location_name,
        address: event.address,
        address_number: event.address_number,
        address_neighborhood: event.address_neighborhood,
        postal_code: event.postal_code,
        city: event.city,
        state: event.state,
        country: event.country,
        status: event.status,  // Adicionado status na resposta
        visibility: event.visibility  // Adicionado visibility na resposta
      }));

      res.json({ events: formattedEvents, total: formattedEvents.length });
    });
  }
);

export default router;