import express, { Request, Response, NextFunction } from "express";
import createError from 'http-errors';
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import db from "../database/db";
import { QueryError } from "mysql2";
import dotenv from 'dotenv';
import rateLimit from 'express-rate-limit';

import nodemailer from "nodemailer";


import { body, validationResult } from 'express-validator';

//middlewares
import { checkAuth } from './../middlewares/checkAuth'; 
import { checkRole } from './../middlewares/checkRole'; 

//helpers
import { formatDate } from './../helpers/dateUtils'; 

//importar rotas 
import loginRoute from './login'; 
import logoutRoute from './logout'; 
import newuserRoute from './newuser'; 

dotenv.config();

const router = express.Router();
const JWT_SECRET = process.env.JWT_SECRET || "blackrun";




// Usando as rotas
router.use('/', loginRoute);
router.use('/', logoutRoute);
router.use('/', newuserRoute);



// Middleware de validação e sanitização
const validateAndSanitizeUserEdit = [
  // Validação do ID do usuário (garante que seja composto apenas por números)
  (req: Request, res: Response, next: NextFunction) => {
    const { id } = req.params;

    // Verifica se o ID contém apenas números
    if (!/^\d+$/.test(id)) {
      return next(createError(400, 'ID do usuário deve conter apenas números.'));
    }

    // Sanitiza o ID, removendo quaisquer caracteres indesejados
    req.params.id = id.trim();  // Aqui você sanitiza o id se necessário

    next();
  },

  // Validação e sanitização dos campos do corpo da requisição
  body('first_name')
    .optional()
    .trim()
    .isLength({ min: 3, max: 100 }).withMessage('Nome deve ter entre 3 e 100 caracteres.')
    .escape(),

  body('last_name')
    .optional()
    .trim()
    .isLength({ min: 3, max: 100 }).withMessage('Sobrenome deve ter entre 3 e 100 caracteres.')
    .escape(),

  body('email')
    .optional()
    .isEmail().withMessage('Email inválido.')
    .normalizeEmail(),

  body('password')
    .optional()
    .isLength({ min: 6, max: 20 }).withMessage('A senha deve ter entre 6 e 20 caracteres.')
    .matches(/^(?=.*[A-Za-z])(?=.*\d)[A-Za-z\d]{6,20}$/).withMessage('A senha deve conter letras e números.'),

  body('address')
    .optional()
    .trim()
    .escape(),

  body('house_number')
    .optional()
    .isNumeric().withMessage('Número da casa deve ser um valor numérico.'),

  body('neighborhood')
    .optional()
    .trim()
    .escape(),

  body('postal_code')
    .optional()
    .isPostalCode('BR').withMessage('CEP inválido.'),

  body('city')
    .optional()
    .trim()
    .escape(),

  body('state')
    .optional()
    .trim()
    .escape(),

  body('country')
    .optional()
    .trim()
    .escape(),

  // Adicionando a validação do campo phone
  body('phone')
    .optional()
    .isNumeric().withMessage('Telefone inválido.'),

  // Adicionando a validação do campo emergency_contact_phone
  body('emergency_contact_phone')
    .optional()
    .isNumeric().withMessage('Telefone de contato de emergência inválido.')
];

// Rota para editar as informações do usuário
router.put("/user/:id", checkAuth, checkRole(["admin", "events_owner", "user"]), validateAndSanitizeUserEdit, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  const errors = validationResult(req);

  // Se houver erros de validação, retornamos um erro com detalhes
  if (!errors.isEmpty()) {
    return next(createError(400, {
      message: "Erro de validação",
      errors: errors.array()
    }));
  }

  const { id } = req.params;
  const userId = (req as any).user.id; // 'user' foi decodificado pelo middleware checkAuth
  const requesterRole = (req as any).user.role;

  // Verifica se o usuário tem permissão para editar a conta
  if (userId !== parseInt(id, 10) && requesterRole !== "admin") {
    return next(createError(403, "Você só pode editar a própria conta."));
  }

  // Verifica se o usuário está tentando alterar a senha de outro usuário, o que é restrito
  if (req.body.password && userId !== parseInt(id, 10) && requesterRole !== "admin") {
    return next(createError(403, "Você não tem permissão para alterar a senha de outro usuário."));
  }

  // Busca o usuário alvo
  db.query("SELECT role FROM users WHERE id = ?", [id], async (err: QueryError | null, result: any[]) => {
    if (err) return next(createError(500, "Erro ao verificar o cargo do usuário alvo"));
    if (result.length === 0) return next(createError(404, "Usuário não encontrado"));

    const targetRole = result[0].role;

    // Regras de permissão
    if (userId != id && requesterRole === "user") {
      return next(createError(403, "Você só pode editar a própria conta."));
    }

    if (userId != id && requesterRole === "events_owner") {
      return next(createError(403, "Você só pode editar a própria conta."));
    }

    // Campos a serem atualizados
    const {
      first_name, last_name, email, password, address,
      house_number, neighborhood, postal_code, city,
      state, country, phone, emergency_contact_phone,
      emergency_contact_name, birth_date, gender, marketing_opt_in
    } = req.body;

    // Se nenhum campo for enviado, retorna erro
    if (Object.keys(req.body).length === 0) {
      return next(createError(400, "Pelo menos um campo precisa ser enviado para a edição"));
    }

    const passwordRegex = /^(?=.*[A-Za-z])(?=.*\d)[A-Za-z\d]{6,20}$/;
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (
      first_name && (first_name.length < 3 || first_name.length > 100) ||
      last_name && (last_name.length < 3 || last_name.length > 100) ||
      password && !passwordRegex.test(password) ||
      email && !emailRegex.test(email)
    ) {
      return next(createError(400, "Dados inválidos ou incompletos."));
    }

    const hashedPassword = password ? bcrypt.hashSync(password, 10) : undefined;

    // Proibido alterar esses campos
    const camposProibidos = ['role', 'created_at', 'updated_at', 'updated_by'];
    for (const campo of camposProibidos) {
      if (req.body.hasOwnProperty(campo)) {
        return next(createError(400, `O campo '${campo}' não pode ser alterado por esta rota.`));
      }
    }

    // Definindo os campos a serem atualizados
    const updateFields: any = {
      first_name,
      last_name,
      password: hashedPassword,
      email,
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
      updated_by: userId
    };

    const setValues = Object.entries(updateFields)
      .filter(([_, value]) => value !== undefined && value !== null)
      .map(([key]) => `${key} = ?`);

    const userValues = Object.entries(updateFields)
      .filter(([_, value]) => value !== undefined && value !== null)
      .map(([_, value]) => value);

    if (setValues.length === 0) {
      return next(createError(400, "Nenhum campo válido fornecido para atualização."));
    }

    userValues.push(id);

    const updateQuery = `
      UPDATE users SET 
      ${setValues.join(", ")}
      WHERE id = ?
    `;

    db.query(updateQuery, userValues, (err: QueryError | null, result: any) => {
      if (err) {
        console.error("Erro ao atualizar usuário:", err.message);
        return next(createError(500, "Erro ao atualizar usuário"));
      }

      if (result.affectedRows === 0) {
        return next(createError(404, "Usuário não encontrado"));
      }

      console.log("Usuário atualizado com sucesso:", id);
      res.status(200).json({ message: "Usuário atualizado com sucesso", userId: id });
    });
  });
});


