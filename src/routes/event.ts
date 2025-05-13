import express, { Request, Response, NextFunction } from 'express';
import createError from 'http-errors';
import db from '../database/db';
import { QueryError } from 'mysql2';
import dotenv from 'dotenv';

// helpers
import { formatDate } from '../helpers/dateUtils';

dotenv.config();
const router = express.Router();

// Rota para pegar evento específico com variações e addons
router.get('/event/:id', (req: Request, res: Response, next: NextFunction) => {
  const { id } = req.params; // Pega o ID do evento pela URL

  // Query para pegar todos os dados do evento, incluindo variações e addons
  db.query(
    `
      SELECT 
        e.id AS event_id, 
        e.title AS event_title, 
        e.eventstart_datetime, 
        e.eventend_datetime, 
        e.opening_datetime, 
        e.closing_datetime, 
        e.highlight_image, 
        e.location_name,
        e.address, 
        e.address_number, 
        e.address_neighborhood, 
        e.postal_code, 
        e.city, 
        e.state, 
        e.country,
        e.maximum_capacity,  -- Agora acessando maximum_capacity da tabela events
        v.id AS variation_id, 
        v.title AS variation_title, 
        v.price AS variation_price, 
        v.route_description, 
        v.official_photo, 
        a.name AS addon_name, 
        a.price AS addon_price, 
        a.quantity_available AS addon_quantity_available
      FROM events e
      LEFT JOIN variations v ON e.id = v.event_id
      LEFT JOIN addons a ON v.id = a.variation_id
      WHERE e.id = ?`,
    [id],
    (err: QueryError | null, rows: any[]) => {
      if (err) {
        console.error('Erro SQL:', err); // Log do erro SQL
        return next(createError(500, 'Erro interno ao buscar evento'));
      }
  
      // Se o evento não for encontrado
      if (rows.length === 0) {
        return next(createError(404, 'Evento não encontrado'));
      }
  
      // Criar o objeto de evento
      const event: any = {
        id: rows[0].event_id,
        title: rows[0].event_title,
        start_date: formatDate(rows[0].eventstart_datetime),
        end_date: formatDate(rows[0].eventend_datetime),
        opening_datetime: formatDate(rows[0].opening_datetime),
        closing_datetime: formatDate(rows[0].closing_datetime),
        highlight_image: rows[0].highlight_image,
        location: {
          name: rows[0].location_name,
          address: {
            street: rows[0].address,
            number: rows[0].address_number,
            neighborhood: rows[0].address_neighborhood,
            city: rows[0].city,
            postal_code: rows[0].postal_code,
            state: rows[0].state,
            country: rows[0].country,
          },
        },
        maximum_capacity: rows[0].maximum_capacity, // Adicionando maximum_capacity ao evento
        variations: [],
      };
  
      // Agrupar as variações e seus addons
      rows.forEach((row: any) => {
        // Criação ou acesso da variação já existente
        let variation = event.variations.find((v: any) => v.title === row.variation_title);
  
        // Se não encontrar a variação, cria uma nova
        if (!variation) {
          variation = {
            title: row.variation_title,
            price: row.variation_price,
            route_description: row.route_description,
            official_photo: row.official_photo,
            addons: [],
          };
  
          // Adiciona a variação ao evento
          event.variations.push(variation);
        }
  
        // Se existir um addon, adiciona na lista de addons da variação
        if (row.addon_name) {
          variation.addons.push({
            name: row.addon_name,
            price: row.addon_price,
            quantity_available: row.addon_quantity_available,
          });
        }
      });
  
      // Retornar o evento com todas as variações e addons
      res.json({ event });
    }
  );
  
});

// Exporta o router para que possa ser importado em outros arquivos
export default router;
