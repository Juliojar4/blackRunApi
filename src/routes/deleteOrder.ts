import express, { Request, Response, NextFunction } from 'express';
import createError from 'http-errors';
import db from '../database/db';
import { checkAuth } from '../middlewares/checkAuth';
import { checkRole } from '../middlewares/checkRole';
import { param} from 'express-validator';

const router = express.Router();

const sanitizeDeleteOrder = [
    param('id').isInt().withMessage('ID do pedido inválido').toInt(),
  ];
  
  router.delete(
    '/delete/order/:id',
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
  
        // Não permite deletar pedidos pagos
        if (order.status === 'paid') {
          throw createError(400, 'Não é possível deletar pedidos com status "paid". Cancele o pedido em vez disso.');
        }
  
        // Exclui o pedido
        await db.promise().query('DELETE FROM orders WHERE id = ?', [id]);
  
        res.status(200).json({ message: 'Pedido deletado com sucesso.', orderId: id });
      } catch (err) {
        next(err);
      }
    }
  );

export default router;
