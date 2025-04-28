import express, { Request, Response, NextFunction } from 'express';
import createError from 'http-errors';
import db from '../database/db';
import { checkAuth } from '../middlewares/checkAuth';
import { checkRole } from '../middlewares/checkRole';
import { body, param, validationResult } from 'express-validator';
import { sanitizeText } from '../helpers/sanitizeText';
import { isValidPhone } from '../helpers/phoneHelper';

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
  body('name')
    .isString().withMessage('Nome da equipe deve ser uma string.')
    .trim()
    .customSanitizer(sanitizeText),

  body('manager_name')
    .optional()
    .isString().withMessage('Nome do responsável deve ser uma string.')
    .trim()
    .customSanitizer(sanitizeText),

  body('manager_email')
    .optional()
    .isEmail().withMessage('E-mail inválido.')
    .normalizeEmail(),

  body('manager_phone')
    .optional()
    .isString().withMessage('Telefone deve ser uma string.')
    .trim()
    .customSanitizer(sanitizeText)
    .custom((value) => {
      if (value && !isValidPhone(value)) {
        // Em vez de usar createError, apenas lançar a exceção com o erro 422
        throw new Error('Telefone inválido. Use o formato 11999999999 ou DDD + número fixo.');
      }
      return true;
    }),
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
    if (!errors.isEmpty()) {
      // Log detalhado do erro de validação
      console.error('Erro de validação: ', errors.array());
      return next(createError(422, { errors: errors.array() }));
    }

    const { name, manager_name, manager_email, manager_phone } = req.body;
    const userId = (req as any).user.id;

    try {
      // Verificar se já existe uma equipe com o mesmo nome
      const existingTeam = await queryAsync('SELECT * FROM teams WHERE name = ?', [name]);
      if (existingTeam.length > 0) {
        const errorMessage = `Já existe uma equipe com o nome "${name}".`;
        console.error(errorMessage); // Log do erro no console
        return next(createError(409, errorMessage)); // Conflito de nome
      }

      // Inserir nova equipe no banco de dados
      const newTeam = await queryAsync(
        'INSERT INTO teams (name, owner_id, manager_name, manager_email, manager_phone, members) VALUES (?, ?, ?, ?, ?, ?)',
        [name, userId, manager_name, manager_email, manager_phone, JSON.stringify([])]
      );

      // Resposta de sucesso
      res.status(201).json({
        message: 'Equipe criada com sucesso!',
        teamId: newTeam.insertId,
        teamName: name,
      });
    } catch (err) {
      // Log detalhado do erro no console
      console.error('Erro ao tentar criar equipe:', err);
      next(createError(500, 'Erro interno ao tentar criar a equipe.')); // Erro interno
    }
  }
);

// Editar equipe
router.put(
  '/edit/team/:id',
  checkAuth,
  checkRole(['admin']),
  [...sanitizeIdParam, ...sanitizeTeamFields],
  async (req: Request, res: Response, next: NextFunction) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      // Log detalhado do erro de validação
      console.error('Erro de validação: ', errors.array());
      return next(createError(422, { errors: errors.array() }));
    }

    const { id } = req.params;
    const { name, manager_name, manager_email, manager_phone } = req.body;
    const userId = (req as any).user.id;

    try {
      // Buscar a equipe no banco
      const teamResult = await queryAsync('SELECT * FROM teams WHERE id = ?', [id]);

      // Verificar se a equipe existe
      if (teamResult.length === 0) {
        const errorMessage = `Equipe com ID ${id} não encontrada.`;
        console.error(errorMessage); // Log do erro no console
        throw createError(404, errorMessage);
      }

      const team = teamResult[0];

      // Verificar se o usuário tem permissão (somente administradores podem editar)
      const userRole = (await queryAsync('SELECT role FROM users WHERE id = ?', [userId]))[0]?.role;
      if (userRole !== 'admin') {
        const errorMessage = `Usuário com ID ${userId} não tem permissão para editar a equipe. Papel: ${userRole}`;
        console.error(errorMessage); // Log do erro no console
        throw createError(403, errorMessage); // Acesso negado
      }

      // Atualizar a equipe no banco
      await queryAsync(
        'UPDATE teams SET name = ?, manager_name = ?, manager_email = ?, manager_phone = ?, updated_at = NOW() WHERE id = ?',
        [name, manager_name, manager_email, manager_phone, id]
      );

      // Resposta de sucesso
      res.status(200).json({
        message: 'Equipe atualizada com sucesso.',
        teamId: id,
        teamName: name,
      });
    } catch (err) {
      // Log detalhado do erro no console
      console.error('Erro ao tentar editar equipe:', err);
      next(err); // Passar o erro para o handler global
    }
  }
);



