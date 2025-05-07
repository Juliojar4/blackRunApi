import express, { Request, Response, NextFunction } from 'express';
import createError from 'http-errors';
import bcrypt from 'bcrypt';
import db from '../database/db';
import { QueryError } from 'mysql2';
import dotenv from 'dotenv';

import { body, header, cookie, validationResult } from 'express-validator';
import sanitizeHtml from 'sanitize-html';

//middlewares
import { checkAuth } from '../middlewares/checkAuth';
import { checkRole } from '../middlewares/checkRole';

import { isValidCPF } from '../helpers/cpfHelper';

dotenv.config();

const router = express.Router();


// Função de sanitização e validação
const validateAndSanitizeUserEdit = [
  // Validação do ID do usuário (garante que seja composto apenas por números)
  (req: Request, res: Response, next: NextFunction) => {
    const { id } = req.params;
    // Verifica se o ID contém apenas números
    if (!/^\d+$/.test(id)) {
      return next(createError(400, 'ID do usuário deve conter apenas números.'));
    }
    req.params.id = id.trim(); // Sanitiza o ID, removendo quaisquer caracteres indesejados
    next();
  },

  // Validação e sanitização dos campos do corpo da requisição
  body('first_name')
    .optional()
    .isLength({ min: 3, max: 100 })
    .withMessage('Nome deve ter entre 3 e 100 caracteres.')
    .isAlpha('pt-BR', { ignore: ' ' })
    .withMessage('Nome deve conter apenas letras.')
    .customSanitizer((value) => sanitizeHtml(value)), // Sanitiza para evitar XSS

  body('last_name')
    .optional()
    .isLength({ min: 3, max: 100 })
    .withMessage('Sobrenome deve ter entre 3 e 100 caracteres.')
    .isAlpha('pt-BR', { ignore: ' ' })
    .withMessage('Sobrenome deve conter apenas letras.')
    .customSanitizer((value) => sanitizeHtml(value)), // Sanitiza para evitar XSS

  body('email').optional().isEmail().withMessage('Email inválido.').normalizeEmail(), // Normaliza o e-mail
  body('password')
    .optional()
    .isLength({ min: 8, max: 20 })
    .withMessage('A senha deve ter entre 8 e 20 caracteres.')
    .matches(/^(?=.*[A-Za-z])(?=.*\d)[A-Za-z\d]{6,20}$/)
    .withMessage('A senha deve conter letras e números.'),

  body('cpf')
    .optional()
    .isLength({ min: 11, max: 11 })
    .withMessage('CPF deve ter exatamente 11 dígitos.')
    .isNumeric()
    .withMessage('CPF deve conter apenas números.')
    .customSanitizer((value) => sanitizeHtml(value)), // Sanitiza para evitar XSS

  body('address')
    .optional()
    .trim()
    .customSanitizer((value) => sanitizeHtml(value)),

  body('house_number')
    .optional()
    .isNumeric()
    .withMessage('Número da casa deve ser um valor numérico.'),

  body('neighborhood')
    .optional()
    .trim()
    .customSanitizer((value) => sanitizeHtml(value)),

  body('postal_code').optional().isPostalCode('BR').withMessage('CEP inválido.'),

  body('city')
    .optional()
    .trim()
    .customSanitizer((value) => sanitizeHtml(value)),

  body('state')
    .optional()
    .trim()
    .customSanitizer((value) => sanitizeHtml(value)),

  body('country')
    .optional()
    .trim()
    .customSanitizer((value) => sanitizeHtml(value)),

  // Adicionando a validação do campo phone
  body('phone')
    .optional()
    .isNumeric()
    .withMessage('Telefone inválido.')
    .isLength({ min: 10, max: 12 })
    .withMessage('Telefone deve ter entre 10 e 12 dígitos.'), // Aceita 10, 11 ou 12 dígitos

  // Adicionando a validação do campo emergency_contact_phone com 10, 11 ou 12 dígitos
  body('emergency_contact_phone')
    .optional()
    .isNumeric()
    .withMessage('Telefone de contato de emergência inválido.')
    .isLength({ min: 10, max: 12 })
    .withMessage('Telefone de contato de emergência deve ter entre 10 e 12 dígitos.'),

  body('role')
  .optional()
  .isIn(['admin', 'events_owner', 'user'])
  .withMessage('Cargo (role) inválido. Os valores permitidos são: admin, events_owner, user.'),

];

