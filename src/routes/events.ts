import express, { Request, Response } from 'express';
import db from '../database/db';
import { QueryError } from 'mysql2';
import dotenv from 'dotenv';

// helpers
import { formatDate } from '../helpers/dateUtils';

dotenv.config();
const router = express.Router();

// API para buscar eventos com filtro de tipo
router.get('/events', (req: Request, res: Response) => {
  const { type } = req.query;

  // Query base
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
        country
    FROM events
    WHERE status = 'publicado' AND visibility = 'publico'
  `;

  // Se o parâmetro 'type' for 'future', filtra apenas eventos futuros
  if (type === 'future') {
    query += ` AND eventstart_datetime >= NOW()`;
  }

  // Se o parâmetro 'type' for 'past', filtra apenas eventos passados
  if (type === 'past') {
    query += ` AND eventend_datetime < NOW()`;
  }

  // Executando a query no banco de dados
  db.query(query, (err: QueryError | null, rows: any[]) => {
    if (err) return res.status(500).json({ error: 'Erro ao buscar eventos' });

    if (rows.length === 0) {
      return res.status(404).json({ error: 'Nenhum evento encontrado' });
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
          postal_code: event.postal_code,
          city: event.city,
          state: event.state,
          country: event.country,
        },
      },
    }));

    // Retornando os eventos formatados e o total de eventos
    res.json({ events: formattedEvents, total: formattedEvents.length });
  });
});

// Exporta o router para que possa ser importado em outros arquivos
export default router;
