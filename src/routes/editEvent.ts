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

  body('location_name').optional().isString().customSanitizer(sanitizeText),
  body('address').optional().isString(),
  body('address_number').optional().isString(),
  body('address_neighborhood').optional().isString(),
  body('postal_code').optional().customSanitizer((value) =>
    typeof value === 'string' ? value.replace(/\D/g, '') : value
  ).isLength({ min: 8, max: 8 }).withMessage('CEP deve conter exatamente 8 dígitos'),
  body('city').optional().isString(),
  body('state').optional().isLength({ min: 2, max: 2 }).withMessage('Estado deve ter 2 letras'),
  body('country').optional().isString(),

  body('organizer_name').optional().isString(),
  body('organizer_site').optional().isURL().withMessage('Site do organizador inválido'),
  body('organizer_phone').optional().isString(),

  body('general_info').optional().isString().customSanitizer(sanitizeText),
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

// PUT: Atualizar evento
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

    const { id } = req.params;
    const requester = (req as any).user;
    const requesterId = requester.id;
    const requesterRole = requester.role;

    if (roleHierarchy[requesterRole] < 1) {
      return next(createError(403, 'Você não tem permissão para editar eventos.'));
    }

    try {
      // Verificar existência e permissão no evento
      const [eventRows]: any = await db.promise().query(
        'SELECT owner_event FROM events WHERE id = ?',
        [id]
      );

      if (eventRows.length === 0) {
        return next(createError(404, 'Evento não encontrado.'));
      }

      if (requesterRole === 'events_owner' && eventRows[0].owner_event !== requesterId) {
        return next(createError(403, 'Você só pode editar seus próprios eventos.'));
      }

      // Atualização dos campos básicos (exceto variations e tags)
      const jsonFields = ['sponsors', 'ads', 'results', 'official_photos', 'location'];
      const fieldsToUpdate = Object.keys(req.body).filter(f => f !== 'variations' && f !== 'tags');

      if (fieldsToUpdate.length > 0) {
        const updates = fieldsToUpdate.map(field => `${field} = ?`).join(', ');
        const values = fieldsToUpdate.map(field =>
          jsonFields.includes(field) ? JSON.stringify(req.body[field]) : req.body[field]
        );

        await db.promise().query(
          `UPDATE events SET ${updates}, updated_at = CURRENT_TIMESTAMP, updated_by = ? WHERE id = ?`,
          [...values, requesterId, id]
        );
      }

      // === VARIATIONS & ADDONS ===
      if (Array.isArray(req.body.variations)) {
        // Buscar variações atuais e seus IDs
        const [currentVars]: any = await db.promise().query(
          'SELECT id FROM variations WHERE event_id = ?',
          [id]
        );
        const currentVarIds = currentVars.map((v: any) => v.id);

        const sentVarIds = req.body.variations.filter((v: any) => v.id).map((v: any) => v.id);
        const varsToDelete = currentVarIds.filter((varId: number) => !sentVarIds.includes(varId));

        // Deletar variações removidas e seus addons
        if (varsToDelete.length > 0) {
          await db.promise().query('DELETE FROM addons WHERE variation_id IN (?)', [varsToDelete]);
          await db.promise().query('DELETE FROM variations WHERE id IN (?)', [varsToDelete]);
        }

        for (const variation of req.body.variations) {
          let vId = variation.id;

          if (vId) {
            // Validar permissão do dono para editar variação
            if (requesterRole === 'events_owner') {
              const [check]: any = await db.promise().query('SELECT event_id FROM variations WHERE id = ?', [vId]);
              if (!check.length || check[0].event_id !== parseInt(id)) {
                return next(createError(403, 'Variação não pertence ao seu evento.'));
              }
            }

            await db.promise().query(
              `UPDATE variations SET title = ?, price = ?, route_description = ?, tickets_available = ?, official_photo = ?, updated_by = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
              [variation.title, variation.price, variation.route_description, variation.tickets_available, variation.official_photo, requesterId, vId]
            );
          } else {
            // Inserir nova variação
            const [result]: any = await db.promise().query(
              `INSERT INTO variations (event_id, title, price, route_description, tickets_available, official_photo, updated_by) VALUES (?, ?, ?, ?, ?, ?, ?)`,
              [id, variation.title, variation.price, variation.route_description, variation.tickets_available, variation.official_photo, requesterId]
            );
            vId = result.insertId;
          }

          // === Addons ===
          // Buscar addons atuais para essa variação
          const [currentAddons]: any = await db.promise().query(
            'SELECT id FROM addons WHERE variation_id = ?',
            [vId]
          );
          const currentAddonIds = currentAddons.map((a: any) => a.id);

          // Addons enviados
          const sentAddonIds = Array.isArray(variation.addons) ? variation.addons.filter((a: any) => a.id).map((a: any) => a.id) : [];
          const addonsToDelete = currentAddonIds.filter((aid: number) => !sentAddonIds.includes(aid));

          // Deletar addons removidos
          if (addonsToDelete.length > 0) {
            await db.promise().query('DELETE FROM addons WHERE id IN (?)', [addonsToDelete]);
          }

          if (Array.isArray(variation.addons)) {
            for (const addon of variation.addons) {
              if (addon.id) {
                // Atualizar addon existente
                await db.promise().query(
                  `UPDATE addons SET name = ?, price = ?, quantity_available = ? WHERE id = ? AND variation_id = ?`,
                  [addon.name, addon.price, addon.quantity_available, addon.id, vId]
                );
              } else {
                // Inserir novo addon
                await db.promise().query(
                  `INSERT INTO addons (variation_id, name, price, quantity_available) VALUES (?, ?, ?, ?)`,
                  [vId, addon.name, addon.price, addon.quantity_available]
                );
              }
            }
          }
        }
      } else {
        // Se não enviou variations, apagar tudo
        await db.promise().query(
          'DELETE a FROM addons a JOIN variations v ON a.variation_id = v.id WHERE v.event_id = ?',
          [id]
        );
        await db.promise().query('DELETE FROM variations WHERE event_id = ?', [id]);
      }

      // === TAGS ===
// === TAGS ===
if (Array.isArray(req.body.tags)) {
  // Buscar tags atuais do evento
  const [currentTags]: any = await db.promise().query(
    'SELECT tag_id FROM events_tags WHERE event_id = ?',
    [id]
  );
  const currentTagIds = currentTags.map((tag: any) => tag.tag_id);
  console.log(`Tags atuais do evento ${id}: ${currentTagIds}`);

  // IDs das tags enviadas (se fornecidas com id)
  const sentTagIds = req.body.tags
    .filter((tag: any) => typeof tag === 'object' && tag.id && Number.isInteger(tag.id))
    .map((tag: any) => tag.id);
  console.log(`IDs de tags enviadas: ${sentTagIds}`);

  // Tags a remover (presentes no banco, mas não enviadas)
  const tagsToDelete = currentTagIds.filter((tagId: number) => !sentTagIds.includes(tagId));
  if (tagsToDelete.length > 0) {
    const [deleteResult]: any = await db.promise().query(
      'DELETE FROM events_tags WHERE event_id = ? AND tag_id IN (?)',
      [id, tagsToDelete]
    );
    console.log(`Tags removidas do evento ${id}: ${deleteResult.affectedRows}`);
  }

  // Processar cada tag enviada
  for (const tag of req.body.tags) {
    if (typeof tag !== 'object' || (!tag.id && !tag.name)) {
      console.log(`Tag inválida, pulando: ${JSON.stringify(tag)}`);
      continue;
    }

    let tagId: number;

    if (tag.id) {
      // Tag enviada com id (ex.: {id: 1, name: "ok aventurateste"})
      tagId = tag.id;
      // Validar se a tag existe
      const [existingTag]: any = await db.promise().query(
        'SELECT id, name FROM tags WHERE id = ?',
        [tagId]
      );
      if (!existingTag.length) {
        console.log(`Tag ID ${tagId} não encontrada, pulando.`);
        continue;
      }

      // Se forneceu um novo nome, atualizar a tag
      if (tag.name && tag.name.trim() && tag.name.trim() !== existingTag[0].name) {
        const newName = tag.name.trim();
        // Verificar se o novo nome já existe
        const [nameCheck]: any = await db.promise().query(
          'SELECT id FROM tags WHERE name = ? AND id != ?',
          [newName, tagId]
        );
        if (nameCheck.length) {
          console.log(`Nome de tag "${newName}" já existe (ID: ${nameCheck[0].id}), pulando atualização.`);
          continue; // Evitar duplicatas
        }

        await db.promise().query(
          'UPDATE tags SET name = ?, updated_by = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
          [newName, requesterId, tagId]
        );
        console.log(`Tag ID ${tagId} atualizada para nome: ${newName}`);
      }

      // Adicionar relação na tabela events_tags, se não existir
      const [existingRelation]: any = await db.promise().query(
        'SELECT tag_id FROM events_tags WHERE event_id = ? AND tag_id = ?',
        [id, tagId]
      );

      if (!existingRelation.length) {
        await db.promise().query(
          'INSERT INTO events_tags (event_id, tag_id) VALUES (?, ?)',
          [id, tagId]
        );
        console.log(`Tag ${tagId} associada ao evento ${id}`);
      }
    } else if (tag.name) {
      // Tag enviada com name (ex.: {name: "ok aventurateste"})
      const tagName = tag.name.trim();
      if (!tagName) {
        console.log(`Nome da tag vazio, pulando.`);
        continue;
      }

      // Buscar tag existente pelo nome
      const [tagRow]: any = await db.promise().query(
        'SELECT id FROM tags WHERE name = ?',
        [tagName]
      );

      if (tagRow.length) {
        // Tag existe, usar o ID existente
        tagId = tagRow[0].id;
      } else {
        // Criar nova tag
        const [newTag]: any = await db.promise().query(
          'INSERT INTO tags (name, updated_by) VALUES (?, ?)',
          [tagName, requesterId]
        );
        tagId = newTag.insertId;
        console.log(`Nova tag criada: ${tagName}, ID: ${tagId}`);
      }

      // Adicionar relação na tabela events_tags, se não existir
      const [existingRelation]: any = await db.promise().query(
        'SELECT tag_id FROM events_tags WHERE event_id = ? AND tag_id = ?',
        [id, tagId]
      );

      if (!existingRelation.length) {
        await db.promise().query(
          'INSERT INTO events_tags (event_id, tag_id) VALUES (?, ?)',
          [id, tagId]
        );
        console.log(`Tag ${tagId} associada ao evento ${id}`);
      }
    }
  }
} else if (req.body.tags?.length === 0) {
  // Array vazio: remover todas as associações
  const [deleteResult]: any = await db.promise().query(
    'DELETE FROM events_tags WHERE event_id = ?',
    [id]
  );
  console.log(`Todas as tags removidas do evento ${id}: ${deleteResult.affectedRows}`);
}

      res.status(200).json({ message: 'Evento atualizado com sucesso!' });
    } catch (err) {
      console.error(err);
      next(createError(500, 'Erro ao atualizar evento.'));
    }
  }
);



export default router;