// Deletar equipe
router.delete(
  '/delete/team/:id',
  checkAuth,
  checkRole(['admin']),
  sanitizeIdParam,
  async (req: Request, res: Response, next: NextFunction) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      // Log detalhado do erro no console
      console.error('Erro de validação: ', errors.array());
      return next(createError(422, { errors: errors.array() }));
    }

    const { id } = req.params;
    const userId = (req as any).user.id;

    try {
      // Buscar a equipe no banco
      const teamResult = await queryAsync('SELECT * FROM teams WHERE id = ?', [id]);

      // Verificar se a equipe existe
      if (teamResult.length === 0) {
        const errorMessage = `Equipe com ID ${id} não encontrada.`;
        console.error(errorMessage); // Log do erro no console
        throw createError(404, errorMessage);
      }

      const team = teamResult[0];

      // Verificar se o usuário tem permissão (somente administradores podem deletar)
      const userRole = (await queryAsync('SELECT role FROM users WHERE id = ?', [userId]))[0]?.role;
      if (userRole !== 'admin') {
        const errorMessage = `Usuário com ID ${userId} não tem permissão para deletar a equipe. Papel: ${userRole}`;
        console.error(errorMessage); // Log do erro no console
        throw createError(403, errorMessage); // Acesso negado
      }

      // Deletar a equipe
      await queryAsync('DELETE FROM teams WHERE id = ?', [id]);

      // Resposta de sucesso
      res.status(200).json({
        message: 'Equipe deletada com sucesso.',
        teamId: id,
      });
    } catch (err) {
      // Log detalhado do erro no console
      console.error('Erro ao tentar deletar equipe:', err);
      next(err); // Passar o erro para o handler global
    }
  }
);



router.post(
  '/join/team/:id', 
  checkAuth,
  sanitizeIdParam,
  async (req: Request, res: Response, next: NextFunction) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return next(createError(422, { errors: errors.array() }));

    const { id } = req.params;
    const userId = (req as any).user.id;

    try {
      // Verifica se o usuário já está em alguma equipe
      const userTeamsResult = await queryAsync('SELECT * FROM teams WHERE members LIKE ?', [`%${userId}%`]);
      if (userTeamsResult.length > 0) {
        return next(createError(400, 'Você já está em uma equipe.'));
      }

      const teamResult = await queryAsync('SELECT * FROM teams WHERE id = ?', [id]);
      if (teamResult.length === 0) throw createError(404, 'Equipe não encontrada.');

      const team = teamResult[0];
      const members = JSON.parse(team.members);

      // Verifica se o usuário já é membro da equipe
      if (members.includes(userId)) {
        return next(createError(400, 'Você já é membro dessa equipe.'));
      }

      // Limita o número de membros da equipe (opcional)
      if (members.length >= 50) { // Limite de 50 membros, por exemplo
        return next(createError(400, 'Esta equipe atingiu o número máximo de membros.'));
      }

      // Adiciona o usuário como membro da equipe
      members.push(userId);
      const updateResult = await queryAsync('UPDATE teams SET members = ? WHERE id = ?', [JSON.stringify(members), id]);

      if (updateResult.affectedRows === 0) {
        return next(createError(500, 'Erro ao adicionar membro à equipe.'));
      }

      res.status(200).json({ message: 'Você entrou na equipe com sucesso!' });
    } catch (err) {
      next(err);
    }
  }
);

// Sair de uma equipe
router.delete(
  '/leave/team/:id', 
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

      // Verificar se o usuário é membro da equipe
      if (!members.includes(userId)) {
        throw createError(400, 'Você não é membro dessa equipe.');
      }

      // Remover o usuário da lista de membros
      const updatedMembers = members.filter((member: number) => member !== userId);
      await queryAsync('UPDATE teams SET members = ? WHERE id = ?', [JSON.stringify(updatedMembers), id]);

      res.status(200).json({ message: 'Você saiu da equipe com sucesso!' });
    } catch (err) {
      next(err);
    }
  }
);



export default router;
