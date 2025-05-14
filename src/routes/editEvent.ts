import express, { Request, Response, NextFunction } from 'express';
import { body, validationResult } from 'express-validator';
import createError from 'http-errors';
import db from '../database/db';
import { sanitizeText } from '../helpers/sanitizeText';
import { checkAuth } from '../middlewares/checkAuth';
import { checkRole } from '../middlewares/checkRole';

const router = express.Router();

const roleHierarchy: { [key: string]: number } = {
  admin: 2,
  events_owner: 1,
  user: 0,
};

const validateEventUpdate = [
  body().custom(value => {
    if (Object.keys(value).length === 0) {
      throw new Error('Pelo menos um campo deve ser fornecido para atualização.');
    }
    return true;
  }),

  body('title').optional().isString().withMessage('Título deve ser uma string').customSanitizer(sanitizeText),
  body('description').optional().isString().withMessage('Descrição deve ser uma string'),
  body('highlight_image').optional().isURL().withMessage('Imagem de destaque deve ser uma URL válida'),
  body('status').optional().isIn(['publicado', 'rascunho']).withMessage('Status inválido'),
  body('maximum_capacity').optional().isInt({ min: 1 }).withMessage('Capacidade máxima deve ser um número positivo'),

  // Datas
// Adicione estas validações customizadas após as validações básicas de ISO8601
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
    // Verifica se a abertura é antes do fechamento
    if (req.body.closing_datetime && new Date(value) >= new Date(req.body.closing_datetime)) {
      throw new Error('Data de abertura deve ser anterior à data de fechamento');
    }
    
    // Verifica se a abertura é antes do início do evento
    if (req.body.eventstart_datetime && new Date(value) >= new Date(req.body.eventstart_datetime)) {
      throw new Error('Data de abertura deve ser anterior ao início do evento');
    }
    
    return true;
  }),

body('closing_datetime').optional().isISO8601().withMessage('Data de fechamento inválida')
  .custom((value, { req }) => {
    // Verifica se o fechamento é após a abertura
    if (req.body.opening_datetime && new Date(value) <= new Date(req.body.opening_datetime)) {
      throw new Error('Data de fechamento deve ser posterior à data de abertura');
    }
    
    // Verifica se o fechamento não é após o término do evento
    if (req.body.eventend_datetime && new Date(value) > new Date(req.body.eventend_datetime)) {
      throw new Error('Data de fechamento não pode ser após o término do evento');
    }
    
    return true;
  }),

  // Local
  body('location_name').optional().isString().customSanitizer(sanitizeText),
  body('address').optional().isString(),
  body('address_number').optional().isString(),
  body('address_neighborhood').optional().isString(),
  body('postal_code')
  .optional()
  .customSanitizer((value) => {
    // Remove tudo que não for número
    return typeof value === 'string' ? value.replace(/\D/g, '') : value;
  })
  .isLength({ min: 8, max: 8 })
  .withMessage('CEP deve conter exatamente 8 dígitos'),
  body('city').optional().isString(),
  body('state').optional().isLength({ min: 2, max: 2 }).withMessage('Estado deve ter 2 letras'),
  body('country').optional().isString(),

  // Organizadores
  body('organizer_name').optional().isString(),
  body('organizer_site').optional().isURL().withMessage('Site do organizador inválido'),
  body('organizer_phone').optional().isString(),

  // Informações adicionais
  body('general_info').optional().isString().customSanitizer(sanitizeText),
  body('official_photos').optional().isArray().withMessage('Fotos oficiais devem ser uma lista de URLs'),
  body('rules').optional().isString(),
  body('general_notice').optional().isString(),
  body('important_notice').optional().isString(),
  body('hide_price').optional().isBoolean(),
  body('visibility').optional().isIn(['publico', 'privado']).withMessage('Visibilidade inválida'),

  // Tags
  body('tags').optional().isArray().withMessage('Tags devem ser uma lista de strings'),

  // Patrocinadores
  body('sponsors').optional().isArray().withMessage('Sponsors devem ser uma lista'),
  body('ads').optional().isArray().withMessage('Anúncios devem ser uma lista'),

  // Resultados
  body('results').optional().isObject().withMessage('Resultados devem ser um objeto'),

  // Variações e Add-ons
  body('variations').optional().isArray().withMessage('Variações devem ser uma lista'),
];

