import express, { Request, Response, NextFunction } from 'express';
import createError from 'http-errors';
import db from '../database/db';
import { body, validationResult } from 'express-validator';
import { checkAuth } from '../middlewares/checkAuth';
import { checkRole } from '../middlewares/checkRole';

const router = express.Router();

const validateAndSanitizeEventData = [
  // Validação do título
  body('title')
    .exists({ checkNull: true, checkFalsy: true })
    .withMessage('Título é obrigatório')
    .isString()
    .withMessage('Título deve ser uma string')
    .trim()
    .isLength({ min: 3 })
    .withMessage('Título deve ter pelo menos 3 caracteres'),

  // Validação da descrição
  body('description')
    .optional()
    .isString()
    .withMessage('Descrição deve ser uma string')
    .trim(),

  // Validação da localização
  body('location_name')
    .optional()
    .isString()
    .withMessage('Nome da localização deve ser uma string')
    .trim(),

  // Validação do organizador
  body('organizer_name')
    .optional()
    .isString()
    .withMessage('Nome do organizador deve ser uma string')
    .trim(),

  // Validação do telefone
  body('organizer_phone')
    .optional()
    .isMobilePhone('pt-BR')
    .withMessage('Telefone do organizador inválido'),

  // Validação do site
  body('organizer_site')
    .optional()
    .isURL()
    .withMessage('URL do site do organizador inválida'),

  // Validação da imagem
  body('preview_image')
    .optional()
    .isURL()
    .withMessage('URL da imagem de destaque inválida'),

  body('highlight_image')
    .optional()
    .isURL()
    .withMessage('URL da imagem de destaque inválida'),

  // Datas
  body('eventstart_datetime').optional().isISO8601().withMessage('Data de início inválida')
    .custom((value, { req }) => {
      if (req.body.eventend_datetime && new Date(value) >= new Date(req.body.eventend_datetime)) {
        throw new Error('Data de início deve ser anterior à data de término');
      }
      return true;
    }),

    body('eventstart_datetime').optional().isISO8601().withMessage('Data de início inválida')
    .custom((value, { req }) => {
      if (req.body.eventend_datetime && new Date(value) >= new Date(req.body.eventend_datetime)) {
        throw new Error('Data de início deve ser anterior à data de término');
      }
      return true;
    }),
  
  body('eventend_datetime').optional().isISO8601().withMessage('Data de término inválida')
    .custom((value, { req }) => {
      if (req.body.eventstart_datetime && new Date(value) <= new Date(req.body.eventstart_datetime)) {
        throw new Error('Data de término deve ser posterior à data de início');
      }
      return true;
    }),
  
  body('opening_datetime').optional().isISO8601().withMessage('Data de abertura inválida')
    .custom((value, { req }) => {
      if (req.body.closing_datetime && new Date(value) >= new Date(req.body.closing_datetime)) {
        throw new Error('Data de abertura deve ser anterior à data de fechamento');
      }
      if (req.body.eventstart_datetime && new Date(value) >= new Date(req.body.eventstart_datetime)) {
        throw new Error('Data de abertura deve ser anterior ao início do evento');
      }
      return true;
    }),
  
  body('closing_datetime').optional().isISO8601().withMessage('Data de fechamento inválida')
    .custom((value, { req }) => {
      if (req.body.opening_datetime && new Date(value) <= new Date(req.body.opening_datetime)) {
        throw new Error('Data de fechamento deve ser posterior à data de abertura');
      }
      if (req.body.eventend_datetime && new Date(value) > new Date(req.body.eventend_datetime)) {
        throw new Error('Data de fechamento não pode ser após o término do evento');
      }
      return true;
    }),

  // Validação de endereço
  body('address')
    .optional()
    .isString()
    .withMessage('Endereço deve ser uma string')
    .trim(),

  body('address_number')
    .optional()
    .isString()
    .withMessage('Número do endereço deve ser uma string')
    .trim(),

  body('address_neighborhood')
    .optional()
    .isString()
    .withMessage('Bairro deve ser uma string')
    .trim(),

    body('postal_code')
    .optional()
    .customSanitizer((value) => {
      // Remove tudo que não for número
      return typeof value === 'string' ? value.replace(/\D/g, '') : value;
    })
    .isLength({ min: 8, max: 8 })
    .withMessage('CEP deve conter exatamente 8 dígitos'),

  body('city')
    .optional()
    .isString()
    .withMessage('Cidade deve ser uma string')
    .trim(),

    body('state')
    .optional()
    .isString()
    .isLength({ min: 2, max: 2 })
    .withMessage('Estado deve ter 2 caracteres')
    .isIn([
      'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO',
      'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI',
      'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO'
    ])
    .withMessage('Estado inválido')
    .trim(),

  body('country')
    .optional()
    .isString()
    .withMessage('País deve ser uma string')
    .trim(),

  body('general_info')
    .optional()
    .isString()
    .withMessage('Informações gerais deve ser uma string')
    .trim(),

  // Validação de fotos oficiais
  body('cloud_photos')
  .optional()
  .isURL()
  .withMessage('URL da imagem de destaque inválida'),

  body('official_photos')
    .optional()
    .isArray()
    .withMessage('Fotos oficiais deve ser um array')
    .custom((value) => {
      if (Array.isArray(value)) {
        for (const url of value) {
          if (!/^https?:\/\/.+\..+/.test(url)) {
            throw new Error('URL da foto oficial inválida');
          }
        }
      }
      return true;
    }),

  // Validação de regras
  body('rules')
    .optional()
    .isString()
    .withMessage('Regras deve ser uma string')
    .trim(),

  // Validação de avisos
  body('general_notice')
    .optional()
    .isString()
    .withMessage('Avisos gerais deve ser uma string')
    .trim(),

  body('important_notice')
    .optional()
    .isString()
    .withMessage('Avisos importantes deve ser uma string')
    .trim(),

  // Validação de campos booleanos
  body('hide_price')
    .optional()
    .isBoolean()
    .withMessage('Ocultar preço deve ser verdadeiro ou falso'),

  // Validação de status e visibilidade
  body('status')
    .optional()
    .isIn(['rascunho', 'publicado', 'cancelado', 'encerrado'])
    .withMessage('Status inválido'),

  body('visibility')
    .optional()
    .isIn(['publico', 'privado'])
    .withMessage('Visibilidade inválida'),

  // Validação de patrocinadores
  body('sponsors')
    .optional()
    .isArray()
    .withMessage('Patrocinadores deve ser um array')
    .custom((value) => {
      if (Array.isArray(value)) {
        for (const sponsor of value) {
          if (!sponsor.title || !sponsor.link || !sponsor.image) {
            throw new Error('Patrocinador deve ter título, link e imagem');
          }
          if (!/^https?:\/\/.+\..+/.test(sponsor.link)) {
            throw new Error('Link do patrocinador inválido');
          }
          if (!/^https?:\/\/.+\..+/.test(sponsor.image)) {
            throw new Error('Imagem do patrocinador inválida');
          }
        }
      }
      return true;
    }),

  // Validação de anúncios e resultados
  body('ads')
  .optional()
  .isArray()
  .withMessage('Anúncios deve ser um array')
  .custom((value) => {
    if (Array.isArray(value)) {
      for (const ad of value) {
        if (!ad.title || !ad.link || !ad.image) {
          throw new Error('Anúncio deve ter título, link e imagem');
        }
        if (!/^https?:\/\/.+\..+/.test(ad.link)) {
          throw new Error('Link do anúncio inválido');
        }
        if (!/^https?:\/\/.+\..+/.test(ad.image)) {
          throw new Error('Imagem do anúncio inválida');
        }
      }
    }
    return true;
  }),


  body('results')
    .optional()
    .isObject()
    .withMessage('Resultados deve ser um objeto'),

  // Validação de variações
  body('variations')
    .exists({ checkNull: true, checkFalsy: true })
    .withMessage('Variações são obrigatórias')
    .isArray({ min: 1 })
    .withMessage('Deve haver pelo menos uma variação')
    .custom((value) => {
      if (Array.isArray(value)) {
        for (const variation of value) {
          if (!variation.title) {
            throw new Error('Título da variação é obrigatório');
          }
          if (typeof variation.price !== 'number') {
            throw new Error('Preço da variação deve ser um número');
          }
        }
      }
      return true;
    }),

  // Validação de tags
  body('tags')
    .optional()
    .isArray()
    .withMessage('Tags deve ser um array'),

  // Validação de capacidade
  body('maximum_capacity')
    .optional()
    .isInt({ min: 1 })
    .withMessage('Capacidade máxima deve ser um número inteiro positivo')
];