const sanitizeAndValidateUserRole = (id: string, role: string, requesterRole: string, allowedRoles: string[]): { userId: number, sanitizedRole: string, error?: string } => {
  // Sanitização do ID do usuário
  const userId = parseInt(id, 10);
  if (isNaN(userId) || userId <= 0) {
      return { userId: -1, sanitizedRole: "", error: "ID de usuário inválido." };
  }

  // Sanitização e validação do role
  const sanitizedRole = role.trim().toLowerCase();
  if (!allowedRoles.includes(sanitizedRole)) {
      return { userId: -1, sanitizedRole: "", error: "Role inválido." };
  }

  // Impedir que "user" e "events_owner" alterem cargos
  if (requesterRole === "user" || requesterRole === "events_owner") {
      return { userId: -1, sanitizedRole: "", error: "Você não tem permissão para alterar cargos." };
  }

  return { userId, sanitizedRole };
};

router.put("/user/role/:id", checkAuth, checkRole(["admin", "events_owner"]), async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  const { id } = req.params;
  const { role } = req.body;
  const requesterRole = (req as any).user.role;
  const requesterId = (req as any).user.id;

  const allowedRoles = ["admin", "events_owner", "user"];

  // Sanitizar e validar os dados de entrada
  const { userId, sanitizedRole, error } = sanitizeAndValidateUserRole(id, role, requesterRole, allowedRoles);

  if (error) {
      return next(createError(400, error));
  }

  // Buscar o cargo atual do usuário alvo de forma segura
  db.query("SELECT role FROM users WHERE id = ?", [userId], (err: QueryError | null, result: any) => {
      if (err) return next(createError(500, "Erro ao consultar usuário"));
      if (result.length === 0) return next(createError(404, "Usuário não encontrado"));

      const targetRole = result[0].role;

      // Atualizar o cargo do usuário de forma segura
      const updateQuery = `
          UPDATE users SET 
          role = ?, 
          updated_by = ?
          WHERE id = ?
      `;

      db.query(updateQuery, [sanitizedRole, requesterId, userId], (err: QueryError | null, result: any) => {
          if (err) return next(createError(500, "Erro ao atualizar role do usuário"));
          if (result.affectedRows === 0) return next(createError(404, "Usuário não encontrado"));

          console.log(`Role do usuário ${userId} atualizado para '${sanitizedRole}' por ${requesterRole} (${requesterId})`);
          res.status(200).json({ message: "Role do usuário atualizado com sucesso", userId });
      });
  });
});

//apagar conta
router.delete("/user/delete/:id", checkAuth, checkRole(["admin", "events_owner", "user"]), async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const { id } = req.params;
    const requesterRole = (req as any).user.role;
    const requesterId = (req as any).user.id;

    const roleHierarchy: { [key: string]: number } = {
        "admin": 3,
        "events_owner": 2,
        "user": 1
    };

    // Busca o role do usuário que será deletado
    db.query("SELECT role FROM users WHERE id = ?", [id], (err: QueryError | null, result: any[]) => {
        if (err) return next(createError(500, "Erro ao buscar usuário"));
        if (result.length === 0) return next(createError(404, "Usuário não encontrado"));

        const targetRole = result[0].role;

        // Verificações de permissão
        if (requesterRole === "user" && requesterId != id) {
            return next(createError(403, "Você só pode deletar a própria conta."));
        }

        if (requesterRole === "events_owner" && requesterId != id) {
            return next(createError(403, "Você só pode deletar a própria conta."));
        }

        // Admin pode deletar qualquer um
        // Executar a exclusão
        db.query("DELETE FROM users WHERE id = ?", [id], (err: QueryError | null, result: any) => {
            if (err) return next(createError(500, "Erro ao deletar usuário"));

            if (result.affectedRows === 0) {
                return next(createError(404, "Usuário não encontrado ou já deletado"));
            }

            console.log(`Usuário com ID ${id} deletado por ${requesterRole} (${requesterId})`);
            res.status(200).json({ message: "Usuário deletado com sucesso", userId: id });
        });
    });
});