router.put(
  '/editevent/:id',
  checkAuth,
  checkRole(['admin', 'events_owner']),
  validateEventUpdate,
  async (req: Request, res: Response, next: NextFunction) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      const errorMessages = errors.array().map((error: any) => ({
        field: error.param,
        message: error.msg,
      }));
      const errorDetail = errorMessages.map((err) => err.message).join(', ');
      return next(
        createError(400, {
          message: `Erro de validação: ${errorDetail}`,
          errors: errorMessages,
        })
      );
    }

    const { id } = req.params;
    const requester = (req as any).user;
    const requesterId = requester.id;
    const requesterRole = requester.role;

    if (roleHierarchy[requesterRole] < 1) {
      return next(createError(403, 'Você não tem permissão para editar eventos.'));
    }

    if (requesterRole === 'events_owner') {
      try {
        const [rows]: any = await db
          .promise()
          .query('SELECT owner_event FROM events WHERE id = ?', [id]);
        if (rows.length === 0) return next(createError(404, 'Evento não encontrado.'));
        if (rows[0].owner_event !== requesterId) {
          return next(createError(403, 'Você só pode editar seus próprios eventos.'));
        }
      } catch (err) {
        return next(createError(500, 'Erro ao verificar permissão do evento.'));
      }
    }

    // Atualização dinâmica de campos de eventos
    const fields = Object.keys(req.body).filter(
      (field) => field !== 'variations' && field !== 'tags'
    );
    const values = Object.entries(req.body)
      .filter(([key]) => key !== 'variations' && key !== 'tags')
      .map(([_, value]) =>
        typeof value === 'object' ? JSON.stringify(value) : value
      );
    const updates = fields.map((field) => `${field} = ?`).join(', ');

    try {
      await db
        .promise()
        .query(
          `UPDATE events SET ${updates}, updated_at = CURRENT_TIMESTAMP, updated_by = ? WHERE id = ?`,
          [...values, requesterId, id]
        );

      // Atualizar/inserir variações e addons
      for (const variationData of req.body.variations) {
        const {
          id: variationId,
          title,
          price,
          route_description,
          tickets_available,
          official_photo,
          addons = [],
        } = variationData;

        let vId = variationId;
        if (vId) {
          // Atualizar variação existente
          await db
            .promise()
            .query(
              `UPDATE variations SET title = ?, price = ?, route_description = ?, tickets_available = ?, official_photo = ?, updated_by = ? WHERE id = ?`,
              [title, price, route_description, tickets_available, official_photo, requesterId, vId]
            );
        } else {
          // Inserir nova variação
          const [insertResult]: any = await db
            .promise()
            .query(
              `INSERT INTO variations (event_id, title, price, route_description, tickets_available, official_photo, updated_by) VALUES (?, ?, ?, ?, ?, ?, ?)`,
              [id, title, price, route_description, tickets_available, official_photo, requesterId]
            );
          vId = insertResult.insertId;
        }

        // Deletar e inserir novos addons
        await db.promise().query('DELETE FROM addons WHERE variation_id = ?', [vId]);

        for (const addon of addons) {
          await db
            .promise()
            .query(
              `INSERT INTO addons (variation_id, name, price, quantity_available) VALUES (?, ?, ?, ?)`,
              [vId, addon.name, addon.price, addon.quantity_available]
            );
        }
      }

      // **Manipulação das Tags**:
      if (req.body.tags) {
        const tags = req.body.tags;

        // 1. Obter as tags atuais associadas ao evento
        const [existingTags]: any = await db
          .promise()
          .query('SELECT tag_id FROM events_tags WHERE event_id = ?', [id]);

        const existingTagIds = existingTags.map((tag: any) => tag.tag_id);

        // 2. Remover tags que não estão mais na requisição
        const tagsToRemove = existingTagIds.filter((tagId: any) => !tags.includes(tagId));
        if (tagsToRemove.length > 0) {
          await db.promise().query('DELETE FROM events_tags WHERE event_id = ? AND tag_id IN (?)', [
            id,
            tagsToRemove,
          ]);
        }

        // 3. Adicionar ou criar as novas tags
        for (const tag of tags) {
          // Verificar se a tag já existe no banco de dados
          const [tagRow]: any = await db
            .promise()
            .query('SELECT id FROM tags WHERE name = ?', [tag]);

          let tagId;
          if (tagRow.length === 0) {
            // Se a tag não existe, insira ela
            const [newTag]: any = await db
              .promise()
              .query('INSERT INTO tags (name) VALUES (?)', [tag]);
            tagId = newTag.insertId;
          } else {
            // Caso contrário, pegue o ID da tag existente
            tagId = tagRow[0].id;
          }

          // 4. Inserir a associação entre o evento e a tag
          if (!existingTagIds.includes(tagId)) {
            await db
              .promise()
              .query('INSERT INTO events_tags (event_id, tag_id) VALUES (?, ?)', [id, tagId]);
          }
        }
      }

      res.status(200).json({ message: 'Evento atualizado com sucesso!' });
    } catch (err) {
      console.error(err);
      return next(createError(500, 'Erro ao atualizar evento.'));
    }
  }
);



export default router;
