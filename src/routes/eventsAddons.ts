import express, { Request, Response, NextFunction } from 'express';
import createError from 'http-errors';
import db from '../database/db';
import dotenv from 'dotenv';
import { body, validationResult } from 'express-validator';

import { checkAuth } from '../middlewares/checkAuth';
import { checkRole } from '../middlewares/checkRole';

dotenv.config();
const router = express.Router();

const sanitizeText = (value: string): string => {
    if (typeof value !== 'string') return '';
    const noTags = value.replace(/<[^>]*>?/gm, '');
    return noTags.replace(/[^a-zA-Z0-9á-úÁ-Ú\s]/g, '').trim();
  };
  
  const editAddonsValidation = [
    body('addons')
      .isArray({ min: 1 })
      .withMessage('É necessário fornecer ao menos um addon.'),
  
    body('addons.*.addonId')
      .notEmpty()
      .withMessage('O ID do addon é obrigatório.')
      .isNumeric()
      .withMessage('O ID do addon deve ser numérico.'),
  
    body('addons.*.name')
      .notEmpty()
      .withMessage('O nome do addon é obrigatório.')
      .isString()
      .withMessage('O nome deve ser uma string.')
      .trim()
      .customSanitizer((value) => sanitizeText(value))
      .matches(/^[a-zA-Z0-9á-úÁ-Ú\s]*$/)
      .withMessage('O nome deve conter apenas letras, números e espaços.'),
  
    body('addons.*.price')
      .notEmpty()
      .withMessage('O preço é obrigatório.')
      .isFloat({ gt: 0 })
      .withMessage('O preço deve ser um número positivo.'),
  
    body('addons.*.quantity_available')
      .optional()
      .isInt({ min: 0 })
      .withMessage('A quantidade disponível deve ser um número inteiro igual ou maior que zero.')
  ];
  

router.put(
  '/addons/edit/:variationId',
  checkAuth,
  checkRole(['admin', 'events_owner']),
  editAddonsValidation,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const { variationId } = req.params;
    const requester = (req as any).user;
    const requesterId = requester.id;
    const requesterRole = requester.role;

    const { addons } = req.body;

    const roleHierarchy: { [key: string]: number } = {
      admin: 2,
      events_owner: 1,
      user: 0,
    };

    if (roleHierarchy[requesterRole] < 1) {
      return next(createError(403, 'Permissão negada.'));
    }

    if (requesterRole === 'events_owner') {
      try {
        const ownerId = await getVariationOwnerId(variationId);
        if (ownerId !== requesterId) {
          return next(createError(403, 'Você só pode editar addons dos seus próprios eventos.'));
        }
      } catch (err) {
        return next(createError(500, 'Erro ao verificar o proprietário do evento.'));
      }
    }

    const updatePromises = addons.map((addon: any) => {
      const { addonId, name, price, quantity_available } = addon;

      return new Promise((resolve, reject) => {
        const updateAddonQuery = `
          UPDATE addons
          SET name = ?, price = ?, quantity_available = ?
          WHERE id = ? AND variation_id = ?
        `;
        db.query(
          updateAddonQuery,
          [name, price, quantity_available ?? null, addonId, variationId],
          (err, result: any) => {
            if (err) return reject(err);
            if (result.affectedRows === 0) {
              return reject(createError(404, `Addon ID ${addonId} não encontrado ou não pertence à variação ${variationId}`));
            }
            resolve(result);
          }
        );
      });
    });

    try {
      await Promise.all(updatePromises);
      res.status(200).json({ message: 'Addons atualizados com sucesso!' });
    } catch (err) {
      next(err);
    }

    async function getVariationOwnerId(variationId: string): Promise<number> {
      return new Promise((resolve, reject) => {
        const query = `
          SELECT e.owner_event
          FROM events e
          JOIN variations v ON v.event_id = e.id
          WHERE v.id = ?
        `;
        db.query(query, [variationId], (err, results: any[]) => {
          if (err) return reject(err);
          if (results.length === 0) return reject(new Error('Variação não encontrada.'));
          resolve(results[0].owner_event);
        });
      });
    }
  }
);

export default router;