// Middleware de validação e sanitização dos dados do evento
const validateAndSanitizeEventData = [
  // Validação e sanitização para as datas com o formato "YYYY-MM-DD HH:mm:ss"
  body('eventstart_datetime')
    .notEmpty().withMessage('Data de início do evento é obrigatória.')
    .isString().trim()
    .matches(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/).withMessage('Data de início do evento deve estar no formato "YYYY-MM-DD HH:mm:ss".')
    .customSanitizer(value => value.replace(/[<>]/g, '')),

  body('eventend_datetime')
    .notEmpty().withMessage('Data de término do evento é obrigatória.')
    .isString().trim()
    .matches(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/).withMessage('Data de término do evento deve estar no formato "YYYY-MM-DD HH:mm:ss".')
    .customSanitizer(value => value.replace(/[<>]/g, '')),

  body('opening_datetime')
    .optional()
    .isString().trim()
    .matches(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/).withMessage('Data de abertura deve estar no formato "YYYY-MM-DD HH:mm:ss".')
    .customSanitizer(value => value.replace(/[<>]/g, '')),

  body('closing_datetime')
    .optional()
    .isString().trim()
    .matches(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/).withMessage('Data de fechamento deve estar no formato "YYYY-MM-DD HH:mm:ss".')
    .customSanitizer(value => value.replace(/[<>]/g, '')),

  // Sanitização e validação para o telefone
  body('organizer_phone')
    .optional()
    .isString().trim()
    .customSanitizer(value => value.replace(/\D/g, ''))
    .withMessage('Telefone do organizador inválido. Apenas números são permitidos.'),

  // Sanitização e validação para URL
  body('highlight_image')
    .optional()
    .isString().trim()
    .customSanitizer(value => value.replace(/[<>]/g, '')),

  body('organizer_site')
    .optional()
    .isURL().trim()
    .withMessage('URL do site do organizador inválida.')
    .customSanitizer(value => value.replace(/[<>]/g, '')),

  // Validação e sanitização de ads (agora um objeto)
  body('ads')
    .optional()
    .isObject().withMessage('O campo ads deve ser um objeto.')
    .custom(value => {
      if (value && typeof value === 'object') {
        const keys = Object.keys(value);
        keys.forEach(key => {
          if (!value[key].match(/^https?:\/\/[^\s$.?#].[^\s]*$/)) {
            throw new Error(`URL do anúncio '${key}' inválida.`);
          }
        });
      }
      return true;
    }),

  // Validação e sanitização de results (agora um objeto)
  body('results')
    .optional()
    .isObject().withMessage('O campo results deve ser um objeto.')
    .custom(value => {
      if (value && typeof value === 'object') {
        if (value.pdf && !value.pdf.match(/^https?:\/\/[^\s$.?#].[^\s]*$/)) {
          throw new Error('URL do PDF no campo results inválida.');
        }
      }
      return true;
    }),

  // Outros campos
  body('title')
    .notEmpty().withMessage('Título é obrigatório.')
    .isString().trim().escape(),

  body('description')
    .optional()
    .isString().trim().escape(),

  body('location_name')
    .optional()
    .isString().trim().escape(),

  body('address')
    .optional()
    .isString().trim().escape(),

  body('address_number')
    .optional()
    .isString().trim().escape(),

  body('address_neighborhood')
    .optional()
    .isString().trim().escape(),

  body('city')
    .optional()
    .isString().trim().escape(),

  body('state')
    .optional()
    .isString().trim().escape(),

  body('country')
    .optional()
    .isString().trim().escape(),

  body('organizer_name')
    .optional()
    .isString().trim().escape(),

  body('general_info')
    .optional()
    .isString().trim().escape(),

  body('rules')
    .optional()
    .isString().trim().escape(),

  body('general_notice')
    .optional()
    .isString().trim().escape(),

  body('important_notice')
    .optional()
    .isString().trim().escape(),

  body('maximum_capacity')
    .optional()
    .isInt({ min: 1 }).withMessage('Capacidade máxima deve ser um número inteiro positivo.')
];

// Rota para criar um novo evento
router.post("/newevent", checkAuth, checkRole(["admin", "events_owner"]), validateAndSanitizeEventData, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  const errors = validationResult(req);

  // Verifica se há erros de validação
  if (!errors.isEmpty()) {
    console.log("Erros de validação:", errors.array());
    return next(createError(400, {
      message: "Erro de validação",
      errors: errors.array()
    }));
  }

  const {
    title,
    description,
    highlight_image,
    eventstart_datetime,
    eventend_datetime,
    opening_datetime,
    closing_datetime,
    location_name,
    address,
    address_number,
    address_neighborhood,
    city,
    state,
    country,
    organizer_name,
    organizer_site,
    organizer_phone,
    general_info,
    official_photos,
    rules,
    general_notice,
    important_notice,
    hide_price,
    status,
    visibility,
    sponsors,
    ads,
    results,
    variations,
    tags,
    maximum_capacity
  } = req.body;

  // Verifica campos obrigatórios
  if (!title || !eventstart_datetime || !eventend_datetime || !variations || variations.length === 0) {
    return next(createError(400, "Preencha os campos obrigatórios: título, datas e ao menos uma variação do evento."));
  }

  const userId = (req as any).user.id;

  const eventQuery = `
    INSERT INTO events (
      title, description, highlight_image,
      eventstart_datetime, eventend_datetime, 
      opening_datetime, closing_datetime,
      location_name,
      address, address_number, address_neighborhood,
      city, state, country,
      organizer_name, organizer_site, organizer_phone,
      general_info, official_photos, rules,
      general_notice, important_notice,
      hide_price, status, visibility,
      sponsors, ads, results,
      maximum_capacity,
      owner_event, updated_by,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())
  `;

  const eventValues = [
    title,
    description || "",
    highlight_image || null,
    eventstart_datetime,
    eventend_datetime,
    opening_datetime || null,
    closing_datetime || null,
    location_name || "",
    address || "",
    address_number || "",
    address_neighborhood || "",
    city || "",
    state || "",
    country || "",
    organizer_name || "",
    organizer_site || "",
    organizer_phone || "",
    general_info || "",
    JSON.stringify(official_photos || []),
    rules || "",
    general_notice || "",
    important_notice || "",
    hide_price ? 1 : 0,
    status || "rascunho",
    visibility || "publico",
    JSON.stringify(sponsors || []),
    JSON.stringify(ads || {}),
    JSON.stringify(results || {}),
    maximum_capacity || null,
    userId,
    userId
  ];

  try {
    // Usando Promises no db.query
    const eventResult = await db.promise().query(eventQuery, eventValues);

    // A resposta é um array, então acessamos o primeiro elemento e pegamos o `insertId`
    const eventId = (eventResult[0] as any).insertId;

    console.log("Evento inserido com ID:", eventId);

    // Inserção de variações
    if (variations.length > 0) {
      const variationQueries = variations.map((variation: any) => {
        const { title, price, route_description, official_photo, tickets_available } = variation;
        const modQuery = `
          INSERT INTO variations (event_id, title, price, route_description, official_photo, tickets_available)
          VALUES (?, ?, ?, ?, ?, ?)
        `;
        const modValues = [
          eventId,
          title,
          price,
          route_description || "",
          official_photo || "",
          tickets_available || null
        ];
        return db.promise().query(modQuery, modValues);
      });

      await Promise.all(variationQueries);
    }

    // Inserção de tags
    if (tags && tags.length > 0) {
      const tagQueries = tags.map((tag: string) => {
        return db.promise().query('INSERT IGNORE INTO tags (name) VALUES (?)', [tag])
          .then((tagResult: any) => {
            const tagId = tagResult[0].insertId;
            if (tagId) {
              return db.promise().query('INSERT INTO events_tags (event_id, tag_id) VALUES (?, ?)', [eventId, tagId]);
            } else {
              return db.promise().query('SELECT id FROM tags WHERE name = ?', [tag])
                .then((rows: any[]) => {
                  if (rows.length > 0) {
                    const existingTagId = rows[0].id;
                    return db.promise().query('INSERT INTO events_tags (event_id, tag_id) VALUES (?, ?)', [eventId, existingTagId]);
                  }
                });
            }
          });
      });

      await Promise.all(tagQueries);
    }

    res.status(201).json({ message: "Evento cadastrado com sucesso", eventId, userId });

  } catch (error: any) {
    console.error("Erro inesperado:", error.message);
    return next(createError(500, "Erro inesperado ao cadastrar evento"));
  }
});


  
const sanitizeFields = () => [
  body('eventstart_datetime').optional().isString().trim().customSanitizer(value => value.replace(/[<>]/g, '')),
  body('eventend_datetime').optional().isString().trim().customSanitizer(value => value.replace(/[<>]/g, '')),
  body('opening_datetime').optional().isString().trim().customSanitizer(value => value.replace(/[<>]/g, '')),
  body('closing_datetime').optional().isString().trim().customSanitizer(value => value.replace(/[<>]/g, '')),
  
  body('highlight_image').optional().isString().trim().customSanitizer(value => value.replace(/[<>]/g, '')),
  body('organizer_site').optional().isURL().trim(),
  body('official_photos').optional().isArray(),
  body('sponsors').optional().isArray(),
  body('ads').optional().isArray(),
  body('results').optional().isArray(),

  body('organizer_phone').optional().isString().trim().customSanitizer(value => value.replace(/\D/g, '')),
  
  body('title').optional().isString().trim().escape(),
  body('description').optional().isString().trim().escape(),
  body('location_name').optional().isString().trim().escape(),
  body('address').optional().isString().trim().escape(),
  body('address_number').optional().isString().trim().escape(),
  body('address_neighborhood').optional().isString().trim().escape(),
  body('city').optional().isString().trim().escape(),
  body('state').optional().isString().trim().escape(),
  body('country').optional().isString().trim().escape(),
  body('organizer_name').optional().isString().trim().escape(),
  body('general_info').optional().isString().trim().escape(),
  body('rules').optional().isString().trim().escape(),
  body('general_notice').optional().isString().trim().escape(),
  body('important_notice').optional().isString().trim().escape(),
];

// Rota de atualização do evento
router.put("/events/edit/:id", checkAuth, checkRole(["admin", "events_owner"]), sanitizeFields(), async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  const { id } = req.params;
  const requester = (req as any).user;
  const requesterRole: keyof typeof roleHierarchy = requester.role;
  const requesterId = requester.id;

  const roleHierarchy: { [key: string]: number } = {
    "admin": 2,
    "events_owner": 1,
    "user": 0
  };


  // Verifica se o requester tem permissão para editar
  if (roleHierarchy[requesterRole] < 1) {
    return next(createError(403, "Você não tem permissão para editar eventos."));
  }

  if (requesterRole === "events_owner") {
    try {
      const ownerId = await getEventOwnerId(id);
      if (ownerId !== requesterId) {
        return next(createError(403, "Você só pode editar seus próprios eventos."));
      }
    } catch (err) {
      return next(createError(500, "Erro ao verificar o proprietário do evento."));
    }
  }

  // Atualiza o evento
  const data = req.body;
  const restrictedFields = ["owner_event", "create_at", "update_at"];
  for (const field of restrictedFields) delete data[field];

  const updateFields = Object.entries(data).filter(([_, v]) => v !== undefined && v !== null);
  if (updateFields.length === 0) {
    return next(createError(400, "Nenhum campo válido fornecido para atualização."));
  }

  const setClause = updateFields.map(([k]) => `${k} = ?`).join(", ");
  const values = updateFields.map(([_, v]) => 
    typeof v === "object" ? JSON.stringify(v) : v
  );
  values.push(requester.id, id); // updated_by e id

  const query = `
    UPDATE events SET ${setClause}, updated_by = ?, updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `;

  db.query(query, values, (err, result: any) => {
    if (err) return next(createError(500, "Erro ao atualizar evento."));

    // Ajustando para o tipo correto
    if ((result as any).affectedRows === 0) {
      return next(createError(404, "Evento não encontrado."));
    }

    res.status(200).json({ message: "Evento atualizado com sucesso!", id });
  });
});

function getEventOwnerId(eventId: string): Promise<string> {
  return new Promise((resolve, reject) => {
    db.query("SELECT owner_event FROM events WHERE id = ?", [eventId], (err, results: any[]) => {
      if (err) return reject(err);
      if (!results.length) return reject(new Error("Evento não encontrado"));
      resolve(results[0].owner_event);
    });
  });
}


  
// Middleware de validação e sanitização
const editVariationsValidation = [
  body('variations')
    .isArray({ min: 1 })
    .withMessage('É necessário fornecer pelo menos uma variação.'),

  // Valida cada item do array de variações
  body('variations.*.id')
    .notEmpty().withMessage('O ID da variação é obrigatório.')
    .isNumeric().withMessage('O ID da variação deve ser numérico.'),

  body('variations.*.title')
    .optional()
    .trim()
    .matches(/^[a-zA-Z0-9\s]*$/).withMessage('O título deve conter apenas letras, números e espaços.'),

  body('variations.*.route_description')
    .optional()
    .trim()
    .matches(/^[a-zA-Z0-9\s]*$/).withMessage('A descrição deve conter apenas letras, números e espaços.'),

  body('variations.*.price')
    .optional()
    .isFloat({ gt: 0 }).withMessage('O preço deve ser um número positivo.'),

  body('variations.*.official_photo')
    .optional()
    .isString().withMessage('A URL da foto oficial deve ser uma string.'),

  body('variations.*.tickets_available')
    .optional()
    .isInt({ min: 0 }).withMessage('Ingressos disponíveis devem ser um número inteiro igual ou maior que zero.')
];

router.put("/variations/edit/:id", checkAuth, checkRole(["admin", "events_owner"]), editVariationsValidation, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  const { id } = req.params;  // id do evento
  const requester = (req as any).user;
  const requesterRole = requester.role;
  const requesterId = requester.id;

  const roleHierarchy: { [key: string]: number } = {
    "admin": 2,
    "events_owner": 1,
    "user": 0
  };

  if (roleHierarchy[requesterRole] < 1) {
    return next(createError(403, "Você não tem permissão para editar variações de eventos."));
  }

  if (requesterRole === "events_owner") {
    try {
      const ownerId = await getEventOwnerId(id);
      if (ownerId !== requesterId) {
        return next(createError(403, "Você só pode editar as variações de seus próprios eventos."));
      }
    } catch (err) {
      return next(createError(500, "Erro ao verificar o proprietário do evento."));
    }
  }

  // Função para editar variações
  editEventVariations();

  async function getEventOwnerId(eventId: string): Promise<string> {
    return new Promise((resolve, reject) => {
      db.query("SELECT owner_event FROM events WHERE id = ?", [eventId], (err, results: any[]) => {
        if (err) return reject(err);
        if (results.length === 0) return reject(new Error("Evento não encontrado"));
        resolve(results[0].owner_event);
      });
    });
  }

  // Função de atualização de variações
  async function editEventVariations() {
    const { variations } = req.body;  // Variáveis de variação enviadas no corpo da requisição

    if (!variations || variations.length === 0) {
      return next(createError(400, "Nenhuma variação fornecida para atualização."));
    }

    const updatePromises = variations.map((variation: any) => {
      const { id: variationId, title, price, route_description, official_photo, tickets_available } = variation;

      if (!variationId) {
        return next(createError(400, "O ID da variação é necessário."));
      }

      // Verifica se a variação existe no banco de dados
      return new Promise((resolve, reject) => {
        const variationQuery = 'SELECT id FROM variations WHERE id = ? AND event_id = ?';
        db.query(variationQuery, [variationId, id], (err, results: any[]) => {
          if (err) return reject(err);
          if (results.length === 0) {
            return reject(createError(404, `Variação com ID ${variationId} não encontrada para o evento.`));
          }

          // Cria a query de atualização com base nos campos fornecidos
          let updateFields: string[] = [];
          let updateValues: any[] = [];

          // Adiciona os campos que precisam ser atualizados
          if (title) {
            updateFields.push('title = ?');
            updateValues.push(title);
          }
          if (price !== undefined) {
            updateFields.push('price = ?');
            updateValues.push(price);
          }
          if (route_description) {
            updateFields.push('route_description = ?');
            updateValues.push(route_description);
          }
          if (official_photo) {
            updateFields.push('official_photo = ?');
            updateValues.push(official_photo);
          }
          if (tickets_available !== undefined) {
            updateFields.push('tickets_available = ?');
            updateValues.push(tickets_available);
          }

          // Se não houver nenhum campo para atualizar
          if (updateFields.length === 0) {
            return reject(createError(400, "Nenhum campo foi fornecido para atualização."));
          }

          // Adiciona os campos fixos de auditoria
          updateFields.push('updated_at = CURRENT_TIMESTAMP', 'updated_by = ?');
          updateValues.push(requesterId);

          // Atualiza a variação
          const updateVariationQuery = `
            UPDATE variations
            SET ${updateFields.join(', ')}
            WHERE id = ? AND event_id = ?
          `;
          updateValues.push(variationId, id);

          db.query(updateVariationQuery, updateValues, (err, result: any) => {
            if (err) return reject(err);
            if (result.affectedRows === 0) {
              return reject(createError(404, "Variação não encontrada ou não foi modificada"));
            }
            resolve(result);
          });
        });
      });
    });

    try {
      await Promise.all(updatePromises);  // Espera todas as atualizações serem feitas
      res.status(200).json({ message: "Variações atualizadas com sucesso!" });
    } catch (err) {
      next(err);
    }
  }
});

// Middleware de validação e sanitização
const editTagsValidation = [
  body('tags')
    .isArray({ min: 1 }).withMessage('É necessário fornecer pelo menos uma tag.')
    .custom((tags: any[]) => {
      // Verifica se cada tag tem os campos necessários e sanitiza o 'newName'
      tags.forEach(tag => {
        if (!tag.tagId || !tag.newName) {
          throw new Error('Cada tag deve ter um "tagId" e um "newName".');
        }
        // Sanitiza o "newName" removendo caracteres especiais, mas mantendo os espaços
        tag.newName = tag.newName.trim().replace(/[^a-zA-Z0-9\s]/g, ''); // Remove caracteres não alfanuméricos, mas mantém os espaços
      });
      return true;
    })
];

router.put("/tags/edit/:id", checkAuth, checkRole(["admin", "events_owner"]), editTagsValidation, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  const { id } = req.params;  // id do evento
  const requester = (req as any).user;
  const requesterRole = requester.role;
  const requesterId = requester.id;

  const roleHierarchy: { [key: string]: number } = {
    "admin": 2,
    "events_owner": 1,
    "user": 0
  };

  if (roleHierarchy[requesterRole] < 1) {
    return next(createError(403, "Você não tem permissão para editar tags de eventos."));
  }

  if (requesterRole === "events_owner") {
    try {
      const ownerId = await getEventOwnerId(id);
      if (ownerId !== requesterId) {
        return next(createError(403, "Você só pode editar as tags de seus próprios eventos."));
      }
    } catch (err) {
      return next(createError(500, "Erro ao verificar o proprietário do evento."));
    }
  }

  // Função para editar tags
  await editEventTags();

  async function getEventOwnerId(eventId: string): Promise<string> {
    return new Promise((resolve, reject) => {
      db.query("SELECT owner_event FROM events WHERE id = ?", [eventId], (err, results: any[]) => {
        if (err) return reject(err);
        if (results.length === 0) return reject(new Error("Evento não encontrado"));
        resolve(results[0].owner_event);
      });
    });
  }

  async function editEventTags() {
    const { tags } = req.body;  // Tags enviadas no corpo da requisição

    if (!tags || tags.length === 0) {
      return next(createError(400, "Nenhuma tag fornecida para atualização."));
    }

    const updatePromises = tags.map((tag: any) => {
      const { tagId, newName } = tag;

      if (!tagId || !newName) {
        return next(createError(400, "O ID e o novo nome da tag são necessários."));
      }

      // Verifica se a tag está relacionada ao evento
      return new Promise((resolve, reject) => {
        const tagQuery = `
          SELECT t.id 
          FROM tags t
          JOIN events_tags et ON t.id = et.tag_id
          WHERE t.id = ? AND et.event_id = ?
        `;
        db.query(tagQuery, [tagId, id], (err, results: any[]) => {
          if (err) return reject(err);
          if (results.length === 0) {
            return reject(createError(403, `A tag com ID ${tagId} não pertence ao evento ${id}, ou não existe.`));
          }

          // Atualiza a tag
          const updateTagQuery = `
            UPDATE tags
            SET 
              name = ?, 
              updated_at = CURRENT_TIMESTAMP,
              updated_by = ?
            WHERE id = ?
          `;
          db.query(updateTagQuery, [newName, requesterId, tagId], (err, result: any) => {
            if (err) return reject(err);
            if (result.affectedRows === 0) {
              return reject(createError(404, "Tag não encontrada ou não foi modificada"));
            }
            resolve(result);
          });
        });
      });
    });

    try {
      await Promise.all(updatePromises);  // Espera todas as atualizações serem feitas
      res.status(200).json({ message: "Tags atualizadas com sucesso!" });
    } catch (err) {
      next(err);
    }
  }
});


