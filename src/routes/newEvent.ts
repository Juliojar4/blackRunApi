import express, { Request, Response, NextFunction } from 'express';
import createError from 'http-errors';
import db from '../database/db';
import dotenv from 'dotenv';

import { body, header, cookie, validationResult } from 'express-validator';
import sanitizeHtml from 'sanitize-html';

//middlewares
import { checkAuth } from '../middlewares/checkAuth';
import { checkRole } from '../middlewares/checkRole';

dotenv.config();
const router = express.Router();

const sanitizeText = (value: string): string => {
  if (typeof value !== 'string') {
    return '';
  }
  // Remove tags HTML diretamente sem transformar em entidades
  const noTags = value.replace(/<[^>]*>?/gm, ''); // remove qualquer tag HTML
  // Remove qualquer caractere não alfanumérico (com acentos e espaço)
  return noTags.replace(/[^a-zA-Z0-9á-úÁ-Ú\s]/g, '');
};

// Middleware de validação e sanitização dos dados do evento
const validateAndSanitizeEventData = [
  // Validação e sanitização do título
  body('title')
    .notEmpty()
    .withMessage('Título é obrigatório.')
    .isString()
    .trim()
    .customSanitizer((value) => sanitizeText(value))
    .withMessage('Título contém caracteres inválidos.'),

  // Validação e sanitização da descrição
  body('description')
    .optional()
    .isString()
    .trim()
    .customSanitizer((value) => sanitizeText(value))
    .withMessage('Descrição contém caracteres inválidos.'),

  // Validação e sanitização do nome da localização
  body('location_name')
    .optional()
    .isString()
    .trim()
    .customSanitizer((value) => sanitizeText(value))
    .withMessage('Nome da localização contém caracteres inválidos.'),

  // Validação e sanitização do nome do organizador
  body('organizer_name')
    .optional()
    .isString()
    .trim()
    .customSanitizer((value) => sanitizeText(value))
    .withMessage('Nome do organizador contém caracteres inválidos.'),

  // Validação de telefone do organizador
  body('organizer_phone')
    .optional()
    .isString()
    .trim()
    .customSanitizer((value) => sanitizeHtml(value, { allowedTags: [], allowedAttributes: {} }))
    .customSanitizer((value) => value.replace(/\D/g, '')) // Remove qualquer caractere não numérico
    .withMessage('Telefone do organizador inválido. Apenas números são permitidos.'),

  // Validação de URL do site do organizador
  body('organizer_site')
    .optional()
    .isURL()
    .trim()
    .withMessage('URL do site do organizador inválida.')
    .customSanitizer((value) => sanitizeHtml(value, { allowedTags: [], allowedAttributes: {} })),

  // Validação de imagem de destaque
  body('highlight_image')
    .optional()
    .isString()
    .trim()
    .customSanitizer((value) => sanitizeHtml(value, { allowedTags: [], allowedAttributes: {} })),

  // Validação de datas no formato "YYYY-MM-DD HH:mm:ss"
  body('eventstart_datetime')
    .notEmpty()
    .withMessage('Data de início do evento é obrigatória.')
    .isString()
    .trim()
    .matches(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/)
    .withMessage('Data de início do evento deve estar no formato "YYYY-MM-DD HH:mm:ss".')
    .customSanitizer((value) => sanitizeHtml(value, { allowedTags: [], allowedAttributes: {} })),

  body('eventend_datetime')
    .notEmpty()
    .withMessage('Data de término do evento é obrigatória.')
    .isString()
    .trim()
    .matches(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/)
    .withMessage('Data de término do evento deve estar no formato "YYYY-MM-DD HH:mm:ss".')
    .customSanitizer((value) => sanitizeHtml(value, { allowedTags: [], allowedAttributes: {} })),

  body('opening_datetime')
    .optional()
    .isString()
    .trim()
    .matches(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/)
    .withMessage('Data de abertura deve estar no formato "YYYY-MM-DD HH:mm:ss".')
    .customSanitizer((value) => sanitizeHtml(value, { allowedTags: [], allowedAttributes: {} })),

  body('closing_datetime')
    .optional()
    .isString()
    .trim()
    .matches(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/)
    .withMessage('Data de fechamento deve estar no formato "YYYY-MM-DD HH:mm:ss".')
    .customSanitizer((value) => sanitizeHtml(value, { allowedTags: [], allowedAttributes: {} })),

  // Validação de outros campos de texto
  body('address')
    .optional()
    .isString()
    .trim()
    .customSanitizer((value) => sanitizeText(value))
    .withMessage('Endereço contém caracteres inválidos.'),

  body('address_number')
    .optional()
    .isString()
    .trim()
    .customSanitizer((value) => sanitizeText(value))
    .withMessage('Número de endereço contém caracteres inválidos.'),

  body('address_neighborhood')
    .optional()
    .isString()
    .trim()
    .customSanitizer((value) => sanitizeText(value))
    .withMessage('Bairro contém caracteres inválidos.'),

  body('city')
    .optional()
    .isString()
    .trim()
    .customSanitizer((value) => sanitizeText(value))
    .withMessage('Cidade contém caracteres inválidos.'),

  body('state')
    .optional()
    .isString()
    .trim()
    .customSanitizer((value) => sanitizeText(value))
    .withMessage('Estado contém caracteres inválidos.'),

  body('country')
    .optional()
    .isString()
    .trim()
    .customSanitizer((value) => sanitizeText(value))
    .withMessage('País contém caracteres inválidos.'),

  body('general_info')
    .optional()
    .isString()
    .trim()
    .customSanitizer((value) => sanitizeText(value))
    .withMessage('Informações gerais contém caracteres inválidos.'),

  // Validação e sanitização de 'official_photos' - deve ser um array de URLs válidas
  body('official_photos')
  .optional()
  .isArray()
  .withMessage('Fotos oficiais deve ser um array.')
  .custom((value) => {
    if (Array.isArray(value)) {
      value.forEach((url) => {
        // Valida se cada item é uma URL válida
        if (!/^https?:\/\/[a-zA-Z0-9-]+\.[a-zA-Z]{2,}(\/[^\s]*)?$/.test(url)) {
          throw new Error(`URL inválida encontrada em fotos oficiais: ${url}`);
        }
      });
    }
    return value; // Retorna o valor após a validação
  })
  .withMessage('Fotos oficiais contém caracteres inválidos.'),

  // Validação e sanitização de 'rules' - deve ser uma string
  body('rules')
    .optional()
    .isString()
    .trim()
    .customSanitizer((value) => sanitizeText(value)) // Chama a função de sanitização
    .withMessage('Regras contém caracteres inválidos.'),

  body('general_notice')
    .optional()
    .isString()
    .trim()
    .customSanitizer((value) => sanitizeText(value))
    .withMessage('Avisos gerais contém caracteres inválidos.'),

  body('important_notice')
    .optional()
    .isString()
    .trim()
    .customSanitizer((value) => sanitizeText(value))
    .withMessage('Avisos importantes contém caracteres inválidos.'),

  body('hide_price')
    .optional()
    .isBoolean()
    .withMessage('Valor de "hide_price" deve ser booleano.')
    .toBoolean(),

  body('status')
    .optional()
    .isString()
    .trim()
    .customSanitizer((value) => sanitizeText(value))
    .withMessage('Status contém caracteres inválidos.'),

  body('visibility')
    .optional()
    .isString()
    .trim()
    .customSanitizer((value) => sanitizeText(value))
    .withMessage('Visibilidade contém caracteres inválidos.'),

  body('sponsors')
    .optional()
    .isArray()
    .withMessage('Os patrocinadores devem ser uma lista.')
    .custom((value) => {
      if (Array.isArray(value)) {
        value.forEach((sponsor) => {
          // Verifica se cada patrocinador tem as propriedades esperadas
          if (
            !sponsor.title ||
            !sponsor.link ||
            !sponsor.image ||
            typeof sponsor.title !== 'string' ||
            typeof sponsor.link !== 'string' ||
            typeof sponsor.image !== 'string'
          ) {
            throw new Error('Cada patrocinador deve ter título, link e imagem como strings.');
          }

          // Verifica se o link e a imagem são URLs válidas
          if (!/^https?:\/\/[^\s]+$/.test(sponsor.link)) {
            throw new Error(`O link do patrocinador "${sponsor.title}" é inválido.`);
          }

          if (!/^https?:\/\/[^\s]+$/.test(sponsor.image)) {
            throw new Error(`A URL da imagem do patrocinador "${sponsor.title}" é inválida.`);
          }
        });
      }
      return value;
    })
    .withMessage(
      'Os patrocinadores devem ser uma lista de objetos com as propriedades "title", "link" e "image".'
    )
    .customSanitizer((value) =>
      value.map((sponsor: any) => ({
        title: sanitizeText(sponsor.title), // Sanitiza o título
        link: sponsor.link, // Link não é modificado, apenas validado
        image: sponsor.image, // Imagem não é modificada, apenas validada
      }))
    ),

  body('ads')
    .optional()
    .isObject()
    .withMessage('Os anúncios devem ser um objeto.')
    .customSanitizer((value) =>
      sanitizeHtml(JSON.stringify(value), {
        allowedTags: [],
        allowedAttributes: {},
      })
    ),

  body('results')
    .optional()
    .isObject()
    .withMessage('Os resultados devem ser um objeto.')
    .customSanitizer((value) =>
      sanitizeHtml(JSON.stringify(value), {
        allowedTags: [],
        allowedAttributes: {},
      })
    ),

    body('variations')
    .optional()
    .isArray()
    .withMessage('As variações devem ser uma lista.')
    .customSanitizer((value) =>
      value.map((variation: any) => ({
        ...variation,
        title: sanitizeText(variation.title), // Sanitiza o título
        price: variation.price, // Mantém o preço inalterado
        route_description: sanitizeText(variation.route_description), // Sanitiza a descrição da rota
        official_photo: variation.official_photo, // Deixa a URL da foto inalterada
      }))
    ),
  

  body('tags')
    .optional()
    .isArray()
    .withMessage('As tags devem ser uma lista de strings.')
    .customSanitizer((value) => value.map((tag: string) => sanitizeText(tag))),

  body('maximum_capacity')
    .optional()
    .isInt()
    .withMessage('Capacidade máxima deve ser um número inteiro.')
    .toInt(),
];

