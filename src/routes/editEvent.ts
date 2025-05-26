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

// Middleware de validação
const validateEventUpdate = [
  body().custom(value => {
    if (Object.keys(value).length === 0) {
      throw new Error('Pelo menos um campo deve ser fornecido para atualização.');
    }
    return true;
  }),

  body('title').optional().isString().withMessage('Título deve ser uma string').customSanitizer(sanitizeText),
  body('description').optional().isString(),
  body('preview_image').optional().isURL().withMessage('Imagem de destaque deve ser uma URL válida'),
  body('highlight_image').optional().isURL().withMessage('Imagem de destaque deve ser uma URL válida'),
  body('status').optional().isIn(['publicado', 'rascunho']).withMessage('Status inválido'),
  body('maximum_capacity').optional().isInt({ min: 1 }).withMessage('Capacidade máxima deve ser um número positivo'),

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

  body('location_name').optional().isString().customSanitizer(sanitizeText),
  body('address').optional().isString(),
  body('address_number').optional().isString(),
  body('address_neighborhood').optional().isString(),
  body('postal_code').optional().customSanitizer((value) =>
    typeof value === 'string' ? value.replace(/\D/g, '') : value
  ).isLength({ min: 8, max: 8 }).withMessage('CEP deve conter exatamente 8 dígitos'),
  body('city').optional().isString(),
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
  
  body('country').optional().isString(),

  body('organizer_name').optional().isString(),
  body('organizer_site').optional().isURL().withMessage('Site do organizador inválido'),
  body('organizer_phone').optional().isString(),

  body('general_info').optional().isString().customSanitizer(sanitizeText),
  body('cloud_photos').optional().isURL().withMessage('Imagem de destaque deve ser uma URL válida'),
  body('official_photos').optional().isArray().withMessage('Fotos oficiais devem ser uma lista de URLs'),
  body('rules').optional().isString(),
  body('general_notice').optional().isString(),
  body('important_notice').optional().isString(),
  body('hide_price').optional().isBoolean(),
  body('visibility').optional().isIn(['publico', 'privado']).withMessage('Visibilidade inválida'),

  body('tags').optional().isArray().withMessage('Tags devem ser uma lista'),
  body('sponsors').optional().isArray().withMessage('Sponsors devem ser uma lista'),
  body('ads').optional().isArray().withMessage('Anúncios devem ser uma lista'),
  body('results').optional().isObject().withMessage('Resultados devem ser um objeto'),
  body('variations').optional().isArray().withMessage('Variações devem ser uma lista'),
];