//deletar evento
router.delete("/delevent/:id", checkAuth, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const eventId = req.params.id;
    const requester = (req as any).user;
    const requesterRole = requester.role;
    const requesterId = requester.id;

    if (!eventId || isNaN(Number(eventId))) {
        return next(createError(400, "ID do evento inválido."));
    }

    const roleHierarchy: { [key: string]: number } = {
        "admin": 2,
        "events_owner": 1,
        "user": 0
    };

    if (roleHierarchy[requesterRole] < 1) {
        return next(createError(403, "Você não tem permissão para deletar eventos."));
    }

    try {
        const ownerId = await new Promise<string | null>((resolve, reject) => {
            db.query("SELECT owner_event FROM events WHERE id = ?", [eventId], (err, results: any[]) => {
                if (err) return reject(err);
                if (results.length === 0) return resolve(null);
                resolve(results[0].owner_event);
            });
        });

        if (!ownerId) {
            return next(createError(404, "Evento não encontrado."));
        }

        if (requesterRole === "events_owner" && ownerId !== requesterId) {
            return next(createError(403, "Você só pode deletar eventos que você criou."));
        }

        // Deletar relacionamentos com tags
        await new Promise<void>((resolve, reject) => {
            db.query("DELETE FROM events_tags WHERE event_id = ?", [eventId], (err) => {
                if (err) return reject(err);
                resolve();
            });
        });

        // Deletar variações
        await new Promise<void>((resolve, reject) => {
            db.query("DELETE FROM variations WHERE event_id = ?", [eventId], (err) => {
                if (err) return reject(err);
                resolve();
            });
        });

        // Deletar evento principal
        await new Promise<void>((resolve, reject) => {
            db.query("DELETE FROM events WHERE id = ?", [eventId], (err) => {
                if (err) return reject(err);
                resolve();
            });
        });

        // Limpar tags órfãs
        await new Promise<void>((resolve, reject) => {
            db.query(`
                DELETE FROM tags
                WHERE id NOT IN (SELECT DISTINCT tag_id FROM events_tags)
            `, (err) => {
                if (err) return reject(err);
                resolve();
            });
        });

        res.status(200).json({
            message: "Evento e dados relacionados deletados com sucesso.",
            eventId,
            deletedBy: requesterId
        });

    } catch (error: any) {
        console.error("Erro ao deletar evento:", error.message);
        return next(createError(500, "Erro inesperado ao deletar evento."));
    }
});

