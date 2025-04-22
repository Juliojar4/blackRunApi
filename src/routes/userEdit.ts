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

dotenv.config();

const router = express.Router();

// Função para validar CPF
const isValidCPF = (cpf: string): boolean => {
  // Remove caracteres não numéricos
  cpf = cpf.replace(/[^\d]+/g, '');

  // Verifica se o CPF possui 11 dígitos
  if (cpf.length !== 11) {
    return false;
  }

  // Verifica se todos os números são iguais, o que é um CPF inválido
  if (/^(\d)\1{10}$/.test(cpf)) {
    return false;
  }

  // Cálculo do primeiro dígito verificador
  let sum = 0;
  let weight = 10;
  for (let i = 0; i < 9; i++) {
    sum += parseInt(cpf.charAt(i)) * weight--;
  }
  let firstCheckDigit = 11 - (sum % 11);
  if (firstCheckDigit === 10 || firstCheckDigit === 11) {
    firstCheckDigit = 0;
  }

  // Cálculo do segundo dígito verificador
  sum = 0;
  weight = 11;
  for (let i = 0; i < 10; i++) {
    sum += parseInt(cpf.charAt(i)) * weight--;
  }
  let secondCheckDigit = 11 - (sum % 11);
  if (secondCheckDigit === 10 || secondCheckDigit === 11) {
    secondCheckDigit = 0;
  }

  // Compara os dígitos calculados com os fornecidos
  return firstCheckDigit === parseInt(cpf.charAt(9)) && secondCheckDigit === parseInt(cpf.charAt(10));
};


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
    .isLength({ min: 6, max: 20 })
    .withMessage('A senha deve ter entre 6 e 20 caracteres.')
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
];

// Rota para editar as informações do usuário
router.put(
  '/user/:id',
  checkAuth,
  checkRole(['admin', 'events_owner', 'user']),
  validateAndSanitizeUserEdit,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const errors = validationResult(req);

    // Se houver erros de validação, retornamos um erro com detalhes
    if (!errors.isEmpty()) {
      return next(
        createError(400, {
          message: 'Erro de validação',
          errors: errors.array(),
        })
      );
    }

        // Se houver erros de validação, retornamos um erro com detalhes
    if (!errors.isEmpty()) {
      return next(
        createError(400, {
          message: 'Erro de validação',
          errors: errors.array(),
        })
      );
    }

    const { cpf } = req.body;

    // Verifica se o CPF é válido
    if (cpf && !isValidCPF(cpf)) {
      return next(createError(400, 'CPF inválido.'));
    }

    const { id } = req.params;
    const userId = (req as any).user.id; // 'user' foi decodificado pelo middleware checkAuth
    const requesterRole = (req as any).user.role;

    // Verifica se o usuário tem permissão para editar a conta
    if (userId !== parseInt(id, 10) && requesterRole !== 'admin') {
      return next(createError(403, 'Você só pode editar a própria conta.'));
    }

    // Verifica se o usuário está tentando alterar a senha de outro usuário, o que é restrito
    if (req.body.password && userId !== parseInt(id, 10) && requesterRole !== 'admin') {
      return next(
        createError(403, 'Você não tem permissão para alterar a senha de outro usuário.')
      );
    }

    // Busca o usuário alvo
    db.query(
      'SELECT role FROM users WHERE id = ?',
      [id],
      async (err: QueryError | null, result: any[]) => {
        if (err) return next(createError(500, 'Erro ao verificar o cargo do usuário alvo'));
        if (result.length === 0) return next(createError(404, 'Usuário não encontrado'));

        const targetRole = result[0].role;

        // Regras de permissão
        if (userId != id && requesterRole === 'user') {
          return next(createError(403, 'Você só pode editar a própria conta.'));
        }

        if (userId != id && requesterRole === 'events_owner') {
          return next(createError(403, 'Você só pode editar a própria conta.'));
        }

        // Campos a serem atualizados
        const {
          first_name,
          last_name,
          email,
          password,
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
        } = req.body;

        // Se nenhum campo for enviado, retorna erro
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

        // Proibido alterar esses campos
        const camposProibidos = ['role', 'created_at', 'updated_at', 'updated_by'];
        for (const campo of camposProibidos) {
          if (req.body.hasOwnProperty(campo)) {
            return next(
              createError(400, `O campo '${campo}' não pode ser alterado por esta rota.`)
            );
          }
        }

        // Definindo os campos a serem atualizados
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

        const setValues = Object.entries(updateFields)
          .filter(([_, value]) => value !== undefined && value !== null)
          .map(([key]) => `${key} = ?`);

        const userValues = Object.entries(updateFields)
          .filter(([_, value]) => value !== undefined && value !== null)
          .map(([_, value]) => value);

        if (setValues.length === 0) {
          return next(createError(400, 'Nenhum campo válido fornecido para atualização.'));
        }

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
      }
    );
  }
);

// Exporta o router para que possa ser importado em outros arquivos
export default router;