// Validação e sanitização dos headers e cookies
const validateAndSanitizeHeadersAndCookies = [
  // Validação de cabeçalho (ex: token de autenticação)
  header('authorization')
    .optional()
    .isString()
    .withMessage('Token de autorização deve ser uma string.')
    .trim() // Remove espaços extras
    .customSanitizer((value) => sanitizeText(value)) // Aplica a sanitização
    .withMessage('Token de autorização contém caracteres inválidos.'),

  // Validação de cookies (ex: sessão do usuário)
  cookie('session_id')
    .optional()
    .isString()
    .withMessage('session_id deve ser uma string.')
    .trim() // Remove espaços extras
    .customSanitizer((value) => sanitizeText(value)) // Aplica a sanitização
    .withMessage('session_id contém caracteres inválidos.'),
];

// Rota para criar um novo evento
router.post(
  '/newevent',
  checkAuth,
  checkRole(['admin', 'events_owner']),
  validateAndSanitizeEventData,
  validateAndSanitizeHeadersAndCookies,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const errors = validationResult(req);

    // Verifica se há erros de validação
    if (!errors.isEmpty()) {
      console.log('Erros de validação:', errors.array());
      return next(
        createError(400, {
          message: 'Erro de validação',
          errors: errors.array(),
        })
      );
    }

    const {
      title,
      description,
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
      country,
      organizer_name,
      organizer_site,
      organizer_phone,
      general_info,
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

    // Verifica campos obrigatórios
    if (
      !title ||
      !eventstart_datetime ||
      !eventend_datetime ||
      !variations ||
      variations.length === 0
    ) {
      return next(
        createError(
          400,
          'Preencha os campos obrigatórios: título, datas e ao menos uma variação do evento.'
        )
      );
    }

    const userId = (req as any).user.id;

    const eventQuery = `
      INSERT INTO events (
        title, description, highlight_image,
        eventstart_datetime, eventend_datetime, 
        opening_datetime, closing_datetime,
        location_name,
        address, address_number, address_neighborhood,
        city, state, country,
        organizer_name, organizer_site, organizer_phone,
        general_info, official_photos, rules,
        general_notice, important_notice,
        hide_price, status, visibility,
        sponsors, ads, results,
        maximum_capacity,
        owner_event, updated_by,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())
    `;

    const eventValues = [
      title,
      description || '',
      highlight_image || null,
      eventstart_datetime,
      eventend_datetime,
      opening_datetime || null,
      closing_datetime || null,
      location_name || '',
      address || '',
      address_number || '',
      address_neighborhood || '',
      city || '',
      state || '',
      country || '',
      organizer_name || '',
      organizer_site || '',
      organizer_phone || '',
      general_info || '',
      JSON.stringify(official_photos || []),
      rules || '',
      general_notice || '',
      important_notice || '',
      hide_price ? 1 : 0,
      status || 'rascunho',
      visibility || 'publico',
      JSON.stringify(sponsors || {}),
      JSON.stringify(ads || {}),
      JSON.stringify(results || {}),
      maximum_capacity || null,
      userId,
      userId,
    ];

    try {
      // Usando Promises no db.query
      const eventResult = await db.promise().query(eventQuery, eventValues);

      // A resposta é um array, então acessamos o primeiro elemento e pegamos o `insertId`
      const eventId = (eventResult[0] as any).insertId;

      console.log('Evento inserido com ID:', eventId);

      // Inserção de variações
      if (variations.length > 0) {
        const variationQueries = variations.map((variation: any) => {
          const { title, price, route_description, official_photo, tickets_available, addons } = variation;
          
          // Inserir variação
          const modQuery = `
            INSERT INTO variations (event_id, title, price, route_description, official_photo, tickets_available)
            VALUES (?, ?, ?, ?, ?, ?)
          `;
          
          const modValues = [
            eventId,
            title,
            price,
            route_description || '',
            official_photo || '',
            tickets_available || null,
          ];

          return db.promise().query(modQuery, modValues).then(async (result: any) => {
            const variationId = result[0].insertId;

            // Inserção dos addons relacionados à variação
            if (addons && addons.length > 0) {
              const addonQueries = addons.map((addon: any) => {
                const addonQuery = `
                INSERT INTO addons (variation_id, name, price, quantity_available)
                VALUES (?, ?, ?, ?)
              `;
              const addonValues = [
                variationId,
                addon.name,
                addon.price,
                addon.quantity_available || null
              ];
                return db.promise().query(addonQuery, addonValues);
              });

              await Promise.all(addonQueries);
            }
          });
        });

        await Promise.all(variationQueries);
      }

      // Inserção de tags
      if (tags && tags.length > 0) {
        const tagQueries = tags.map((tag: string) => {
          return db
            .promise()
            .query('INSERT IGNORE INTO tags (name) VALUES (?)', [tag])
            .then((tagResult: any) => {
              const tagId = tagResult[0].insertId;
              if (tagId) {
                return db
                  .promise()
                  .query('INSERT INTO events_tags (event_id, tag_id) VALUES (?, ?)', [
                    eventId,
                    tagId,
                  ]);
              } else {
                return db
                  .promise()
                  .query('SELECT id FROM tags WHERE name = ?', [tag])
                  .then((rows: any[]) => {
                    if (rows.length > 0) {
                      const existingTagId = rows[0].id;
                      return db
                        .promise()
                        .query('INSERT INTO events_tags (event_id, tag_id) VALUES (?, ?)', [
                          eventId,
                          existingTagId,
                        ]);
                    }
                  });
              }
            });
        });

        await Promise.all(tagQueries);
      }

      res.status(201).json({ message: 'Evento cadastrado com sucesso', eventId, userId });
    } catch (error: any) {
      console.error('Erro inesperado:', error.message);
      return next(createError(500, 'Erro inesperado ao cadastrar evento'));
    }
  }
);


// Exporta o router para que possa ser importado em outros arquivos
export default router;