//api de busca
router.get("/search", (req: Request, res: Response, next: NextFunction) => {
    const term = (req.query.term as string) || "";
    const tags = (req.query.tags as string) || "";
    const date = (req.query.date as string) || "";

    const filters: string[] = [];
    const values: any[] = [];

    // Filtro por termo (título ou descrição)
    if (term) {
        filters.push("(e.title LIKE ? OR e.description LIKE ?)");
        values.push(`%${term}%`, `%${term}%`);
    }

    // Filtro por tags
    if (tags) {
        const tagList = tags.split(",").map(tag => tag.trim());
        const tagPlaceholders = tagList.map(() => "?").join(",");
        filters.push(`t.name IN (${tagPlaceholders})`);
        values.push(...tagList);
    }

    // Filtro por data
    if (date) {
        filters.push("DATE(e.eventstart_datetime) = ?");
        values.push(date);
    }

    // Base query
    const query = `
        SELECT DISTINCT 
            e.id, 
            e.title, 
            e.description,
            e.highlight_image, 
            e.eventstart_datetime, 
            e.eventend_datetime, 
            e.opening_datetime, 
            e.closing_datetime, 
            e.location_name, 
            e.address, 
            e.address_number, 
            e.address_neighborhood, 
            e.city, 
            e.state, 
            e.country
        FROM events e
        LEFT JOIN events_tags et ON e.id = et.event_id
        LEFT JOIN tags t ON et.tag_id = t.id
        WHERE e.status = 'publicado'
        AND e.visibility = 'publico'
        ${filters.length ? "AND " + filters.join(" AND ") : ""}
        ORDER BY e.eventstart_datetime ASC
    `;

    db.query(query, values, (err: QueryError | null, rows: any[]) => {
        if (err) {
            console.error("Erro ao buscar eventos:", err.message);
            return next(createError(500, "Erro ao buscar eventos"));
        }

        if (rows.length === 0) {
            return next(createError(404, "Nenhum evento encontrado"));
        }

        const formatDate = (dateInput: any) => {
            const date = new Date(dateInput);
            if (isNaN(date.getTime())) return "Data inválida";
            const day = String(date.getDate()).padStart(2, "0");
            const month = String(date.getMonth() + 1).padStart(2, "0");
            const year = date.getFullYear();
            return `${day}/${month}/${year}`;
        };

        const formattedEvents = rows.map((event: any) => ({
            id: event.id,
            title: event.title,
            description: event.description,
            highlight_image: event.highlight_image,
            start_date: formatDate(event.eventstart_datetime),
            end_date: formatDate(event.eventend_datetime),
            opening_datetime: formatDate(event.opening_datetime),
            closing_datetime: formatDate(event.closing_datetime),
            location: {
                name: event.location_name,
                address: {
                    street: event.address,
                    number: event.address_number,
                    neighborhood: event.address_neighborhood,
                    city: event.city,
                    state: event.state,
                    country: event.country
                }
            }
        }));

        res.json({ events: formattedEvents, total: formattedEvents.length });
    });
});


