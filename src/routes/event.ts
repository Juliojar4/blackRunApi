import express, { Request, Response, NextFunction } from 'express';
import createError from 'http-errors';
import db from '../database/db';
import dotenv from 'dotenv';

// helpers
import { formatDate } from '../helpers/dateUtils';

dotenv.config();
const router = express.Router();

// Rota para pegar evento específico com variações e addons
router.get('/event/:id', async (req: Request, res: Response, next: NextFunction) => {
  const { id } = req.params;

  try {
    // Consulta principal com variações e addons
    const [rows] = await db.promise().query(
      `
      SELECT 
        e.id AS event_id, 
        e.title AS event_title,
        e.status,
        e.description,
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
        e.maximum_capacity,  
        e.organizer_name,
        e.organizer_site,
        e.organizer_phone,
        e.general_info,
        e.official_photos,
        e.rules,
        e.general_notice,
        e.important_notice,
        e.hide_price,
        e.visibility,
        e.sponsors,
        e.ads,
        e.results,
        v.id AS variation_id, 
        v.title AS variation_title, 
        v.price AS variation_price, 
        v.route_description, 
        v.official_photo, 
        v.tickets_available,
        a.id AS addon_id,            
        a.name AS addon_name, 
        a.price AS addon_price, 
        a.quantity_available AS addon_quantity_available
      FROM events e
      LEFT JOIN variations v ON e.id = v.event_id
      LEFT JOIN addons a ON v.id = a.variation_id
      WHERE e.id = ?
      `,
      [id]
    );

    if ((rows as any[]).length === 0) {
      return next(createError(404, 'Evento não encontrado'));
    }

    const firstRow = (rows as any)[0];

    const event: any = {
      id: firstRow.event_id,
      title: firstRow.event_title,
      status: firstRow.status,
      description: firstRow.description,
      eventstart_datetime: formatDate(firstRow.eventstart_datetime),
      eventend_datetime: formatDate(firstRow.eventend_datetime),
      opening_datetime: formatDate(firstRow.opening_datetime),
      closing_datetime: formatDate(firstRow.closing_datetime),
      highlight_image: firstRow.highlight_image,
      location: {
        name: firstRow.location_name,
        address: {
          street: firstRow.address,
          number: firstRow.address_number,
          neighborhood: firstRow.address_neighborhood,
          city: firstRow.city,
          postal_code: firstRow.postal_code,
          state: firstRow.state,
          country: firstRow.country,
        },
      },
      maximum_capacity: firstRow.maximum_capacity,
      organizer_name: firstRow.organizer_name,
      organizer_site: firstRow.organizer_site,
      organizer_phone: firstRow.organizer_phone,
      general_info: firstRow.general_info,
      official_photos: [],
      rules: firstRow.rules,
      general_notice: firstRow.general_notice,
      important_notice: firstRow.important_notice,
      hide_price: firstRow.hide_price === 1 || firstRow.hide_price === true,
      visibility: firstRow.visibility,
      sponsors: [],
      ads: [],
      results: { title: '', pdf: '' },
      variations: [],
      tags: [],
    };

    // Parse official_photos (JSON or comma-separated string)
    if (firstRow.official_photos) {
      try {
        event.official_photos = JSON.parse(firstRow.official_photos);
      } catch {
        event.official_photos = firstRow.official_photos.split(',').map((s: string) => s.trim());
      }
    }

    // Parse sponsors (JSON)
    if (firstRow.sponsors) {
      try {
        event.sponsors = JSON.parse(firstRow.sponsors);
      } catch {
        event.sponsors = [];
      }
    }

    // Parse ads (JSON)
    if (firstRow.ads) {
      try {
        event.ads = JSON.parse(firstRow.ads);
      } catch {
        event.ads = [];
      }
    }

    // Parse results (JSON)
    if (firstRow.results) {
      try {
        event.results = JSON.parse(firstRow.results);
      } catch {
        event.results = { title: '', pdf: '' };
      }
    }

    // Montar variações e addons
    (rows as any).forEach((row: any) => {
      let variation = event.variations.find((v: any) => v.id === row.variation_id);

      if (!variation && row.variation_id) {
        variation = {
          id: row.variation_id,
          title: row.variation_title,
          price: row.variation_price,
          route_description: row.route_description,
          official_photo: row.official_photo,
          tickets_available: row.tickets_available,
          addons: [],
        };
        event.variations.push(variation);
      }

      if (variation && row.addon_id) {
        variation.addons.push({
          id: row.addon_id,
          name: row.addon_name,
          price: row.addon_price,
          quantity_available: row.addon_quantity_available,
        });
      }
    });

    // Busca as tags relacionadas ao evento
    const [tagRows] = await db.promise().query(
      `
      SELECT t.id, t.name 
      FROM tags t
      JOIN events_tags et ON t.id = et.tag_id
      WHERE et.event_id = ?
      `,
      [id]
    );

    event.tags = (tagRows as any[]).map(tag => ({ id: tag.id, name: tag.name }));

    res.json({ event });
  } catch (error) {
    console.error('Erro ao buscar evento:', error);
    next(createError(500, 'Erro interno ao buscar evento'));
  }
});

export default router;
