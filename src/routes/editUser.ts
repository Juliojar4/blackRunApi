import express, { Request, Response, NextFunction } from 'express';
import createError from 'http-errors';
import bcrypt from 'bcrypt';
import db from '../database/db';
import dotenv from 'dotenv';

import { body, validationResult } from 'express-validator';
import { sanitizeText } from '../helpers/sanitizeText';

//middlewares
import { checkAuth } from '../middlewares/checkAuth';
import { checkRole } from '../middlewares/checkRole';

import { isValidCPF } from '../helpers/cpfHelper';

dotenv.config();

const router = express.Router();

// Função de sanitização e validação
const validateAndSanitizeUserEdit = [
  // Validação do ID do usuário
  (req: Request, res: Response, next: NextFunction) => {
    const { id } = req.params;
    if (!/^\d+$/.test(id)) {
      return next(createError(400, 'ID do usuário deve conter apenas números'));
    }
    req.params.id = id.trim();
    next();
  },

  // Validação e sanitização dos campos
  body('first_name')
    .optional()
    .isLength({ min: 3, max: 100 })
    .withMessage('Nome deve ter entre 3 e 100 caracteres')
    .isAlpha('pt-BR', { ignore: ' ' })
    .withMessage('Nome deve conter apenas letras')
    .customSanitizer((value) => sanitizeText(value)),

  body('last_name')
    .optional()
    .isLength({ min: 3, max: 100 })
    .withMessage('Sobrenome deve ter entre 3 e 100 caracteres')
    .isAlpha('pt-BR', { ignore: ' ' })
    .withMessage('Sobrenome deve conter apenas letras')
    .customSanitizer((value) => sanitizeText(value)),

  body('email')
    .optional()
    .isEmail()
    .withMessage('E-mail inválido')
    .normalizeEmail(),

  body('password')
    .optional()
    .isLength({ min: 8 })
    .withMessage('A senha deve ter pelo menos 8 caracteres')
    .matches(/[A-Z]/)
    .withMessage('A senha deve conter pelo menos uma letra maiúscula')
    .matches(/[a-z]/)
    .withMessage('A senha deve conter pelo menos uma letra minúscula')
    .matches(/[0-9]/)
    .withMessage('A senha deve conter pelo menos um número')
    .matches(/[@$!%*?&]/)
    .withMessage('A senha deve conter pelo menos um caractere especial'),

  body('cpf')
    .optional()
    .isLength({ min: 11, max: 11 })
    .withMessage('CPF deve ter exatamente 11 caracteres')
    .isNumeric()
    .withMessage('CPF deve conter apenas números')
    .custom((value) => {
      if (!isValidCPF(value)) {
        throw new Error('CPF inválido');
      }
      return true;
    }),

  body('address').optional().isString().withMessage('Endereço deve ser uma string'),
  body('house_number').optional().isNumeric().withMessage('Número da casa deve ser um número'),
  body('neighborhood').optional().isString().withMessage('Bairro deve ser uma string'),
  body('postal_code')
  .optional()
  .customSanitizer((value) => {
    // Remove tudo que não for número
    return typeof value === 'string' ? value.replace(/\D/g, '') : value;
  })
  .isLength({ min: 8, max: 8 })
  .withMessage('CEP deve conter exatamente 8 dígitos'),
  body('city').optional().isString().withMessage('Cidade deve ser uma string'),
  body('state')
  .optional()
  .isString()
  .isLength({ min: 2, max: 2 })
  .withMessage('Estado deve ter 2 caracteres')
  .isIn([
    'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO',
    'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI',
    'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO'
  ])
  .withMessage('Estado inválido')
  .trim(),
  body('country').optional().isString().withMessage('País deve ser uma string'),
  body('phone').optional().isMobilePhone('pt-BR').withMessage('Telefone inválido'),
  body('emergency_contact_phone').optional().isMobilePhone('pt-BR').withMessage('Telefone de emergência inválido'),
  body('emergency_contact_name').optional().isString().withMessage('Nome do contato de emergência deve ser uma string'),
  body('birth_date').optional().isDate().withMessage('Data de nascimento inválida'),
  body('gender').optional().isIn(['M', 'F']).withMessage('Gênero deve ser "M" ou "F"'),
  body('marketing_opt_in').optional().isBoolean().withMessage('A opção de marketing deve ser booleana'),
  
  body('role')
    .optional()
    .isIn(['admin', 'events_owner', 'user'])
    .withMessage('Cargo inválido. Valores permitidos: admin, events_owner, user'),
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
      const errorMessages = errors.array().map((error: any) => ({
        field: error.param || 'Campo desconhecido',
        message: error.msg || 'Erro desconhecido',
      }));

      const errorDetail = errorMessages.map((err) => `${err.message}`).join(', ');
      return next(createError(400, {
        message: `Erro de validação: ${errorDetail}`,
        errors: errorMessages,
      }));
    }

    const { cpf, role: requestedRoleChange } = req.body;
    const { id } = req.params;
    const userId = (req as any).user.id;
    const requesterRole = (req as any).user.role;

    // Verifica permissões
    if (userId !== parseInt(id, 10) && requesterRole !== 'admin') {
      return next(createError(403, 'Você só pode editar a própria conta'));
    }

    if (req.body.password && userId !== parseInt(id, 10) && requesterRole !== 'admin') {
      return next(createError(403, 'Você não tem permissão para alterar a senha de outro usuário'));
    }

    try {
      // Verifica se o usuário existe
      const [user]: any[] = await db.promise().query('SELECT role FROM users WHERE id = ?', [id]);
      if (user.length === 0) {
        return next(createError(404, 'Usuário não encontrado'));
      }

      const targetRole = user[0].role;

      // Verifica permissões específicas por role
      if (userId != id && requesterRole === 'user') {
        return next(createError(403, 'Você só pode editar a própria conta'));
      }

      if (userId != id && requesterRole === 'events_owner') {
        return next(createError(403, 'Você só pode editar a própria conta'));
      }

      // Verifica alteração de role
      if (requestedRoleChange !== undefined) {
        if (requesterRole !== 'admin') {
          return next(createError(403, 'Apenas administradores podem alterar o cargo de um usuário'));
        }

        if (parseInt(id, 10) === userId) {
          return next(createError(403, 'Um administrador não pode alterar seu próprio cargo'));
        }
      }

      // Verifica campos proibidos
      const camposProibidos = ['created_at', 'updated_at', 'updated_by'];
      for (const campo of camposProibidos) {
        if (req.body.hasOwnProperty(campo)) {
          return next(createError(400, `O campo '${campo}' não pode ser alterado por esta rota`));
        }
      }

      // Verifica CPF duplicado se estiver sendo alterado
      if (cpf) {
        const [existingCpf]: any[] = await db.promise().query(
          'SELECT id FROM users WHERE cpf = ? AND id != ?',
          [cpf, id]
        );
        if (existingCpf.length > 0) {
          return next(createError(409, 'O CPF informado já está em uso'));
        }
      }

      // Prepara os campos para atualização
      const {
        first_name, last_name, email, password,
        address, house_number, neighborhood, postal_code,
        city, state, country, phone, emergency_contact_phone,
        emergency_contact_name, birth_date, gender, marketing_opt_in
      } = req.body;

      const updateFields: any = {
        first_name,
        last_name,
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

      if (password) {
        updateFields.password = await bcrypt.hash(password, 12);
      }

      if (requestedRoleChange !== undefined) {
        updateFields.role = requestedRoleChange;
      }

      // Remove campos undefined/null
      Object.keys(updateFields).forEach(key => {
        if (updateFields[key] === undefined || updateFields[key] === null) {
          delete updateFields[key];
        }
      });

      if (Object.keys(updateFields).length === 0) {
        return next(createError(400, 'Nenhum campo válido fornecido para atualização'));
      }

      // Executa a atualização
      const setValues = Object.keys(updateFields).map(key => `${key} = ?`).join(', ');
      const values = Object.values(updateFields);
      values.push(id);

      const [result]: any = await db.promise().query(
        `UPDATE users SET ${setValues} WHERE id = ?`,
        values
      );

      if (result.affectedRows === 0) {
        return next(createError(404, 'Usuário não encontrado'));
      }

      res.status(200).json({ message: 'Usuário atualizado com sucesso', userId: id });
    } catch (error) {
      console.error('Erro ao atualizar usuário:', error);
      return next(createError(500, 'Erro interno ao atualizar usuário'));
    }
  }
);

export default router;