//api de todos os eventos so retorna essencial
router.get("/events", (req: Request, res: Response) => {
    // Query otimizada, selecionando apenas os campos necessários, incluindo os campos datetime
    const query = `
        SELECT 
            id, 
            title, 
            highlight_image, 
            eventstart_datetime, 
            eventend_datetime, 
            opening_datetime, 
            closing_datetime, 
            location_name, 
            address, 
            address_number, 
            address_neighborhood, 
            city, 
            state, 
            country
        FROM events
        WHERE status = 'publicado' AND visibility = 'publico'
    `;
    
    db.query(query, (err: QueryError | null, rows: any[]) => {
        if (err) return res.status(500).json({ error: "Erro ao buscar eventos" });

        if (rows.length === 0) {
            return res.status(404).json({ error: "Nenhum evento encontrado" });
        }

        // Formatando as datas dos eventos retornados
        const formattedEvents = rows.map((event) => ({
            id: event.id,
            title: event.title,
            highlight_image: event.highlight_image,
            start_date: formatDate(event.eventstart_datetime),
            end_date: formatDate(event.eventend_datetime),
            opening_datetime: formatDate(event.opening_datetime),
            closing_datetime: formatDate(event.closing_datetime),
            location: {
                name: event.location_name,
                address: {
                    street: event.address,
                    number: event.address_number,
                    neighborhood: event.address_neighborhood,
                    city: event.city,
                    state: event.state,
                    country: event.country
                }
            }
        }));

        const total = formattedEvents.length;
        res.json({ events: formattedEvents, total });
    });
});

//retorno eventos futuros
router.get("/events/future", (req: Request, res: Response, next: NextFunction) => {
    const query = `
        SELECT 
            id, 
            title, 
            highlight_image, 
            eventstart_datetime, 
            eventend_datetime, 
            opening_datetime, 
            closing_datetime, 
            location_name, 
            address, 
            address_number, 
            address_neighborhood, 
            city, 
            state, 
            country
        FROM events
        WHERE status = 'publicado' 
            AND visibility = 'publico'
            AND eventstart_datetime > NOW()
    `;
    
    db.query(query, (err: QueryError | null, rows: any[]) => {
        if (err) return next(createError(500, "Erro ao buscar eventos futuros"));

        if (rows.length === 0) {
            return next(createError(404, "Nenhum evento futuro encontrado"));
        }

        // Formatando as datas dos eventos retornados
        const formattedEvents = rows.map((event) => ({
            id: event.id,
            title: event.title,
            highlight_image: event.highlight_image,
            start_date: formatDate(event.eventstart_datetime),
            end_date: formatDate(event.eventend_datetime),
            opening_datetime: formatDate(event.opening_datetime),
            closing_datetime: formatDate(event.closing_datetime),
            location: {
                name: event.location_name,
                address: {
                    street: event.address,
                    number: event.address_number,
                    neighborhood: event.address_neighborhood,
                    city: event.city,
                    state: event.state,
                    country: event.country
                }
            }
        }));

        const total = formattedEvents.length;
        res.json({ events: formattedEvents, total });
    });
});

router.get("/events/past", (req: Request, res: Response, next: NextFunction) => {
    const query = `
        SELECT 
            id, 
            title, 
            highlight_image, 
            eventstart_datetime, 
            eventend_datetime, 
            opening_datetime, 
            closing_datetime, 
            location_name, 
            address, 
            address_number, 
            address_neighborhood, 
            city, 
            state, 
            country
        FROM events
        WHERE status = 'publicado' 
            AND visibility = 'publico'
            AND eventend_datetime < NOW()
    `;
    
    db.query(query, (err: QueryError | null, rows: any[]) => {
        if (err) return next(createError(500, "Erro ao buscar eventos passados"));

        if (rows.length === 0) {
            return next(createError(404, "Nenhum evento passado encontrado"));
        }

        // Formatando as datas dos eventos retornados
        const formattedEvents = rows.map((event) => ({
            id: event.id,
            title: event.title,
            highlight_image: event.highlight_image,
            start_date: formatDate(event.eventstart_datetime),
            end_date: formatDate(event.eventend_datetime),
            opening_datetime: formatDate(event.opening_datetime),
            closing_datetime: formatDate(event.closing_datetime),
            location: {
                name: event.location_name,
                address: {
                    street: event.address,
                    number: event.address_number,
                    neighborhood: event.address_neighborhood,
                    city: event.city,
                    state: event.state,
                    country: event.country
                }
            }
        }));

        const total = formattedEvents.length;
        res.json({ events: formattedEvents, total });
    });
});

