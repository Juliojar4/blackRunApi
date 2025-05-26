import express, { Request, Response, NextFunction } from 'express';
import createError from 'http-errors';
import db from '../database/db';
import { body, validationResult } from 'express-validator';
import { isValidCPF } from '../helpers/cpfHelper';
import { sanitizeText } from '../helpers/sanitizeText';
import bcrypt from 'bcrypt';
import { checkAuthOptional } from '../middlewares/checkAuthOptional';

const router = express.Router();

// Função de validação e sanitização para criação de usuário
const validateAndSanitizeNewUser = [
  body('first_name')
    .exists({ checkNull: true, checkFalsy: true })
    .withMessage('Nome é obrigatório')
    .isAlpha('pt-BR', { ignore: ' ' })
    .withMessage('Nome deve conter apenas letras')
    .customSanitizer((value) => sanitizeText(value)),

  body('last_name')
    .exists({ checkNull: true, checkFalsy: true })
    .withMessage('Sobrenome é obrigatório')
    .isAlpha('pt-BR', { ignore: ' ' })
    .withMessage('Sobrenome deve conter apenas letras')
    .customSanitizer((value) => sanitizeText(value)),

  body('email')
    .exists({ checkNull: true, checkFalsy: true })
    .withMessage('E-mail é obrigatório')
    .isEmail()
    .withMessage('E-mail inválido')
    .normalizeEmail(),

  body('password')
    .exists({ checkNull: true, checkFalsy: true })
    .withMessage('Senha é obrigatória')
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
    
  body('role').optional().isIn(['user', 'admin', 'events_owner']).withMessage('Função inválida'),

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
];

router.post(
  '/newuser',
  checkAuthOptional,
  validateAndSanitizeNewUser,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    // Log incoming request data
    console.log('Request Body:', JSON.stringify(req.body, null, 2));
    console.log('Request Headers:', req.headers);

    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      const errorMessages = errors.array().map((error: any) => ({
        field: error.param,
        message: error.msg,
      }));

      // Log validation errors
      console.log('Validation Errors:', errorMessages);

      const errorDetail = errorMessages.map((err) => `${err.message}`).join(', ');
      return next(createError(400, {
        message: `Erro de validação: ${errorDetail}`,
        errors: errorMessages,
      }));
    }

    const {
      first_name, last_name, email, password, cpf, address, house_number,
      neighborhood, postal_code, city, state, country, phone,
      emergency_contact_phone, emergency_contact_name, birth_date, gender, marketing_opt_in, role
    } = req.body;

    try {
      // Se tentou definir um "role" customizado:
      if (role && role !== 'user') {
        const requester = (req as any).user;

        // Log role check
        console.log('Role Check - Requested Role:', role, 'Requester:', requester);

        if (!requester || requester.role !== 'admin') {
          return next(createError(403, 'Apenas administradores podem definir um cargo'));
        }
      }

      // Verifica CPF duplicado
      if (cpf) {
        const [existingUser]: any[] = await db.promise().query(
          'SELECT id FROM users WHERE cpf = ?',
          [cpf]
        );
        // Log CPF check
        console.log('CPF Check - CPF:', cpf, 'Existing User:', existingUser);
        if (existingUser.length > 0) {
          return next(createError(409, 'CPF já em uso'));
        }
      }

      // Verifica e-mail duplicado
      const [existingEmail]: any[] = await db.promise().query(
        'SELECT id FROM users WHERE email = ?',
        [email]
      );
      // Log email check
      console.log('Email Check - Email:', email, 'Existing Email:', existingEmail);
      if (existingEmail.length > 0) {
        return next(createError(409, 'Email já em uso'));
      }

      const hashedPassword = await bcrypt.hash(password, 12);

      const insertQuery = `
        INSERT INTO users (
          first_name, last_name, email, password, cpf, address, house_number,
          neighborhood, postal_code, city, state, country, phone,
          emergency_contact_phone, emergency_contact_name, birth_date,
          gender, marketing_opt_in, role
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `;

      const values = [
        first_name,
        last_name,
        email,
        hashedPassword,
        cpf || null,
        address || null,
        house_number || null,
        neighborhood || null,
        postal_code || null,
        city || null,
        state || null,
        country || null,
        phone || null,
        emergency_contact_phone || null,
        emergency_contact_name || null,
        birth_date || null,
        gender || null,
        marketing_opt_in !== undefined ? marketing_opt_in : null,
        role && (req as any).user?.role === 'admin' ? role : 'user'
      ];

      // Log query and values
      console.log('Database Query:', insertQuery);
      console.log('Query Values:', values);

      await db.promise().query(insertQuery, values);

      // Log successful user creation
      console.log('User Created Successfully - Email:', email);

      res.status(201).json({ message: 'Usuário criado com sucesso' });
    } catch (error) {
      console.error('Erro interno ao criar usuário:', error);
      return next(createError(500, 'Erro interno ao criar usuário'));
    }
  }
);

export default router;
