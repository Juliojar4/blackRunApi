import express, { Request, Response, NextFunction } from 'express';
import createError from 'http-errors';
import db from '../database/db';
import dotenv from 'dotenv';

// middlewares
import { checkAuth } from '../middlewares/checkAuth';
import { checkRole } from '../middlewares/checkRole';

// helpers
import { formatDateWithHyphen } from '../helpers/dateUtils';

dotenv.config();
const router = express.Router();

router.get('/orders/:id', checkAuth, checkRole(['admin']), async (req: Request, res: Response, next: NextFunction) => {
  const orderId = req.params.id;

  try {
    // Consulta principal do pedido
    const [orderRows]: any = await db.promise().query(
      `
        SELECT * FROM orders WHERE id = ?
      `,
      [orderId]
    );

    if (orderRows.length === 0) {
      return next(createError(404, 'Pedido não encontrado'));
    }

    const orderRow = orderRows[0];

    // Consulta dos participantes (order_meta)
    const [metaRows]: any = await db.promise().query(
      `SELECT * FROM order_meta WHERE order_id = ?`,
      [orderId]
    );

    // Consulta das notas (order_notes)
    const [noteRows]: any = await db.promise().query(
      `SELECT * FROM order_notes WHERE order_id = ? ORDER BY created_at ASC`,
      [orderId]
    );

    // Formata os dados do pedido
    const order = {
      id: orderRow.id,
      user_id: orderRow.user_id,
      created_at: formatDateWithHyphen(orderRow.created_at),
      updated_at: formatDateWithHyphen(orderRow.updated_at),
      status: orderRow.status,
      event_id: orderRow.event_id,
      variation_id: orderRow.variation_id,
      reservation_expiry: formatDateWithHyphen(orderRow.reservation_expiry),
      partial_value: orderRow.partial_value,
      total_value: orderRow.total_value,
      discount: orderRow.discount,
      final_value: orderRow.final_value,
      team_name: orderRow.team_name,
      addons: orderRow.addons ? JSON.parse(orderRow.addons) : [],
      discounts_applied: orderRow.discounts_applied ? JSON.parse(orderRow.discounts_applied) : [],
      user_data: orderRow.user_data ? JSON.parse(orderRow.user_data) : {},

      participant: metaRows.map((p: any) => ({
        id: p.id,
        first_name: p.first_name,
        last_name: p.last_name,
        cpf: p.cpf,
        birth_date: formatDateWithHyphen(p.birth_date),
        gender: p.gender,
        phone: p.phone,
        email: p.email,
        emergency_contact_name: p.emergency_contact_name,
        emergency_contact_phone: p.emergency_contact_phone,
        created_at: formatDateWithHyphen(p.created_at),
        updated_at: formatDateWithHyphen(p.updated_at),
      })),

      notes: noteRows.map((n: any) => ({
        id: n.id,
        created_at: formatDateWithHyphen(n.created_at),
        description: n.description,
        type: n.type,
      })),
    };

    res.json({ order });
  } catch (error) {
    console.error('Erro ao buscar pedido completo:', error);
    return next(createError(500, 'Erro ao buscar detalhes completos do pedido'));
  }
});


export default router;
