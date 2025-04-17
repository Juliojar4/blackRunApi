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
const editVariationsValidation = [
  body('variations')
    .isArray({ min: 1 })
    .withMessage('É necessário fornecer pelo menos uma variação.'),

  // Valida cada item do array de variações
  body('variations.*.id')
    .notEmpty()
    .withMessage('O ID da variação é obrigatório.')
    .isNumeric()
    .withMessage('O ID da variação deve ser numérico.'),

  body('variations.*.title')
    .optional()
    .trim()
    .matches(/^[a-zA-Z0-9\s]*$/)
    .withMessage('O título deve conter apenas letras, números e espaços.'),

  body('variations.*.route_description')
    .optional()
    .trim()
    .matches(/^[a-zA-Z0-9\s]*$/)
    .withMessage('A descrição deve conter apenas letras, números e espaços.'),

  body('variations.*.price')
    .optional()
    .isFloat({ gt: 0 })
    .withMessage('O preço deve ser um número positivo.'),

  body('variations.*.official_photo')
    .optional()
    .isString()
    .withMessage('A URL da foto oficial deve ser uma string.'),

  body('variations.*.tickets_available')
    .optional()
    .isInt({ min: 0 })
    .withMessage('Ingressos disponíveis devem ser um número inteiro igual ou maior que zero.'),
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

router.put(
  '/variations/edit/:id',
  checkAuth,
  checkRole(['admin', 'events_owner']),
  editVariationsValidation,
  validateAndSanitizeHeadersAndCookies,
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
      return next(createError(403, 'Você não tem permissão para editar variações de eventos.'));
    }

    if (requesterRole === 'events_owner') {
      try {
        const ownerId = await getEventOwnerId(id);
        if (ownerId !== requesterId) {
          return next(
            createError(403, 'Você só pode editar as variações de seus próprios eventos.')
          );
        }
      } catch (err) {
        return next(createError(500, 'Erro ao verificar o proprietário do evento.'));
      }
    }

    // Função para editar variações
    editEventVariations();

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

    // Função de atualização de variações
    async function editEventVariations() {
      const { variations } = req.body; // Variáveis de variação enviadas no corpo da requisição

      if (!variations || variations.length === 0) {
        return next(createError(400, 'Nenhuma variação fornecida para atualização.'));
      }

      const updatePromises = variations.map((variation: any) => {
        const {
          id: variationId,
          title,
          price,
          route_description,
          official_photo,
          tickets_available,
        } = variation;

        if (!variationId) {
          return next(createError(400, 'O ID da variação é necessário.'));
        }

        // Verifica se a variação existe no banco de dados
        return new Promise((resolve, reject) => {
          const variationQuery = 'SELECT id FROM variations WHERE id = ? AND event_id = ?';
          db.query(variationQuery, [variationId, id], (err, results: any[]) => {
            if (err) return reject(err);
            if (results.length === 0) {
              return reject(
                createError(404, `Variação com ID ${variationId} não encontrada para o evento.`)
              );
            }

            // Cria a query de atualização com base nos campos fornecidos
            let updateFields: string[] = [];
            let updateValues: any[] = [];

            // Adiciona os campos que precisam ser atualizados
            if (title) {
              updateFields.push('title = ?');
              updateValues.push(title);
            }
            if (price !== undefined) {
              updateFields.push('price = ?');
              updateValues.push(price);
            }
            if (route_description) {
              updateFields.push('route_description = ?');
              updateValues.push(route_description);
            }
            if (official_photo) {
              updateFields.push('official_photo = ?');
              updateValues.push(official_photo);
            }
            if (tickets_available !== undefined) {
              updateFields.push('tickets_available = ?');
              updateValues.push(tickets_available);
            }

            // Se não houver nenhum campo para atualizar
            if (updateFields.length === 0) {
              return reject(createError(400, 'Nenhum campo foi fornecido para atualização.'));
            }

            // Adiciona os campos fixos de auditoria
            updateFields.push('updated_at = CURRENT_TIMESTAMP', 'updated_by = ?');
            updateValues.push(requesterId);

            // Atualiza a variação
            const updateVariationQuery = `
            UPDATE variations
            SET ${updateFields.join(', ')}
            WHERE id = ? AND event_id = ?
          `;
            updateValues.push(variationId, id);

            db.query(updateVariationQuery, updateValues, (err, result: any) => {
              if (err) return reject(err);
              if (result.affectedRows === 0) {
                return reject(createError(404, 'Variação não encontrada ou não foi modificada'));
              }
              resolve(result);
            });
          });
        });
      });

      try {
        await Promise.all(updatePromises); // Espera todas as atualizações serem feitas
        res.status(200).json({ message: 'Variações atualizadas com sucesso!' });
      } catch (err) {
        next(err);
      }
    }
  }
);

// Exporta o router para que possa ser importado em outros arquivos
export default router;