//retornar todos os dados de um evento
router.get("/event/:id", (req: Request, res: Response, next: Function) => {
    const { id } = req.params; // Pega o ID do evento pela URL

    // Query para pegar os dados do evento específico
    db.query(`
        SELECT 
            id, 
            title, 
            eventstart_datetime, 
            eventend_datetime, 
            opening_datetime, 
            closing_datetime, 
            highlight_image, 
            location_name, 
            address, 
            address_number, 
            address_neighborhood, 
            city, 
            state, 
            country
        FROM events
        WHERE id = ?`, 
        [id], 
        (err: QueryError | null, rows: any[]) => {
            if (err) return next(createError(500, "Erro interno ao buscar evento"));

            // Se o evento não for encontrado
            if (rows.length === 0) {
                return next(createError(404, "Evento não encontrado"));
            }

            const event = rows[0];

            // Formatando os dados do evento com as datas e endereço detalhado
            const formattedEvent = {
                id: event.id,
                title: event.title,
                start_date: formatDate(event.eventstart_datetime),
                end_date: formatDate(event.eventend_datetime),
                opening_datetime: formatDate(event.opening_datetime),
                closing_datetime: formatDate(event.closing_datetime),
                highlight_image: event.highlight_image,
                location: {
                    name: event.location_name,
                    address: {
                        street: event.address,
                        number: event.address_number,
                        neighborhood: event.address_neighborhood,
                        city: event.city,
                        state: event.state,
                        country: event.country
                    }
                }
            };

            // Retornar o evento formatado
            res.json({ event: formattedEvent });
        });
});

// Configuração do rate limiter
const contactRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutos
  max: 5, // Limita a 5 requisições
  handler: (req: Request, res: Response, next: NextFunction, options: any) => {
    return res.status(options.statusCode).json({
      status: options.statusCode,
      error: 'Too Many Requests',
      message: 'Muitas tentativas. Tente novamente em 15 minutos.'
    });
  }
});

const contactValidation = [
  body('name')
    .trim()
    .isLength({ min: 3, max: 50 }).withMessage('O nome deve ter entre 3 e 50 caracteres.')
    .escape(),

  body('email')
    .trim()
    .isEmail().withMessage('O e-mail deve ser válido.')
    .isLength({ min: 5, max: 100 }).withMessage('O e-mail deve ter entre 5 e 100 caracteres.')
    .escape(),

  body('phone')
    .trim()
    .matches(/^\d{10,11}$/).withMessage('O telefone deve conter apenas números e ter entre 10 e 11 dígitos.')
    .escape(),

  body('subject')
    .trim()
    .isLength({ min: 3, max: 100 }).withMessage('O assunto deve ter entre 3 e 100 caracteres.')
    .escape(),

  body('comments')
    .optional()
    .trim()
    .escape()
];

router.post("/contact", contactRateLimiter, contactValidation, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  // Verifica erros de validação
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return next(createError(400, { errors: errors.array() }));
  }

  const { name, email, phone, subject, comments } = req.body;

  try {
    const message = `Name: ${name || ""}
    Email: ${email || ""}
    Phone: ${phone}
    Subject: ${subject || ""}
    Comments: ${comments || ""}`;

    const encodedMessage = encodeURIComponent(message);

    // Limpa o telefone (remove qualquer caractere não numérico) e prepara o número para o formato internacional
    const cleanPhone = phone.replace(/\D/g, "");
    const internationalPhone = `55${cleanPhone}`;

    // Gera a URL do WhatsApp
    const url = `https://wa.me/${internationalPhone}?text=${encodedMessage}`;

    // Retorna a URL gerada
    res.status(200).json({ whatsappUrl: url });
  } catch (error) {
    console.error("Erro ao gerar link de contato", error);
    return next(createError(500, "Erro ao gerar link de contato"));
  }
});



// Middleware de validação e sanitização
const addEventResultValidation = [
  body('event_id')
    .trim()
    .isInt({ min: 1 }).withMessage('O event_id deve ser um número válido.')
    .escape(),

  body('result_title')
    .trim()
    .isLength({ min: 1 }).withMessage('O título do resultado é obrigatório.')
    .escape(),

  body('pdf_link')
    .trim()
    .isURL().withMessage('O link do PDF não é válido.')
    .escape()
];

// Rota para adicionar resultados de evento
router.post("/addeventresult", checkAuth, checkRole(["admin", "events_owner"]), addEventResultValidation, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return next(createError(400, { errors: errors.array() }));
  }

  const { event_id, result_title, pdf_link } = req.body;

  const userId = (req as any).user.id;  // ID do usuário logado
  const requesterRole = (req as any).user.role;  // Papel do usuário logado

  // Verifica se o evento existe
  const checkEventQuery = `SELECT id, owner_event, results FROM events WHERE id = ?`;
  db.query(checkEventQuery, [event_id], (err, rows: any[]) => {
    if (err) {
      console.error("Erro ao verificar evento:", err.message);
      return next(createError(500, "Erro ao verificar evento"));
    }

    if (rows.length === 0) {
      return next(createError(404, "Evento não encontrado"));
    }

    const event = rows[0];

    // Verificação para garantir que 'events_owner' só pode adicionar resultados aos eventos que ele criou
    if (requesterRole === "events_owner" && event.owner_event !== userId) {
      return next(createError(403, "Você não tem permissão para adicionar resultados a este evento"));
    }

    // Verificar se já existem resultados
    let newResults = [
      { title: result_title, pdf: pdf_link }
    ];

    // Se já houver resultados, substituímos todos os valores atuais por um novo conjunto
    if (event.results && event.results.length > 0) {
      newResults = [
        { title: result_title, pdf: pdf_link }  // Substituímos o valor atual
      ];
    }

    // Atualiza o campo "results" com o novo valor ou substitui os existentes
    const updateResultsQuery = `
      UPDATE events
      SET results = ?
      WHERE id = ?
    `;
    const updateResultsValues = [JSON.stringify(newResults), event_id];

    db.query(updateResultsQuery, updateResultsValues, (err, result: any) => {
      if (err) {
        console.error("Erro ao atualizar resultados:", err.message);
        return next(createError(500, "Erro ao atualizar resultados do evento"));
      }

      console.log(`Resultado do evento ${event_id} atualizado com sucesso.`);
      res.status(200).json({ message: "Resultado do evento atualizado com sucesso", event_id });
    });
  });
});

//rota retorna anunciantes
router.get("/event/sponsors/:id", (req: Request, res: Response, next: Function) => {
  const { id } = req.params; // Pega o ID do evento pela URL

  // Query para pegar os patrocinadores do evento específico
  db.query(`
      SELECT sponsors 
      FROM events 
      WHERE id = ?`, 
      [id], 
      (err: QueryError | null, rows: any[]) => {
          if (err) return next(createError(500, "Erro interno ao buscar patrocinadores"));

          // Se o evento não for encontrado
          if (rows.length === 0) {
              return next(createError(404, "Evento não encontrado"));
          }

          const sponsors = rows[0].sponsors;

          // Se não houver patrocinadores
          if (!sponsors || sponsors.length === 0) {
              return res.status(200).json({ sponsors: [] });
          }

          // Retornar os patrocinadores
          res.json({ sponsors: sponsors });
      });
});


