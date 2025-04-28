import express, { Request, Response, NextFunction } from 'express';
import createError from 'http-errors';
import db from '../database/db';
import { body, validationResult } from 'express-validator';
import { checkAuth } from '../middlewares/checkAuth';
import { checkRole } from '../middlewares/checkRole';
import { isValidCPF } from '../helpers/cpfHelper';
import { sanitizeText } from '../helpers/sanitizeText';
import { convertToDatabaseFormat } from '../helpers/dateUtils';

const router = express.Router();

// Função de validação e sanitização para edição de contato
const validateAndSanitizeEditContact = [
  body('first_name')
    .optional()
    .isLength({ min: 1 })
    .withMessage('Nome não pode ser vazio.')
    .isAlpha('pt-BR', { ignore: ' ' })
    .withMessage('Nome deve conter apenas letras.')
    .customSanitizer((value) => sanitizeText(value)),

  body('last_name')
    .optional()
    .isLength({ min: 1 })
    .withMessage('Sobrenome não pode ser vazio.')
    .isAlpha('pt-BR', { ignore: ' ' })
    .withMessage('Sobrenome deve conter apenas letras.')
    .customSanitizer((value) => sanitizeText(value)),

  body('cpf')
    .optional()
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
    .optional()
    .custom((value) => {
      if (value) {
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
      }
      return true;
    }),

  body('gender')
    .optional()
    .isIn(['M', 'F'])
    .withMessage('Gênero deve ser "M" ou "F".'),

  body('phone')
    .optional()
    .isMobilePhone('pt-BR')
    .withMessage('Telefone inválido.')
    .customSanitizer((value) => sanitizeText(value)),

  body('email')
    .optional()
    .isEmail()
    .withMessage('Email inválido.')
    .normalizeEmail(),

  body('emergency_contact_name')
    .optional()
    .isLength({ min: 1 })
    .withMessage('Nome do contato de emergência não pode ser vazio.')
    .customSanitizer((value) => sanitizeText(value)),

  body('emergency_contact_phone')
    .optional()
    .isMobilePhone('pt-BR')
    .withMessage('Telefone do contato de emergência inválido.')
    .customSanitizer((value) => sanitizeText(value)),

  body('is_self')
    .optional()
    .isBoolean()
    .withMessage('is_self deve ser verdadeiro ou falso.')
    .toBoolean(),
];

// Rota para editar um contato
router.put(
  '/editcontact/:id',
  checkAuth, // O usuário precisa estar autenticado
  checkRole(['user', 'admin']), // Apenas 'user' ou 'admin' podem editar os contatos
  validateAndSanitizeEditContact,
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

    const contactId = req.params.id;
    const userId = (req as any).user.id;
    const isAdmin = (req as any).user.role === 'admin'; // Verifica se o usuário é admin
    const {
      first_name,
      last_name,
      cpf,
      birth_date,
      gender,
      phone,
      email,
      emergency_contact_name,
      emergency_contact_phone,
      is_self,
    } = req.body;

    // Verifica se tentou editar is_self sem permissão
    if (is_self !== undefined && !isAdmin) {
      return next(createError(403, 'Apenas administradores podem editar o campo "is_self".'));
    }

    try {
      // Se o usuário não for admin, ele só pode editar seu próprio contato
      let checkContactQuery = 'SELECT id, user_id FROM contacts WHERE id = ?';
      let queryParams = [contactId];

      if (!isAdmin) {
        checkContactQuery += ' AND user_id = ?';
        queryParams.push(userId);
      }

      const [checkContact]: any[] = await db.promise().query(checkContactQuery, queryParams);

      if (!checkContact || checkContact.length === 0) {
        return next(createError(404, 'Contato não encontrado ou você não tem permissão para editá-lo.'));
      }

      // Se foi enviado CPF novo, verificar se ele não existe em outro contato
      if (cpf) {
        let cpfCheckQuery = `
          SELECT id 
          FROM contacts 
          WHERE cpf = ? 
            AND id != ? 
            AND user_id = ?
        `;
        const queryParams: any[] = [cpf, contactId, userId];
      
        const [cpfCheck]: any[] = await db.promise().query(cpfCheckQuery, queryParams);
      
        if (cpfCheck && cpfCheck.length > 0) {
          return next(createError(409, 'Você já possui um contato com esse CPF.'));
        }
      }
      
      

      // Preparar campos para update
      const updates: string[] = [];
      const values: any[] = [];

      if (first_name) {
        updates.push('first_name = ?');
        values.push(first_name);
      }
      if (last_name) {
        updates.push('last_name = ?');
        values.push(last_name);
      }
      if (cpf) {
        updates.push('cpf = ?');
        values.push(cpf);
      }
      if (birth_date) {
        updates.push('birth_date = ?');
        values.push(convertToDatabaseFormat(birth_date));
      }
      if (gender) {
        updates.push('gender = ?');
        values.push(gender);
      }
      if (phone) {
        updates.push('phone = ?');
        values.push(phone);
      }
      if (email) {
        updates.push('email = ?');
        values.push(email);
      }
      if (emergency_contact_name) {
        updates.push('emergency_contact_name = ?');
        values.push(emergency_contact_name);
      }
      if (emergency_contact_phone) {
        updates.push('emergency_contact_phone = ?');
        values.push(emergency_contact_phone);
      }
      if (is_self !== undefined && isAdmin) {
        updates.push('is_self = ?');
        values.push(is_self);
      }

      if (updates.length === 0) {
        return next(createError(400, 'Nenhum dado para atualizar.'));
      }

      values.push(contactId); // Para o WHERE id = ?

      const updateQuery = `UPDATE contacts SET ${updates.join(', ')} WHERE id = ?`;

      await db.promise().query(updateQuery, values);

      console.log(`Contato ${contactId} atualizado pelo usuário ${userId}`);

      res.status(200).json({ message: 'Contato atualizado com sucesso.' });
    } catch (error) {
      console.error('Erro interno ao editar contato:', error);
      return next(createError(500, 'Erro interno ao editar contato.'));
    }
  }
);

export default router;
