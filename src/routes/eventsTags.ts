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

// Middleware de validação e sanitização
const editTagsValidation = [
  body('tags')
    .isArray({ min: 1 })
    .withMessage('É necessário fornecer pelo menos uma tag.')
    .custom((tags: any[]) => {
      // Verifica se cada tag tem os campos necessários e sanitiza o 'newName'
      tags.forEach((tag) => {
        if (!tag.tagId || !tag.newName) {
          throw new Error('Cada tag deve ter um "tagId" e um "newName".');
        }
        // Sanitiza o "newName" removendo caracteres especiais, mas mantendo os espaços
        tag.newName = tag.newName.trim().replace(/[^a-zA-Z0-9\s]/g, ''); // Remove caracteres não alfanuméricos, mas mantém os espaços
      });
      return true;
    }),
];

router.put(
  '/tags/edit/:id',
  checkAuth,
  checkRole(['admin', 'events_owner']),
  editTagsValidation,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const { id } = req.params; // id do evento
    const requester = (req as any).user;
    const requesterRole = requester.role;
    const requesterId = requester.id;

    const roleHierarchy: { [key: string]: number } = {
      admin: 2,
      events_owner: 1,
      user: 0,
    };

    if (roleHierarchy[requesterRole] < 1) {
      return next(createError(403, 'Você não tem permissão para editar tags de eventos.'));
    }

    if (requesterRole === 'events_owner') {
      try {
        const ownerId = await getEventOwnerId(id);
        if (ownerId !== requesterId) {
          return next(createError(403, 'Você só pode editar as tags de seus próprios eventos.'));
        }
      } catch (err) {
        return next(createError(500, 'Erro ao verificar o proprietário do evento.'));
      }
    }

    // Função para editar tags
    await editEventTags();

    async function getEventOwnerId(eventId: string): Promise<string> {
      return new Promise((resolve, reject) => {
        db.query(
          'SELECT owner_event FROM events WHERE id = ?',
          [eventId],
          (err, results: any[]) => {
            if (err) return reject(err);
            if (results.length === 0) return reject(new Error('Evento não encontrado'));
            resolve(results[0].owner_event);
          }
        );
      });
    }

    async function editEventTags() {
      const { tags } = req.body; // Tags enviadas no corpo da requisição

      if (!tags || tags.length === 0) {
        return next(createError(400, 'Nenhuma tag fornecida para atualização.'));
      }

      const updatePromises = tags.map((tag: any) => {
        const { tagId, newName } = tag;

        if (!tagId || !newName) {
          return next(createError(400, 'O ID e o novo nome da tag são necessários.'));
        }

        // Verifica se a tag está relacionada ao evento
        return new Promise((resolve, reject) => {
          const tagQuery = `
            SELECT t.id 
            FROM tags t
            JOIN events_tags et ON t.id = et.tag_id
            WHERE t.id = ? AND et.event_id = ?
          `;
          db.query(tagQuery, [tagId, id], (err, results: any[]) => {
            if (err) return reject(err);
            if (results.length === 0) {
              return reject(
                createError(
                  403,
                  `A tag com ID ${tagId} não pertence ao evento ${id}, ou não existe.`
                )
              );
            }

            // Atualiza a tag
            const updateTagQuery = `
              UPDATE tags
              SET 
                name = ?, 
                updated_at = CURRENT_TIMESTAMP,
                updated_by = ?
              WHERE id = ?
            `;
            db.query(updateTagQuery, [newName, requesterId, tagId], (err, result: any) => {
              if (err) return reject(err);
              if (result.affectedRows === 0) {
                return reject(createError(404, 'Tag não encontrada ou não foi modificada'));
              }
              resolve(result);
            });
          });
        });
      });

      try {
        await Promise.all(updatePromises); // Espera todas as atualizações serem feitas
        res.status(200).json({ message: 'Tags atualizadas com sucesso!' });
      } catch (err) {
        next(err);
      }
    }
  }
);

// Exporta o router para que possa ser importado em outros arquivos
export default router;
