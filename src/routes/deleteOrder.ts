import express, { Request, Response, NextFunction } from 'express';
import createError from 'http-errors';
import db from '../database/db';
import { checkAuth } from '../middlewares/checkAuth';
import { checkRole } from '../middlewares/checkRole';
import { param } from 'express-validator';

const router = express.Router();

const sanitizeDeleteOrder = [
  param('id').isInt().withMessage('ID do pedido inválido').toInt(),
];

router.delete(
  '/delete/orders/:id',
  checkAuth,
  checkRole(['admin']),
  sanitizeDeleteOrder,
  async (req: Request, res: Response, next: NextFunction) => {
    const { id } = req.params;

    try {
      // Verifica se o pedido existe
      const [orderResult]: any = await db.promise().query('SELECT * FROM orders WHERE id = ?', [id]);
      if (orderResult.length === 0) throw createError(404, 'Pedido não encontrado');

      const order = orderResult[0];

      // Bloqueia exclusão se estiver como 'paid' ou 'refund'
      if (order.status === 'paid' || order.status === 'refund') {
        throw createError(400, 'Não é possível deletar pedidos com status "paid" ou "refund". Cancele o pedido em vez disso.');
      }

      // Reverter estoque da variação
      await db.promise().query(
        'UPDATE variations SET tickets_available = tickets_available + 1 WHERE id = ?',
        [order.variation_id]
      );

      // Reverter estoque dos addons
      const addons = JSON.parse(order.addons || '[]');
      for (const addonId of addons) {
        await db.promise().query(
          'UPDATE addons SET quantity_available = quantity_available + 1 WHERE id = ?',
          [addonId]
        );
      }

      // Excluir o pedido
      await db.promise().query('DELETE FROM orders WHERE id = ?', [id]);

      res.status(200).json({ message: 'Pedido deletado com sucesso e estoque revertido.', orderId: id });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
