import express, { Request, Response, NextFunction } from 'express';
import createError from 'http-errors';
import db from '../database/db';
import { body, validationResult } from 'express-validator';
import { checkAuth } from '../middlewares/checkAuth';
import { isValidCPF } from '../helpers/cpfHelper';
import { sanitizeText } from '../helpers/sanitizeText';
import { convertToDatabaseFormat } from '../helpers/dateUtils';

const router = express.Router();

// Função de validação e sanitização para criação de contato
const validateAndSanitizeNewContact = [
  body('first_name')
    .exists({ checkNull: true, checkFalsy: true })
    .withMessage('Nome é obrigatório.')
    .isAlpha('pt-BR', { ignore: ' ' })
    .withMessage('Nome deve conter apenas letras.')
    .customSanitizer((value) => sanitizeText(value)),

  body('last_name')
    .exists({ checkNull: true, checkFalsy: true })
    .withMessage('Sobrenome é obrigatório.')
    .isAlpha('pt-BR', { ignore: ' ' })
    .withMessage('Sobrenome deve conter apenas letras.')
    .customSanitizer((value) => sanitizeText(value)),

  body('cpf')
    .exists({ checkNull: true, checkFalsy: true })
    .withMessage('CPF é obrigatório.')
    .isLength({ min: 11, max: 11 })
    .withMessage('CPF deve ter exatamente 11 caracteres.')
    .isNumeric()
    .withMessage('CPF deve conter apenas números.')
    .custom((value) => {
      if (!isValidCPF(value)) {
        throw new Error('CPF inválido');
      }
      return true;
    })
    .customSanitizer((value) => sanitizeText(value)),

  body('birth_date')
    .exists({ checkNull: true, checkFalsy: true })
    .withMessage('Data de nascimento é obrigatória.')
    .custom((value) => {
      const regex = /^(\d{2})-(\d{2})-(\d{4})$/;
      const match = value.match(regex);

      if (!match) {
        throw new Error('Formato de data de nascimento inválido. Use dd-MM-yyyy.');
      }

      const day = parseInt(match[1], 10);
      const month = parseInt(match[2], 10) - 1; 
      const year = parseInt(match[3], 10);

      const date = new Date(year, month, day);

      if (date.getFullYear() !== year || date.getMonth() !== month || date.getDate() !== day) {
        throw new Error('Data de nascimento inválida.');
      }

      const today = new Date();
      const age = today.getFullYear() - year - (today.getMonth() < month || (today.getMonth() === month && today.getDate() < day) ? 1 : 0);

      if (age > 120) {
        throw new Error('Data de nascimento inválida: idade acima de 120 anos.');
      }
      if (age < 0) {
        throw new Error('Data de nascimento inválida: data no futuro.');
      }

      return true;
    }),

  body('gender')
    .exists({ checkNull: true, checkFalsy: true })
    .withMessage('Gênero é obrigatório.')
    .isIn(['M', 'F'])
    .withMessage('Gênero deve ser "M" ou "F".'),

  body('phone')
    .exists({ checkNull: true, checkFalsy: true })
    .withMessage('Telefone é obrigatório.')
    .isMobilePhone('pt-BR')
    .withMessage('Telefone inválido.')
    .customSanitizer((value) => sanitizeText(value)),

  body('email')
    .exists({ checkNull: true, checkFalsy: true })
    .withMessage('Email é obrigatório.')
    .isEmail()
    .withMessage('Email inválido.')
    .normalizeEmail(),

  body('emergency_contact_name')
    .exists({ checkNull: true, checkFalsy: true })
    .withMessage('Nome do contato de emergência é obrigatório.')
    .isLength({ min: 1 })
    .withMessage('Nome do contato de emergência não pode ser vazio.')
    .customSanitizer((value) => sanitizeText(value)),

  body('emergency_contact_phone')
    .exists({ checkNull: true, checkFalsy: true })
    .withMessage('Telefone do contato de emergência é obrigatório.')
    .isMobilePhone('pt-BR')
    .withMessage('Telefone do contato de emergência inválido.')
    .customSanitizer((value) => sanitizeText(value)),
  
];

router.post(
  '/newcontact',
  checkAuth, // Usuário deve estar autenticado
  validateAndSanitizeNewContact,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const errors = validationResult(req);

    if (!errors.isEmpty()) {
      const errorMessages = errors.array().map((error: any) => {
        const field = error.param || 'Campo desconhecido';
        const message = error.msg || 'Erro desconhecido';
        return {
          field: field,
          message: message,
        };
      });

      const errorDetail = errorMessages.map((err) => `${err.message}`).join(', ');

      return next(createError(400, {
        message: `Erro de validação: ${errorDetail}`,
        errors: errorMessages,
      }));
    }

    const { first_name, last_name, cpf, birth_date, gender, phone, email, emergency_contact_name, emergency_contact_phone, is_self } = req.body;
    const userId = (req as any).user.id;

    try {
      // Se for o próprio usuário (is_self = true), verificamos se já existe algum contato com o mesmo CPF
      if (is_self) {
        const checkCpfSelfQuery = 'SELECT id FROM contacts WHERE cpf = ? AND is_self = TRUE';
        const [existingSelf]: any[] = await db.promise().query(checkCpfSelfQuery, [cpf]);

        if (existingSelf && existingSelf.length > 0) {
          return next(createError(409, 'Esse CPF já foi registrado por outro usuario.'));
        }

        const checkUserSelfQuery = 'SELECT id FROM contacts WHERE user_id = ? AND is_self = TRUE';
        const [userSelf]: any[] = await db.promise().query(checkUserSelfQuery, [userId]);

        if (userSelf && userSelf.length > 0) {
          return next(createError(409, 'Você já possui um contato registrado como seu.'));
        }
      } else {
        // Verificando se o mesmo CPF já foi registrado como is_self = false para o mesmo usuário
        const checkExistingContactQuery = 'SELECT id FROM contacts WHERE cpf = ? AND user_id = ? AND is_self = FALSE';
        const [existingContact]: any[] = await db.promise().query(checkExistingContactQuery, [cpf, userId]);

        if (existingContact && existingContact.length > 0) {
          return next(createError(409, 'Você já possui um contato com esse CPF.'));
        }
      }

      // Convertendo a data de nascimento
      const formattedBirthDate = birth_date ? convertToDatabaseFormat(birth_date) : null;

      const insertQuery = `
        INSERT INTO contacts (
          user_id, is_self, first_name, last_name, cpf, birth_date, gender, phone, email, emergency_contact_name, emergency_contact_phone
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `;

      const values = [
        userId,
        is_self || false,
        first_name,
        last_name,
        cpf,
        formattedBirthDate,
        gender,
        phone || null,
        email || null,
        emergency_contact_name || null,
        emergency_contact_phone || null
      ];

      await db.promise().query(insertQuery, values);

      console.log(`Novo contato criado para o usuário ${userId}: ${first_name} ${last_name} - CPF: ${cpf}`);

      res.status(201).json({ message: 'Contato criado com sucesso.' });
    } catch (error) {
      console.error('Erro interno ao criar contato:', error);
      return next(createError(500, 'Erro interno ao criar contato.'));
    }
  }
);


export default router;
