import express, { Request, Response, NextFunction } from 'express';
import createError from 'http-errors';
import axios from 'axios';
import db from '../database/db';
import { body, param, validationResult } from 'express-validator';
import { checkAuthOptional } from '../middlewares/checkAuthOptional';

const router = express.Router();

// Validação e sanitização para o parâmetro :cep
const validateCepParam = [
  param('cep')
    .exists({ checkNull: true, checkFalsy: true })
    .withMessage('CEP é obrigatório')
    .isLength({ min: 8, max: 8 })
    .withMessage('CEP deve conter exatamente 8 dígitos')
    .isNumeric()
    .withMessage('CEP deve conter apenas números')
    .customSanitizer((value) => value.replace(/\D/g, '')), // Remove não-dígitos
];

// Validação e sanitização para o corpo da requisição POST
const validateAndSanitizeCep = [
  body('cep')
    .exists({ checkNull: true, checkFalsy: true })
    .withMessage('CEP é obrigatório')
    .isLength({ min: 8, max: 8 })
    .withMessage('CEP deve conter exatamente 8 dígitos')
    .isNumeric()
    .withMessage('CEP deve conter apenas números')
    .customSanitizer((value) => value.replace(/\D/g, '')),

  body('logradouro')
    .exists({ checkNull: true, checkFalsy: true })
    .withMessage('Logradouro é obrigatório')
    .isString()
    .withMessage('Logradouro deve ser uma string')
    .trim(),

  body('bairro')
    .optional()
    .isString()
    .withMessage('Bairro deve ser uma string')
    .trim(),

  body('localidade')
    .exists({ checkNull: true, checkFalsy: true })
    .withMessage('Localidade é obrigatória')
    .isString()
    .withMessage('Localidade deve ser uma string')
    .trim(),

  body('uf')
    .exists({ checkNull: true, checkFalsy: true })
    .withMessage('UF é obrigatória')
    .isLength({ min: 2, max: 2 })
    .withMessage('UF deve ter 2 caracteres')
    .isIn([
      'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO',
      'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI',
      'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO'
    ])
    .withMessage('UF inválida'),

  body('ibge')
    .optional()
    .isString()
    .withMessage('IBGE deve ser uma string')
    .trim(),

  body('gia')
    .optional()
    .isString()
    .withMessage('GIA deve ser uma string')
    .trim(),

  body('ddd')
    .optional()
    .isString()
    .withMessage('DDD deve ser uma string')
    .trim(),

  body('siafi')
    .optional()
    .isString()
    .withMessage('SIAFI deve ser uma string')
    .trim(),
];

