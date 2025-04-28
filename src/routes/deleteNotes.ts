import express, { Request, Response, NextFunction } from 'express';
import createError from 'http-errors';
import db from '../database/db';
import { checkAuth } from '../middlewares/checkAuth';
import { checkRole } from '../middlewares/checkRole';
import { param } from 'express-validator';

const router = express.Router();

const sanitizeDeleteNote = [
  param('id').isInt().withMessage('ID da nota inválido').toInt(),
];

router.delete(
  '/delete/notes/:id',
  checkAuth,
  checkRole(['admin']), // você pode ajustar os roles conforme necessário
  sanitizeDeleteNote,
  async (req: Request, res: Response, next: NextFunction) => {
    const { id } = req.params;

    try {
      // Verifica se a nota existe
      const [noteResult]: any = await db.promise().query('SELECT * FROM order_notes WHERE id = ?', [id]);
      if (noteResult.length === 0) {
        throw createError(404, 'Nota não encontrada');
      }

      // Deleta a nota
      await db.promise().query('DELETE FROM order_notes WHERE id = ?', [id]);

      res.status(200).json({ message: 'Nota deletada com sucesso', noteId: id });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