router.post(
  '/newevent',
  checkAuth,
  checkRole(['admin', 'events_owner']),
  validateAndSanitizeEventData,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      const errorMessages = errors.array().map((error: any) => ({
        field: error.param,
        message: error.msg,
      }));

      const errorDetail = errorMessages.map((err) => `${err.message}`).join(', ');
      return next(createError(400, {
        message: `Erro de validação: ${errorDetail}`,
        errors: errorMessages,
      }));
    }

    const {
      title,
      description,
      preview_image,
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
      organizer_name,
      organizer_site,
      organizer_phone,
      general_info,
      cloud_photos,
      official_photos,
      rules,
      general_notice,
      important_notice,
      hide_price,
      status,
      visibility,
      sponsors,
      ads,
      results,
      variations,
      tags,
      maximum_capacity,
    } = req.body;

    const userId = (req as any).user.id;

    try {
      const eventQuery = `
        INSERT INTO events (
          title, description, preview_image, highlight_image,
          eventstart_datetime, eventend_datetime, 
          opening_datetime, closing_datetime,
          location_name,
          address, address_number, address_neighborhood,
          postal_code, city, state, country,
          organizer_name, organizer_site, organizer_phone,
          general_info, cloud_photos, official_photos, rules,
          general_notice, important_notice,
          hide_price, status, visibility,
          sponsors, ads, results,
          maximum_capacity,
          owner_event, updated_by,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())
      `;

      const eventValues = [
        title,
        description || null,
        preview_image || null,
        highlight_image || null,
        eventstart_datetime,
        eventend_datetime,
        opening_datetime || null,
        closing_datetime || null,
        location_name || null,
        address || null,
        address_number || null,
        address_neighborhood || null,
        postal_code || null,
        city || null,
        state || null,
        country || null,
        organizer_name || null,
        organizer_site || null,
        organizer_phone || null,
        general_info || null,
        cloud_photos || null,
        official_photos ? JSON.stringify(official_photos) : null,
        rules || null,
        general_notice || null,
        important_notice || null,
        hide_price ? 1 : 0,
        status || 'rascunho',
        visibility || 'publico',
        sponsors ? JSON.stringify(sponsors) : null,
        ads ? JSON.stringify(ads) : null,
        results ? JSON.stringify(results) : null,
        maximum_capacity || null,
        userId,
        userId,
      ];

      const [eventResult] = await db.promise().query(eventQuery, eventValues);
      const eventId = (eventResult as any).insertId;

      // Inserção de variações
      if (variations.length > 0) {
        for (const variation of variations) {
          const { title, price, route_description, official_photo, tickets_available, addons } = variation;
          
          const [variationResult] = await db.promise().query(
            `INSERT INTO variations (event_id, title, price, route_description, official_photo, tickets_available)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [eventId, title, price, route_description || null, official_photo || null, tickets_available || null]
          );

          const variationId = (variationResult as any).insertId;

          // Inserção de addons
          if (addons && addons.length > 0) {
            for (const addon of addons) {
              await db.promise().query(
                `INSERT INTO addons (variation_id, name, price, quantity_available)
                 VALUES (?, ?, ?, ?)`,
                [variationId, addon.name, addon.price, addon.quantity_available || null]
              );
            }
          }
        }
      }

      // Inserção de tags
      if (tags && tags.length > 0) {
        for (const tag of tags) {
          const [tagResult] = await db.promise().query(
            'INSERT IGNORE INTO tags (name) VALUES (?)',
            [tag]
          );

          let tagId;
          if ((tagResult as any).insertId) {
            tagId = (tagResult as any).insertId;
          } else {
            const [existingTag] = await db.promise().query(
              'SELECT id FROM tags WHERE name = ?',
              [tag]
            );
            tagId = (existingTag as any)[0].id;
          }

          await db.promise().query(
            'INSERT INTO events_tags (event_id, tag_id) VALUES (?, ?)',
            [eventId, tagId]
          );
        }
      }

      res.status(201).json({ 
        message: 'Evento cadastrado com sucesso', 
        eventId, 
        userId 
      });
    } catch (error) {
      console.error('Erro interno ao criar evento:', error);
      return next(createError(500, 'Erro interno ao criar evento'));
    }
  }
);

export default router;