// Rota GET para consultar CEP
router.get(
  '/cep/:cep',
  checkAuthOptional,
  validateCepParam,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      const errorMessages = errors.array().map((error: any) => ({
        field: error.param,
        message: error.msg,
      }));

      const errorDetail = errorMessages.map((err) => `${err.message}`).join(', ');
      console.log(`[CEP Service] Validação falhou para CEP ${req.params.cep}: ${errorDetail}`);
      return next(createError(400, {
        message: `Erro de validação: ${errorDetail}`,
        errors: errorMessages,
      }));
    }

    const { cep } = req.params;

    try {
      // 1. Verificar no banco de dados local
      console.log(`[CEP Service] Verificando CEP ${cep} no banco de dados`);
      const [rows]: any[] = await db.promise().query(
        'SELECT * FROM ceps WHERE cep = ?',
        [cep]
      );

      if (rows.length > 0) {
        console.log(`[CEP Service] CEP ${cep} encontrado no banco de dados`);
        res.json(rows[0]);
        return;
      }

      console.log(`[CEP Service] CEP ${cep} não encontrado no banco, consultando ViaCEP`);

      // 2. CEP não encontrado, consultar ViaCEP
      const viaCepUrl = `https://viacep.com.br/ws/${cep}/json/`;
      console.log(`[CEP Service] Consultando ViaCEP: ${viaCepUrl}`);
      const viaCepResponse = await axios.get(viaCepUrl);

      if (viaCepResponse.data.erro) {
        console.log(`[CEP Service] CEP ${cep} não encontrado no ViaCEP`);
        return next(createError(404, 'CEP não encontrado no ViaCEP'));
      }

      const viaCepData = viaCepResponse.data;
      console.log(`[CEP Service] Dados retornados pelo ViaCEP para CEP ${cep}:`);

      // 3. Verificar se o CEP já existe antes de salvar
      console.log(`[CEP Service] Verificando se CEP ${cep} já existe antes de salvar`);
      const [existing]: any[] = await db.promise().query(
        'SELECT cep FROM ceps WHERE cep = ?',
        [cep]
      );

      if (existing.length > 0) {
        console.log(`[CEP Service] CEP ${cep} já existe no banco, não será salvo novamente`);
      } else {
        // Salvar os dados do ViaCEP no banco
        const {
          cep: viaCep,
          logradouro,
          bairro,
          localidade,
          uf,
          ibge,
          gia,
          ddd,
          siafi,
        } = viaCepData;

        const insertQuery = `
          INSERT INTO ceps (
            cep, logradouro, bairro, localidade, uf, ibge, gia, ddd, siafi
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `;

        const values = [
          viaCep.replace(/\D/g, ''), // Garantir que o CEP seja apenas números
          logradouro || '',
          bairro || null,
          localidade,
          uf,
          ibge || null,
          gia || null,
          ddd || null,
          siafi || null,
        ];

        try {
          await db.promise().query(insertQuery, values);
          console.log(`[CEP Service] CEP ${cep} salvo com sucesso no banco de dados`);
        } catch (dbError) {
          console.error(`[CEP Service] Erro ao salvar CEP ${cep} no banco:`, dbError);
          // Continuar e retornar os dados do ViaCEP mesmo se o salvamento falhar
        }
      }

      // 4. Enviar os dados do ViaCEP para o frontend
      console.log(`[CEP Service] Enviando dados do CEP ${cep} para o frontend`);
      res.json(viaCepData);
    } catch (error) {
      console.error(`[CEP Service] Erro ao consultar CEP ${cep}:`, error);
      if (axios.isAxiosError(error) && error.response?.status === 400) {
        console.log(`[CEP Service] CEP ${cep} é inválido segundo ViaCEP`);
        return next(createError(400, 'CEP inválido'));
      }
      return next(createError(500, 'Erro interno ao consultar CEP'));
    }
  }
);

// Rota POST para salvar CEP (mantida para inserções manuais)
router.post(
  '/api/cep',
  checkAuthOptional,
  validateAndSanitizeCep,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      const errorMessages = errors.array().map((error: any) => ({
        field: error.param,
        message: error.msg,
      }));

      const errorDetail = errorMessages.map((err) => `${err.message}`).join(', ');
      console.log(`[CEP Service] Validação falhou para POST /api/cep: ${errorDetail}`);
      return next(createError(400, {
        message: `Erro de validação: ${errorDetail}`,
        errors: errorMessages,
      }));
    }

    const {
      cep,
      logradouro,
      bairro,
      localidade,
      uf,
      ibge,
      gia,
      ddd,
      siafi,
    } = req.body;

    try {
      // Verificar se o CEP já existe
      console.log(`[CEP Service] Verificando se CEP ${cep} já existe para POST /api/cep`);
      const [existing]: any[] = await db.promise().query(
        'SELECT cep FROM ceps WHERE cep = ?',
        [cep]
      );

      if (existing.length > 0) {
        console.log(`[CEP Service] CEP ${cep} já existe, não será salvo novamente`);
        return next(createError(409, 'CEP já existe'));
      }

      const insertQuery = `
        INSERT INTO ceps (
          cep, logradouro, bairro, localidade, uf, ibge, gia, ddd, siafi
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `;

      const values = [
        cep,
        logradouro,
        bairro || null,
        localidade,
        uf,
        ibge || null,
        gia || null,
        ddd || null,
        siafi || null,
      ];

      await db.promise().query(insertQuery, values);
      console.log(`[CEP Service] CEP ${cep} salvo com sucesso via POST /api/cep`);

      res.status(201).json({ message: 'CEP salvo com sucesso' });
    } catch (error) {
      console.error(`[CEP Service] Erro ao salvar CEP ${cep} via POST /api/cep:`, error);
      return next(createError(500, 'Erro interno ao salvar CEP'));
    }
  }
);

export default router;