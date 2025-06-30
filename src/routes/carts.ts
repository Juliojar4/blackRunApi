import express, { Request, Response, NextFunction } from 'express';
import createError from 'http-errors';
import db from '../database/db';
import { checkAuth } from '../middlewares/checkAuth';
import { body, validationResult } from 'express-validator';
import { v4 as uuidv4 } from 'uuid';

const router = express.Router();

// Sanitização do carrinho
const sanitizeCartData = [
  body('eventId').isInt().withMessage('ID do evento deve ser um número inteiro.').toInt(),
  body('variationId').isInt().withMessage('ID da variação deve ser um número inteiro.').toInt(),
  body('addonIds').optional().isArray().withMessage('AddonIds devem ser um array.')
    .custom((value) => value.every((id: any) => Number.isInteger(id)) || 'Todos os addonIds devem ser números inteiros.'),
  body('quantity').optional().isInt({ min: 1 }).withMessage('Quantidade deve ser um número inteiro positivo.').toInt(),
];

function queryAsync(sql: string, params: any[] = []): Promise<any> {
  return new Promise((resolve, reject) => {
    db.query(sql, params, (err, results) => {
      if (err) return reject(err);
      resolve(results);
    });
  });
}

// Função para validar e calcular valores do carrinho
async function validateAndCalculateCart(eventId: number, variationId: number, addonIds: number[], quantity: number) {
  // Valida evento
  const eventResult = await queryAsync('SELECT id, maximum_capacity FROM events WHERE id = ? AND status = "publicado"', [eventId]);
  if (eventResult.length === 0) throw createError(404, 'Evento não encontrado ou indisponível.');
  const event = eventResult[0];

  const countResult = await queryAsync('SELECT COUNT(*) AS total FROM orders WHERE event_id = ? AND status IN ("on-hold", "pago")', [eventId]);
  if (event.maximum_capacity !== null && countResult[0].total + quantity > event.maximum_capacity) {
    throw createError(400, 'Capacidade máxima do evento atingida.');
  }

  // Valida variação
  const variationResult = await queryAsync('SELECT id, price, tickets_available FROM variations WHERE id = ? AND event_id = ?', [variationId, eventId]);
  if (variationResult.length === 0) throw createError(404, 'Variação não encontrada.');
  const variation = variationResult[0];

  if (variation.tickets_available !== null && variation.tickets_available < quantity) {
    throw createError(400, 'Ingressos insuficientes para esta variação.');
  }

  // Valida addons
  let totalAddonPrice = 0;
  let validAddons: number[] = [];
  if (addonIds && addonIds.length > 0) {
    for (const addonId of addonIds) {
      const addonResult = await queryAsync('SELECT id, price, quantity_available FROM addons WHERE id = ? AND variation_id = ?', [addonId, variationId]);
      if (addonResult.length === 0) throw createError(400, `Addon ${addonId} inválido.`);
      const addon = addonResult[0];
      if (addon.quantity_available !== null && addon.quantity_available < quantity) {
        throw createError(400, `Addon ${addonId} esgotado.`);
      }
      totalAddonPrice += parseFloat(addon.price) * quantity;
      validAddons.push(addon.id);
    }
  }

  // Calcula valores
  const partialValue = parseFloat(variation.price) * quantity;
  const totalValue = (partialValue + totalAddonPrice).toFixed(2);
  const finalValue = totalValue; // Sem descontos no carrinho

  return { partialValue, totalValue, finalValue, validAddons };
}

// Rota para adicionar ou atualizar item no carrinho
router.post('/cart', checkAuth, sanitizeCartData, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      throw createError(400, errors.array().map(e => e.msg).join(', '));
    }

    const { eventId, variationId, addonIds = [], quantity = 1 } = req.body;
    const userId = (req as any).user.id;

    // Verifica se já existe um carrinho ativo para o evento
    const existingCart = await queryAsync(
      'SELECT cart_hash FROM carts WHERE user_id = ? AND event_id = ? AND status = FALSE',
      [userId, eventId]
    );

    let cartHash: string;

    const { partialValue, totalValue, finalValue, validAddons } = await validateAndCalculateCart(eventId, variationId, addonIds, quantity);

    if (existingCart.length > 0) {
      // Atualiza o carrinho existente
      cartHash = existingCart[0].cart_hash;
      await queryAsync(
        'UPDATE carts SET variation_id = ?, quantity = ?, addon_ids = ?, partial_value = ?, total_value = ?, final_value = ?, discounts_applied = ? WHERE cart_hash = ? AND user_id = ?',
        [variationId, quantity, JSON.stringify(validAddons), partialValue, totalValue, finalValue, JSON.stringify(null), cartHash, userId]
      );
      res.status(200).json({ message: 'Carrinho atualizado com sucesso.', cartHash });
    } else {
      // Cria um novo carrinho
      cartHash = uuidv4();
      await queryAsync(
        'INSERT INTO carts (user_id, cart_hash, event_id, variation_id, quantity, addon_ids, partial_value, total_value, final_value, discounts_applied) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [userId, cartHash, eventId, variationId, quantity, JSON.stringify(validAddons), partialValue, totalValue, finalValue, JSON.stringify(null)]
      );
      res.status(201).json({ message: 'Item adicionado ao carrinho.', cartHash });
    }
  } catch (err) {
    next(err);
  }
});

// Rota para editar um item específico do carrinho
router.put('/cart/:cartHash', checkAuth, sanitizeCartData, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      throw createError(400, errors.array().map(e => e.msg).join(', '));
    }

    const { cartHash } = req.params;
    const { eventId, variationId, addonIds = [], quantity = 1 } = req.body;
    const userId = (req as any).user.id;

    // Verifica se o carrinho existe
    const cartResult = await queryAsync(
      'SELECT * FROM carts WHERE cart_hash = ? AND user_id = ? AND status = FALSE',
      [cartHash, userId]
    );
    if (cartResult.length === 0) {
      throw createError(404, 'Carrinho não encontrado ou já processado.');
    }

    const { partialValue, totalValue, finalValue, validAddons } = await validateAndCalculateCart(eventId, variationId, addonIds, quantity);

    // Atualiza o carrinho
    await queryAsync(
      'UPDATE carts SET event_id = ?, variation_id = ?, quantity = ?, addon_ids = ?, partial_value = ?, total_value = ?, final_value = ?, discounts_applied = ? WHERE cart_hash = ? AND user_id = ?',
      [eventId, variationId, quantity, JSON.stringify(validAddons), partialValue, totalValue, finalValue, JSON.stringify(null), cartHash, userId]
    );

    res.status(200).json({ message: 'Carrinho atualizado com sucesso.', cartHash });
  } catch (err) {
    next(err);
  }
});

// Rota para visualizar o carrinho
router.get('/cart', checkAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = (req as any).user.id;
    const cartItems = await queryAsync('SELECT * FROM carts WHERE user_id = ? AND status = FALSE', [userId]);
    res.status(200).json({ cart: cartItems });
  } catch (err) {
    next(err);
  }
});

// Rota para remover item do carrinho
router.delete('/cart/:cartHash', checkAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { cartHash } = req.params;
    const userId = (req as any).user.id;

    const result = await queryAsync('DELETE FROM carts WHERE cart_hash = ? AND user_id = ?', [cartHash, userId]);
    if (result.affectedRows === 0) {
      throw createError(404, 'Item do carrinho não encontrado.');
    }

    res.status(200).json({ message: 'Item removido do carrinho.' });
  } catch (err) {
    next(err);
  }
});

export default router;