//rota retorna os anuncios
router.get("/event/ads/:id", (req: Request, res: Response, next: Function) => {
  const { id } = req.params; // Pega o ID do evento pela URL

  // Query para pegar os anúncios do evento específico
  db.query(`
      SELECT ads 
      FROM events 
      WHERE id = ?`, 
      [id], 
      (err: QueryError | null, rows: any[]) => {
          if (err) return next(createError(500, "Erro interno ao buscar anúncios"));

          // Se o evento não for encontrado
          if (rows.length === 0) {
              return next(createError(404, "Evento não encontrado"));
          }

          const ads = rows[0].ads;

          // Se não houver anúncios
          if (!ads || Object.keys(ads).length === 0) {
              return res.status(200).json({ ads: {} });
          }

          // Retornar os anúncios
          res.json({ ads: ads });
      });
});


// Rota para recuperar a senha que enviamos o link para recuperar senha

const FRONTEND_URL = process.env.FRONTEND_URL || "http://127.0.0.1/forgot-password"; // Usa o valor do .env ou o padrão

interface UserRow {
  id: number;
}

const forgotPasswordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutos
  max: 5, // Limita a 5 requisições
  handler: (req: Request, res: Response, next: NextFunction, options: any) => {
    return res.status(options.statusCode).json({
      status: options.statusCode,
      error: 'Too Many Requests',
      message: 'Muitas tentativas. Tente novamente em 15 minutos.'
    });
  }
});


// Middleware de validação e sanitização
const forgotPasswordValidation = [
  body('email')
    .trim() // Remove espaços em branco no começo e no fim
    .isEmail().withMessage('Email inválido') // Verifica se é um email válido
    .normalizeEmail() // Normaliza o email para um formato padrão
];

// Rota de esqueci a senha
router.post("/forgot-password", forgotPasswordLimiter, forgotPasswordValidation, async (req: Request, res: Response, next: NextFunction) => {
  // Verifica erros de validação
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return next(createError(400, { errors: errors.array() }));
  }

  const { email } = req.body;

  try {
    if (!email) {
      return next(createError(400, "Email é obrigatório"));
    }

    // Verifica se o e-mail existe no banco
    const [results]: any[] = await db.promise().query("SELECT * FROM users WHERE email = ?", [email]);

    // Sempre responde igual, mesmo se o e-mail não existir
    res.json({
      message: "Se o e-mail estiver cadastrado, você receberá um link de recuperação.",
    });

    if (results.length === 0) return; // Se o e-mail não existir, nada é feito

    const user = results[0];

    // Invalida tokens anteriores de reset de senha para o usuário
    await db.promise().query(
      "DELETE FROM tokens WHERE user_id = ? AND type = 'reset_password'",
      [user.id]
    );

    // Gera o token de reset de senha
    const token = jwt.sign(
      { id: user.id, email: user.email, type: "reset_password" },
      JWT_SECRET,
      { expiresIn: "1h" } // Expira em 1 hora
    );

    // Adiciona o novo token à tabela de tokens
    await db.promise().query(
      "INSERT INTO tokens (user_id, token, type) VALUES (?, ?, ?)",
      [user.id, token, 'reset_password']
    );

    // Gera o link de reset de senha
    const resetLink = `${FRONTEND_URL.replace(/\/$/, '')}/resetar-senha?token=${token}`;

    // Configuração do transporte para envio de e-mail
    const transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS,
      },
    });

    // Envia o e-mail com o link de recuperação
    await transporter.sendMail({
      from: `"Recuperação de Senha - Nome do Projeto" <${process.env.EMAIL_USER}>`,
      to: email,
      subject: "Recuperação de Senha - Nome do Projeto",
      html: `
        <p>Você solicitou a redefinição de senha. Clique no link abaixo para continuar:</p>
        <p><a href="${resetLink}" style="background:#4CAF50;color:white;padding:10px 15px;text-decoration:none;border-radius:5px;">Redefinir Senha</a></p>
        <p>Ou copie e cole o link no navegador: ${resetLink}</p>
        <br/>
        <p>Se você não solicitou isso, ignore este e-mail.</p>
      `,
    });

  } catch (error: any) {
    console.error("Erro em /forgot-password:", error);
    return next(createError(500, "Erro interno ao enviar e-mail de recuperação"));
  }
});





// Middleware de rate limiter
const resetPasswordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutos
  max: 5, // Limita a 5 requisições
  handler: (req: Request, res: Response, next: NextFunction, options: any) => {
    return res.status(options.statusCode).json({
      status: options.statusCode,
      error: 'Too Many Requests',
      message: 'Muitas tentativas. Tente novamente em 15 minutos.'
    });
  }
});

// Middleware de validação e sanitização para reset de senha
const resetPasswordValidation = [
  body('token')
    .notEmpty().withMessage('Token é obrigatório')
    .trim(),

  body('newPassword')
    .notEmpty().withMessage('Nova senha é obrigatória')
    .trim()
    .isLength({ min: 8 }).withMessage('A nova senha deve ter no mínimo 8 caracteres')
    .matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,}$/).withMessage(
      'A nova senha deve conter pelo menos uma letra maiúscula, uma minúscula, um número e um símbolo.'
    )
];

// Rota de reset de senha
router.post("/reset-password", resetPasswordLimiter, resetPasswordValidation, async (req: Request, res: Response, next: NextFunction) => {
  // Verifica erros de validação
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return next(createError(400, { errors: errors.array() }));
  }

  const { token, newPassword } = req.body;

  try {
    if (!token || !newPassword) {
      return next(createError(400, "Token e nova senha são obrigatórios."));
    }

    // Verifica se o token existe e está válido (a expiração será automaticamente verificada pelo JWT)
    const [tokenResults]: any[] = await db.promise().query(
      "SELECT * FROM tokens WHERE token = ? AND type = 'reset_password'",
      [token]
    );

    if (tokenResults.length === 0) {
      return next(createError(400, "Token inválido ou expirado."));
    }

    const decoded = jwt.verify(token, JWT_SECRET) as any;

    if (decoded.type !== "reset_password") {
      return next(createError(400, "Token inválido para redefinição de senha."));
    }

    const userId = decoded.id;

    // Criptografa a nova senha
    const hashedPassword = await bcrypt.hash(newPassword, 10);

    // Atualiza a senha no banco de dados
    await db.promise().query("UPDATE users SET password = ? WHERE id = ?", [hashedPassword, userId]);

    // Marca o token como usado (não é mais necessário, mas podemos marcar no banco para fins de controle)
    await db.promise().query(
      "DELETE FROM tokens WHERE token = ? AND type = 'reset_password'",
      [token]
    );

    res.json({ message: "Senha redefinida com sucesso!" });
  } catch (err: any) {
    console.error("Erro em /reset-password:", err);
    if (err.name === "TokenExpiredError") {
      return next(createError(401, "Token expirado."));
    }
    return next(createError(500, "Erro interno ao redefinir a senha."));
  }
});



// Buscar todos os eventos retorna tudo sem filtro
// router.get("/eventos", (req: Request, res: Response) => {
//     db.query("SELECT * FROM events", (err: QueryError | null, rows: any[]) => {
//         if (err) return res.status(500).json({ error: "Erro ao buscar eventos" });

//         const total = rows.length;
//         res.json({ events: rows, total });
//     });
// });


export default router;
