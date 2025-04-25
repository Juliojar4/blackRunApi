import express, { Request, Response, NextFunction } from 'express';
import createError from 'http-errors';
import db from '../database/db';
import { checkAuth } from '../middlewares/checkAuth';
import { checkRole } from '../middlewares/checkRole';
import { body, param, validationResult } from 'express-validator';
import { sanitizeText } from '../helpers/sanitizeText';

const router = express.Router();

// Helper para query com Promise
function queryAsync(sql: string, params: any[] = []): Promise<any> {
  return new Promise((resolve, reject) => {
    db.query(sql, params, (err, results) => {
      if (err) return reject(err);
      resolve(results);
    });
  });
}

// Sanitização de criação/edição de equipe
const sanitizeTeamFields = [
  body('name').isString().withMessage('Nome da equipe deve ser uma string.').trim().customSanitizer(sanitizeText),
  body('manager_name').optional().isString().withMessage('Nome do responsável deve ser uma string.').trim().customSanitizer(sanitizeText),
  body('manager_email').optional().isEmail().withMessage('E-mail inválido.').normalizeEmail(),
  body('manager_phone').optional().isString().withMessage('Telefone inválido.').trim().customSanitizer(sanitizeText),
];

// Sanitização de ID
const sanitizeIdParam = [
  param('id').isInt().withMessage('ID inválido.').toInt(),
];

// Criar nova equipe
router.post(
  '/newteam',
  checkAuth,
  checkRole(['admin']),
  sanitizeTeamFields,
  async (req: Request, res: Response, next: NextFunction) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return next(createError(422, { errors: errors.array() }));

    const { name, manager_name, manager_email, manager_phone } = req.body;
    const userId = (req as any).user.id;

    try {
      const newTeam = await queryAsync(
        'INSERT INTO teams (name, owner_id, manager_name, manager_email, manager_phone, members) VALUES (?, ?, ?, ?, ?, ?)',
        [name, userId, manager_name, manager_email, manager_phone, JSON.stringify([])]
      );

      res.status(201).json({
        message: 'Equipe criada com sucesso!',
        teamId: newTeam.insertId,
        teamName: name,
      });
    } catch (err) {
      next(err);
    }
  }
);

// Editar equipe
router.put(
  'edit/team/:id',
  checkAuth,
  checkRole(['admin']),
  [...sanitizeIdParam, ...sanitizeTeamFields],
  async (req: Request, res: Response, next: NextFunction) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return next(createError(422, { errors: errors.array() }));

    const { id } = req.params;
    const { name, manager_name, manager_email, manager_phone } = req.body;
    const userId = (req as any).user.id;

    try {
      const teamResult = await queryAsync('SELECT * FROM teams WHERE id = ?', [id]);
      if (teamResult.length === 0) throw createError(404, 'Equipe não encontrada.');

      const team = teamResult[0];
      const userRole = (await queryAsync('SELECT role FROM users WHERE id = ?', [userId]))[0]?.role;

      if (team.owner_id !== userId && userRole !== 'admin') {
        throw createError(403, 'Somente o dono da equipe ou um administrador podem editar a equipe.');
      }

      await queryAsync(
        'UPDATE teams SET name = ?, manager_name = ?, manager_email = ?, manager_phone = ?, updated_at = NOW() WHERE id = ?',
        [name, manager_name, manager_email, manager_phone, id]
      );

      res.status(200).json({ message: 'Equipe atualizada com sucesso.' });
    } catch (err) {
      next(err);
    }
  }
);

// Deletar equipe
router.delete(
  'delete/team/:id',
  checkAuth,
  checkRole(['admin']),
  sanitizeIdParam,
  async (req: Request, res: Response, next: NextFunction) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return next(createError(422, { errors: errors.array() }));

    const { id } = req.params;
    const userId = (req as any).user.id;

    try {
      const teamResult = await queryAsync('SELECT * FROM teams WHERE id = ?', [id]);
      if (teamResult.length === 0) throw createError(404, 'Equipe não encontrada.');

      const team = teamResult[0];
      const userRole = (await queryAsync('SELECT role FROM users WHERE id = ?', [userId]))[0]?.role;

      if (team.owner_id !== userId && userRole !== 'admin') {
        throw createError(403, 'Somente o dono da equipe ou um administrador podem deletar a equipe.');
      }

      await queryAsync('DELETE FROM teams WHERE id = ?', [id]);

      res.status(200).json({ message: 'Equipe deletada com sucesso.' });
    } catch (err) {
      next(err);
    }
  }
);

// Entrar em uma equipe
router.post(
  'join/team/:id',
  checkAuth,
  sanitizeIdParam,
  async (req: Request, res: Response, next: NextFunction) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return next(createError(422, { errors: errors.array() }));

    const { id } = req.params;
    const userId = (req as any).user.id;

    try {
      const teamResult = await queryAsync('SELECT * FROM teams WHERE id = ?', [id]);
      if (teamResult.length === 0) throw createError(404, 'Equipe não encontrada.');

      const team = teamResult[0];
      const members = JSON.parse(team.members);

      if (members.includes(userId)) {
        throw createError(400, 'Você já é membro dessa equipe.');
      }

      members.push(userId);
      await queryAsync('UPDATE teams SET members = ? WHERE id = ?', [JSON.stringify(members), id]);

      res.status(200).json({ message: 'Você entrou na equipe com sucesso!' });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