// PUT: Atualizar evento com verificações de permissão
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
      return next(createError(400, {
        message: `Erro de validação: ${errorMessages.map(e => e.message).join(', ')}`,
        errors: errorMessages,
      }));
    }

    const { id: eventId } = req.params;
    const requester = (req as any).user;
    const requesterId = requester.id;
    const requesterRole = requester.role;

    if (roleHierarchy[requesterRole] < 1) {
      return next(createError(403, 'Você não tem permissão para editar eventos.'));
    }

    // Iniciar transação
    const connection = await db.promise().getConnection();
    await connection.beginTransaction();

    try {
      // Verificar existência e permissão no evento
      const [eventRows]: any = await connection.query(
        'SELECT owner_event FROM events WHERE id = ?',
        [eventId]
      );

      if (eventRows.length === 0) {
        await connection.rollback();
        return next(createError(404, 'Evento não encontrado.'));
      }

      if (requesterRole === 'events_owner' && eventRows[0].owner_event !== requesterId) {
        await connection.rollback();
        return next(createError(403, 'Você só pode editar seus próprios eventos.'));
      }

      // Atualização dos campos básicos (exceto variations e tags)
      const jsonFields = ['sponsors', 'ads', 'results', 'official_photos', 'location'];
      const fieldsToUpdate = Object.keys(req.body).filter(f => f !== 'variations' && f !== 'tags' && f !== 'addons');

      if (fieldsToUpdate.length > 0) {
        const updates = fieldsToUpdate.map(field => `${field} = ?`).join(', ');
        const values = fieldsToUpdate.map(field =>
          jsonFields.includes(field) ? JSON.stringify(req.body[field]) : req.body[field]
        );

        await connection.query(
          `UPDATE events SET ${updates}, updated_at = CURRENT_TIMESTAMP, updated_by = ? WHERE id = ?`,
          [...values, requesterId, eventId]
        );
      }

      // === VARIATIONS & ADDONS ===
      if ('variations' in req.body) { // Só processa se o campo variations foi enviado
        if (Array.isArray(req.body.variations)) {
          // Buscar variações atuais e seus IDs
          const [currentVars]: any = await connection.query(
            'SELECT id FROM variations WHERE event_id = ?',
            [eventId]
          );
          const currentVarIds = currentVars.map((v: any) => v.id);

          const sentVarIds = req.body.variations.filter((v: any) => v.id).map((v: any) => v.id);
          const varsToDelete = currentVarIds.filter((varId: number) => !sentVarIds.includes(varId));

          // Verificar se todas as variações enviadas pertencem ao evento
          if (sentVarIds.length > 0) {
            console.log("Variation IDs enviados:", sentVarIds);
            console.log("Event ID:", eventId);
            const [validVars]: any = await connection.query(
              'SELECT id FROM variations WHERE id IN (?) AND event_id = ?',
              [sentVarIds, eventId]
            );
            console.log("Variações válidas encontradas:", validVars);
            
            if (validVars.length !== sentVarIds.length) {
              await connection.rollback();
              return next(createError(403, 'Uma ou mais variações não pertencem a este evento.'));
            }
          }

          // Deletar variações removidas e seus addons
          if (varsToDelete.length > 0) {
            await connection.query('DELETE FROM addons WHERE variation_id IN (?)', [varsToDelete]);
            await connection.query('DELETE FROM variations WHERE id IN (?)', [varsToDelete]);
          }

          for (const variation of req.body.variations) {
            let vId = variation.id;

            if (vId) {
              // Validar permissão do dono para editar variação
              if (requesterRole === 'events_owner') {
                const [check]: any = await connection.query(
                  'SELECT event_id FROM variations WHERE id = ?', 
                  [vId]
                );
                if (!check.length || check[0].event_id !== parseInt(eventId)) {
                  await connection.rollback();
                  return next(createError(403, 'Variação não pertence ao seu evento.'));
                }
              }

              await connection.query(
                `UPDATE variations SET title = ?, price = ?, route_description = ?, tickets_available = ?, official_photo = ?, updated_by = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
                [variation.title, variation.price, variation.route_description, variation.tickets_available, variation.official_photo, requesterId, vId]
              );
            } else {
              // Inserir nova variação
              const [result]: any = await connection.query(
                `INSERT INTO variations (event_id, title, price, route_description, tickets_available, official_photo, updated_by) VALUES (?, ?, ?, ?, ?, ?, ?)`,
                [eventId, variation.title, variation.price, variation.route_description, variation.tickets_available, variation.official_photo, requesterId]
              );
              vId = result.insertId;
            }

            // === Addons ===
            if ('addons' in variation) { // Só processa addons se o campo foi enviado
              if (Array.isArray(variation.addons)) {
                // Buscar addons atuais para essa variação
                const [currentAddons]: any = await connection.query(
                  'SELECT id FROM addons WHERE variation_id = ?',
                  [vId]
                );
                const currentAddonIds = currentAddons.map((a: any) => a.id);

                // Addons enviados
                const sentAddonIds = variation.addons.filter((a: any) => a.id).map((a: any) => a.id);
                const addonsToDelete = currentAddonIds.filter((aid: number) => !sentAddonIds.includes(aid));

                // Verificar se todos os addons enviados pertencem à variação
                if (sentAddonIds.length > 0) {
                  const [validAddons]: any = await connection.query(
                    'SELECT id FROM addons WHERE id IN (?) AND variation_id = ?',
                    [sentAddonIds, vId]
                  );
                  
                  if (validAddons.length !== sentAddonIds.length) {
                    await connection.rollback();
                    return next(createError(403, 'Um ou mais addons não pertencem a esta variação.'));
                  }
                }

                // Deletar addons removidos
                if (addonsToDelete.length > 0) {
                  await connection.query('DELETE FROM addons WHERE id IN (?)', [addonsToDelete]);
                }

                for (const addon of variation.addons) {
                  if (addon.id) {
                    // Atualizar addon existente
                    await connection.query(
                      `UPDATE addons SET name = ?, price = ?, quantity_available = ? WHERE id = ? AND variation_id = ?`,
                      [addon.name, addon.price, addon.quantity_available, addon.id, vId]
                    );
                  } else {
                    // Inserir novo addon
                    await connection.query(
                      `INSERT INTO addons (variation_id, name, price, quantity_available) VALUES (?, ?, ?, ?)`,
                      [vId, addon.name, addon.price, addon.quantity_available]
                    );
                  }
                }
              } else if (variation.addons === null || variation.addons === undefined) {
                // Não faz nada se addons não foi enviado
                continue;
              } else {
                // Array vazio: remove todos os addons desta variação
                await connection.query('DELETE FROM addons WHERE variation_id = ?', [vId]);
              }
            }
          }
        } else if (req.body.variations === null || req.body.variations === undefined) {
          // Não faz nada se variations não foi enviado
        } else {
          // Array vazio: apagar todas as variações e addons do evento
          await connection.query(
            'DELETE a FROM addons a JOIN variations v ON a.variation_id = v.id WHERE v.event_id = ?',
            [eventId]
          );
          await connection.query('DELETE FROM variations WHERE event_id = ?', [eventId]);
        }
      }

      // === TAGS ===
      if ('tags' in req.body) { // Só processa se o campo tags foi enviado
        if (Array.isArray(req.body.tags)) {
          // Buscar tags atuais do evento
          const [currentTags]: any = await connection.query(
            'SELECT tag_id FROM events_tags WHERE event_id = ?',
            [eventId]
          );
          const currentTagIds = currentTags.map((tag: any) => tag.tag_id);

          // IDs das tags enviadas (se fornecidas com id)
          const sentTagIds = req.body.tags
            .filter((tag: any) => typeof tag === 'object' && tag.id && Number.isInteger(tag.id))
            .map((tag: any) => tag.id);

          // Verificar se todas as tags enviadas pertencem ao evento
          if (sentTagIds.length > 0) {
            const [validTags]: any = await connection.query(
              'SELECT tag_id FROM events_tags WHERE tag_id IN (?) AND event_id = ?',
              [sentTagIds, eventId]
            );
            
            if (validTags.length !== sentTagIds.length) {
              await connection.rollback();
              return next(createError(403, 'Uma ou mais tags não pertencem a este evento.'));
            }
          }

          // Tags a remover (presentes no banco, mas não enviadas)
          const tagsToDelete = currentTagIds.filter((tagId: number) => !sentTagIds.includes(tagId));
          if (tagsToDelete.length > 0) {
            await connection.query(
              'DELETE FROM events_tags WHERE event_id = ? AND tag_id IN (?)',
              [eventId, tagsToDelete]
            );
          }

          // Processar cada tag enviada
          for (const tag of req.body.tags) {
            if (typeof tag !== 'object' || (!tag.id && !tag.name)) {
              continue;
            }

            let tagId: number;

            if (tag.id) {
              // Tag enviada com id
              tagId = tag.id;
              
              // Verificar se a tag pertence ao evento
              const [tagCheck]: any = await connection.query(
                'SELECT 1 FROM events_tags WHERE event_id = ? AND tag_id = ?',
                [eventId, tagId]
              );
              
              if (!tagCheck.length) {
                await connection.rollback();
                return next(createError(403, `A tag ${tagId} não pertence a este evento.`));
              }

              // Se forneceu um novo nome, atualizar a tag
              if (tag.name && tag.name.trim()) {
                const newName = tag.name.trim();
                // Verificar se o novo nome já existe
                const [nameCheck]: any = await connection.query(
                  'SELECT id FROM tags WHERE name = ? AND id != ?',
                  [newName, tagId]
                );
                if (nameCheck.length) {
                  continue; // Evitar duplicatas
                }

                await connection.query(
                  'UPDATE tags SET name = ?, updated_by = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
                  [newName, requesterId, tagId]
                );
              }
            } else if (tag.name) {
              // Tag enviada com name
              const tagName = tag.name.trim();
              if (!tagName) continue;

              // Buscar tag existente pelo nome
              const [tagRow]: any = await connection.query(
                'SELECT id FROM tags WHERE name = ?',
                [tagName]
              );

              if (tagRow.length) {
                // Tag existe, usar o ID existente
                tagId = tagRow[0].id;
              } else {
                // Criar nova tag
                const [newTag]: any = await connection.query(
                  'INSERT INTO tags (name, updated_by) VALUES (?, ?)',
                  [tagName, requesterId]
                );
                tagId = newTag.insertId;
              }

              // Adicionar relação na tabela events_tags, se não existir
              const [existingRelation]: any = await connection.query(
                'SELECT tag_id FROM events_tags WHERE event_id = ? AND tag_id = ?',
                [eventId, tagId]
              );

              if (!existingRelation.length) {
                await connection.query(
                  'INSERT INTO events_tags (event_id, tag_id) VALUES (?, ?)',
                  [eventId, tagId]
                );
              }
            }
          }
        } else if (req.body.tags === null || req.body.tags === undefined) {
          // Não faz nada se tags não foi enviado
        } else {
          // Array vazio: remover todas as associações
          await connection.query(
            'DELETE FROM events_tags WHERE event_id = ?',
            [eventId]
          );
        }
      }

      // Commit da transação se tudo ocorrer bem
      await connection.commit();
      res.status(200).json({ message: 'Evento atualizado com sucesso!' });
    } catch (err) {
      // Rollback em caso de erro
      await connection.rollback();
      console.error(err);
      next(createError(500, 'Erro ao atualizar evento.'));
    } finally {
      connection.release();
    }
  }
);

export default router;