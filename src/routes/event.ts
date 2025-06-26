import express, { Request, Response, NextFunction } from 'express';
import createError from 'http-errors';
import db from '../database/db';
import dotenv from 'dotenv';

// helpers
import { formatDate } from '../helpers/dateUtils';

dotenv.config();
const router = express.Router();

router.get('/event/:id', async (req: Request, res: Response, next: NextFunction) => {
  const { id } = req.params;

  try {
    const [rows] = await db.promise().query(
      `
      SELECT 
        e.id AS event_id, 
        e.title AS event_title,
        e.owner_event,
        e.description,
        e.eventstart_datetime, 
        e.eventend_datetime, 
        e.opening_datetime, 
        e.closing_datetime, 
        e.preview_image, 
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
        e.status,
        e.organizer_name,
        e.organizer_site,
        e.organizer_phone,
        e.general_info,
        e.cloud_photos,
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

    const rowsData = rows as any[];

    if (rowsData.length === 0) {
      return next(createError(404, 'Evento não encontrado'));
    }

    const firstRow = rowsData[0];

    // Montar objeto base do evento
    const event: any = {
      id: firstRow.event_id,
      title: firstRow.event_title,
      status: firstRow.status,
      description: firstRow.description,
      eventstart_datetime: firstRow.eventstart_datetime || null,
      eventend_datetime: firstRow.eventend_datetime || null,
      opening_datetime: firstRow.opening_datetime || null,
      closing_datetime: firstRow.closing_datetime || null,
      preview_image: firstRow.preview_image,
      highlight_image: firstRow.highlight_image,
      location_name: firstRow.location_name,
      address: firstRow.address,
      address_number: firstRow.address_number,
      address_neighborhood: firstRow.address_neighborhood,
      postal_code: firstRow.postal_code,
      city: firstRow.city,
      state: firstRow.state,
      country: firstRow.country,
      maximum_capacity: firstRow.maximum_capacity,
      owner_event: firstRow.owner_event,
      organizer_name: firstRow.organizer_name,
      organizer_site: firstRow.organizer_site,
      organizer_phone: firstRow.organizer_phone,
      general_info: firstRow.general_info,
      cloud_photos: firstRow.cloud_photos,
      official_photos: [],
      rules: firstRow.rules,
      general_notice: firstRow.general_notice,
      important_notice: firstRow.important_notice,
      hide_price: Boolean(firstRow.hide_price),
      visibility: firstRow.visibility,
      sponsors: [],
      ads: [],
      results: { title: '', pdf: '' },
      variations: [],
      tags: [],
    };

    // Helper para parse JSON seguro
    function safeParseJSON(data: string | null): any | null {
      if (!data) return null;
      try {
        return JSON.parse(data);
      } catch {
        return null;
      }
    }

    // Parse official_photos (JSON or comma-separated string)
    if (firstRow.official_photos) {
      const parsedPhotos = safeParseJSON(firstRow.official_photos);
      if (parsedPhotos && Array.isArray(parsedPhotos)) {
        event.official_photos = parsedPhotos;
      } else {
        event.official_photos = firstRow.official_photos.split(',').map((s: string) => s.trim());
      }
    }

    // Parse sponsors (JSON)
    const parsedSponsors = safeParseJSON(firstRow.sponsors);
    if (parsedSponsors && Array.isArray(parsedSponsors)) {
      event.sponsors = parsedSponsors;
    }

    // Parse ads (JSON)
    const parsedAds = safeParseJSON(firstRow.ads);
    if (parsedAds && Array.isArray(parsedAds)) {
      event.ads = parsedAds;
    }

    // Parse results (JSON)
    const parsedResults = safeParseJSON(firstRow.results);
    if (parsedResults && typeof parsedResults === 'object') {
      event.results = parsedResults;
    }

    // Montar variações e addons agrupados
    const variationsMap = new Map<number, any>();

    rowsData.forEach(row => {
      if (row.variation_id) {
        if (!variationsMap.has(row.variation_id)) {
          variationsMap.set(row.variation_id, {
            id: row.variation_id,
            title: row.variation_title,
            price: row.variation_price,
            route_description: row.route_description,
            official_photo: row.official_photo,
            tickets_available: row.tickets_available,
            addons: [],
          });
        }

        if (row.addon_id) {
          variationsMap.get(row.variation_id).addons.push({
            id: row.addon_id,
            name: row.addon_name,
            price: row.addon_price,
            quantity_available: row.addon_quantity_available,
          });
        }
      }
    });

    event.variations = Array.from(variationsMap.values());

    // Buscar tags do evento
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