// Rota para editar as informações do usuário
router.put(
  '/user/:id',
  checkAuth,
  checkRole(['admin', 'events_owner', 'user']),
  validateAndSanitizeUserEdit,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const errors = validationResult(req);

    if (!errors.isEmpty()) {
      return next(
        createError(400, {
          message: 'Erro de validação',
          errors: errors.array(),
        })
      );
    }

    const { cpf, role: requestedRoleChange } = req.body;
    const { id } = req.params;
    const userId = (req as any).user.id;
    const requesterRole = (req as any).user.role;

    if (userId !== parseInt(id, 10) && requesterRole !== 'admin') {
      return next(createError(403, 'Você só pode editar a própria conta.'));
    }

    if (req.body.password && userId !== parseInt(id, 10) && requesterRole !== 'admin') {
      return next(
        createError(403, 'Você não tem permissão para alterar a senha de outro usuário.')
      );
    }

    if (cpf && !isValidCPF(cpf)) {
      return next(createError(400, 'CPF inválido.'));
    }

    db.query(
      'SELECT role FROM users WHERE id = ?',
      [id],
      async (err: QueryError | null, result: any[]) => {
        if (err) return next(createError(500, 'Erro ao verificar o cargo do usuário alvo'));
        if (result.length === 0) return next(createError(404, 'Usuário não encontrado'));

        const targetRole = result[0].role;

        if (userId != id && requesterRole === 'user') {
          return next(createError(403, 'Você só pode editar a própria conta.'));
        }

        if (userId != id && requesterRole === 'events_owner') {
          return next(createError(403, 'Você só pode editar a própria conta.'));
        }

        // Lógica para alteração de 'role'
        if (requestedRoleChange !== undefined) {
          if (requesterRole !== 'admin') {
            return next(createError(403, 'Apenas administradores podem alterar o cargo (role) de um usuário.'));
          }

          if (parseInt(id, 10) === userId) {
            return next(createError(403, 'Um administrador não pode alterar seu próprio cargo.'));
          }

          const validRoles = ['admin', 'events_owner', 'user'];
          if (!validRoles.includes(requestedRoleChange)) {
            return next(createError(400, 'Cargo (role) inválido.'));
          }
        }

        const {
          first_name,
          last_name,
          email,
          password,
          address,
          house_number,
          neighborhood,
          postal_code,
          city,
          state,
          country,
          phone,
          emergency_contact_phone,
          emergency_contact_name,
          birth_date,
          gender,
          marketing_opt_in,
        } = req.body;

        if (Object.keys(req.body).length === 0) {
          return next(createError(400, 'Pelo menos um campo precisa ser enviado para a edição'));
        }

        const passwordRegex = /^(?=.*[A-Za-z])(?=.*\d)[A-Za-z\d]{6,20}$/;
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

        if (
          (first_name && (first_name.length < 3 || first_name.length > 100)) ||
          (last_name && (last_name.length < 3 || last_name.length > 100)) ||
          (password && !passwordRegex.test(password)) ||
          (email && !emailRegex.test(email))
        ) {
          return next(createError(400, 'Dados inválidos ou incompletos.'));
        }

        const hashedPassword = password ? bcrypt.hashSync(password, 10) : undefined;

        const camposProibidos = ['created_at', 'updated_at', 'updated_by'];
        for (const campo of camposProibidos) {
          if (req.body.hasOwnProperty(campo)) {
            return next(
              createError(400, `O campo '${campo}' não pode ser alterado por esta rota.`)
            );
          }
        }

        const updateFields: any = {
          first_name,
          last_name,
          password: hashedPassword,
          email,
          cpf,
          address,
          house_number,
          neighborhood,
          postal_code,
          city,
          state,
          country,
          phone,
          emergency_contact_phone,
          emergency_contact_name,
          birth_date,
          gender,
          marketing_opt_in,
          updated_by: userId,
        };

        if (requestedRoleChange !== undefined) {
          updateFields.role = requestedRoleChange;
        }

        const setValues = Object.entries(updateFields)
          .filter(([_, value]) => value !== undefined && value !== null)
          .map(([key]) => `${key} = ?`);

        const userValues = Object.entries(updateFields)
          .filter(([_, value]) => value !== undefined && value !== null)
          .map(([_, value]) => value);

        if (setValues.length === 0) {
          return next(createError(400, 'Nenhum campo válido fornecido para atualização.'));
        }

        const doUpdate = () => {
          userValues.push(id);
          const updateQuery = `
            UPDATE users SET 
            ${setValues.join(', ')}
            WHERE id = ?
          `;
          db.query(updateQuery, userValues, (err: QueryError | null, result: any) => {
            if (err) {
              console.error('Erro ao atualizar usuário:', err.message);
              return next(createError(500, 'Erro ao atualizar usuário'));
            }

            if (result.affectedRows === 0) {
              return next(createError(404, 'Usuário não encontrado'));
            }

            console.log('Usuário atualizado com sucesso:', id);
            res.status(200).json({ message: 'Usuário atualizado com sucesso', userId: id });
          });
        };

        if (cpf) {
          db.query(
            'SELECT COUNT(*) AS count FROM users WHERE cpf = ? AND id != ?',
            [cpf, id],
            (err: QueryError | null, result: any[]) => {
              if (err) {
                console.error('Erro ao verificar CPF:', err.message);
                return next(createError(500, 'Erro ao verificar CPF'));
              }

              if (result[0].count > 0) {
                return next(createError(400, 'O CPF informado já está em uso.'));
              }

              doUpdate();
            }
          );
        } else {
          doUpdate();
        }
      }
    );
  }
);


// Exporta o router para que possa ser importado em outros arquivos
export default router;
