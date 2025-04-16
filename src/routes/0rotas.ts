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
import sanitizeHtml from 'sanitize-html';

//middlewares
import { checkAuth } from '../middlewares/checkAuth'; 
import { checkRole } from '../middlewares/checkRole'; 

//helpers
import { formatDate } from '../helpers/dateUtils'; 

//importar rotas 
import loginRoute from './1login'; 
import logoutRoute from './2logout'; 
import newuserRoute from './3newuser'; 
import usereditRoute from './4useredit'; 
import userroleRoute from './5userrole'; 
import userdeleteRoute from './6userdelete'; 
import neweventRoute from './7newevent'; 
import eventseditRoute from './8eventsedit'; 

dotenv.config();
const router = express.Router();
const JWT_SECRET = process.env.JWT_SECRET || "blackrun";




// Usando as rotas
router.use('/', loginRoute);
router.use('/', logoutRoute);
router.use('/', newuserRoute);
router.use('/', usereditRoute);
router.use('/', userroleRoute);
router.use('/', userdeleteRoute );
router.use('/', neweventRoute );
router.use('/', eventseditRoute );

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
