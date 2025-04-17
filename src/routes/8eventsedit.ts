import express, { Request, Response, NextFunction } from "express";
import createError from 'http-errors';
import db from "../database/db";
import dotenv from 'dotenv';


import { body, header, cookie, validationResult } from 'express-validator';
import sanitizeHtml from 'sanitize-html';

//middlewares
import { checkAuth } from '../middlewares/checkAuth'; 
import { checkRole } from '../middlewares/checkRole'; 

dotenv.config();
const router = express.Router();


const sanitizeText = (value: string): string => {
    if (typeof value !== 'string') {
      return '';
    }
    // Remove tags HTML diretamente sem transformar em entidades
    const noTags = value.replace(/<[^>]*>?/gm, ''); // remove qualquer tag HTML
    // Remove qualquer caractere não alfanumérico (com acentos e espaço)
    return noTags.replace(/[^a-zA-Z0-9á-úÁ-Ú\s]/g, '');
  };
  
    
    
    // Middleware de validação e sanitização dos dados do evento
    const sanitizeFields = [
      // Validação e sanitização do título
      body('title')
        .notEmpty().withMessage('Título é obrigatório.')
        .isString().trim()
        .customSanitizer(value => sanitizeText(value))
        .withMessage('Título contém caracteres inválidos.'),
    
      // Validação e sanitização da descrição
      body('description')
        .optional()
        .isString().trim()
        .customSanitizer(value => sanitizeText(value))
        .withMessage('Descrição contém caracteres inválidos.'),
    
      // Validação e sanitização do nome da localização
      body('location_name')
        .optional()
        .isString().trim()
        .customSanitizer(value => sanitizeText(value))
        .withMessage('Nome da localização contém caracteres inválidos.'),
    
      // Validação e sanitização do nome do organizador
      body('organizer_name')
        .optional()
        .isString().trim()
        .customSanitizer(value => sanitizeText(value))
        .withMessage('Nome do organizador contém caracteres inválidos.'),
    
      // Validação de telefone do organizador
      body('organizer_phone')
        .optional()
        .isString().trim()
        .customSanitizer(value => sanitizeHtml(value, { allowedTags: [], allowedAttributes: {} }))
        .customSanitizer(value => value.replace(/\D/g, '')) // Remove qualquer caractere não numérico
        .withMessage('Telefone do organizador inválido. Apenas números são permitidos.'),
    
      // Validação de URL do site do organizador
      body('organizer_site')
        .optional()
        .isURL().trim()
        .withMessage('URL do site do organizador inválida.')
        .customSanitizer(value => sanitizeHtml(value, { allowedTags: [], allowedAttributes: {} })),
    
      // Validação de imagem de destaque
      body('highlight_image')
        .optional()
        .isString().trim()
        .customSanitizer(value => sanitizeHtml(value, { allowedTags: [], allowedAttributes: {} })),
    
      // Validação de datas no formato "YYYY-MM-DD HH:mm:ss"
      body('eventstart_datetime')
        .notEmpty().withMessage('Data de início do evento é obrigatória.')
        .isString().trim()
        .matches(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/).withMessage('Data de início do evento deve estar no formato "YYYY-MM-DD HH:mm:ss".')
        .customSanitizer(value => sanitizeHtml(value, { allowedTags: [], allowedAttributes: {} })),
    
      body('eventend_datetime')
        .notEmpty().withMessage('Data de término do evento é obrigatória.')
        .isString().trim()
        .matches(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/).withMessage('Data de término do evento deve estar no formato "YYYY-MM-DD HH:mm:ss".')
        .customSanitizer(value => sanitizeHtml(value, { allowedTags: [], allowedAttributes: {} })),
    
      body('opening_datetime')
        .optional()
        .isString().trim()
        .matches(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/).withMessage('Data de abertura deve estar no formato "YYYY-MM-DD HH:mm:ss".')
        .customSanitizer(value => sanitizeHtml(value, { allowedTags: [], allowedAttributes: {} })),
    
      body('closing_datetime')
        .optional()
        .isString().trim()
        .matches(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/).withMessage('Data de fechamento deve estar no formato "YYYY-MM-DD HH:mm:ss".')
        .customSanitizer(value => sanitizeHtml(value, { allowedTags: [], allowedAttributes: {} })),
    
      // Validação de outros campos de texto
      body('address')
        .optional()
        .isString().trim()
        .customSanitizer(value => sanitizeText(value))
        .withMessage('Endereço contém caracteres inválidos.'),
    
      body('address_number')
        .optional()
        .isString().trim()
        .customSanitizer(value => sanitizeText(value))
        .withMessage('Número de endereço contém caracteres inválidos.'),
    
      body('address_neighborhood')
        .optional()
        .isString().trim()
        .customSanitizer(value => sanitizeText(value))
        .withMessage('Bairro contém caracteres inválidos.'),
    
      body('city')
        .optional()
        .isString().trim()
        .customSanitizer(value => sanitizeText(value))
        .withMessage('Cidade contém caracteres inválidos.'),
    
      body('state')
        .optional()
        .isString().trim()
        .customSanitizer(value => sanitizeText(value))
        .withMessage('Estado contém caracteres inválidos.'),
    
      body('country')
        .optional()
        .isString().trim()
        .customSanitizer(value => sanitizeText(value))
        .withMessage('País contém caracteres inválidos.'),
    
      body('general_info')
        .optional()
        .isString().trim()
        .customSanitizer(value => sanitizeText(value))
        .withMessage('Informações gerais contém caracteres inválidos.'),
    
  // Validação e sanitização de 'official_photos' - deve ser um array de URLs válidas
  body('official_photos')
    .optional()
    .isArray().withMessage('Fotos oficiais deve ser um array.')
    .custom(value => {
      if (Array.isArray(value)) {
        value.forEach(url => {
          // Valida se cada item é uma URL válida
          if (!/^https?:\/\/[^\s]+$/.test(url)) {
            throw new Error(`URL inválida encontrada em fotos oficiais: ${url}`);
          }
        });
      }
      return value; // Retorna o valor após a validação
    })
    .withMessage('Fotos oficiais contém caracteres inválidos.'),
  
  // Validação e sanitização de 'rules' - deve ser uma string
  body('rules')
    .optional()
    .isString().trim()
    .customSanitizer(value => sanitizeText(value)) // Chama a função de sanitização
    .withMessage('Regras contém caracteres inválidos.'),
    
      body('general_notice')
        .optional()
        .isString().trim()
        .customSanitizer(value => sanitizeText(value))
        .withMessage('Avisos gerais contém caracteres inválidos.'),
    
      body('important_notice')
        .optional()
        .isString().trim()
        .customSanitizer(value => sanitizeText(value))
        .withMessage('Avisos importantes contém caracteres inválidos.'),
    
      body('hide_price')
        .optional()
        .isBoolean().withMessage('Valor de "hide_price" deve ser booleano.')
        .toBoolean(),
    
      body('status')
        .optional()
        .isString().trim()
        .customSanitizer(value => sanitizeText(value))
        .withMessage('Status contém caracteres inválidos.'),
    
      body('visibility')
        .optional()
        .isString().trim()
        .customSanitizer(value => sanitizeText(value))
        .withMessage('Visibilidade contém caracteres inválidos.'),
    
      body('sponsors')
      .optional()
      .isArray().withMessage('Os patrocinadores devem ser uma lista.')
      .custom((value) => {
        if (Array.isArray(value)) {
          value.forEach((sponsor) => {
            // Verifica se cada patrocinador tem as propriedades esperadas
            if (
              !sponsor.title ||
              !sponsor.link ||
              !sponsor.image ||
              typeof sponsor.title !== 'string' ||
              typeof sponsor.link !== 'string' ||
              typeof sponsor.image !== 'string'
            ) {
              throw new Error('Cada patrocinador deve ter título, link e imagem como strings.');
            }
    
            // Verifica se o link e a imagem são URLs válidas
            if (!/^https?:\/\/[^\s]+$/.test(sponsor.link)) {
              throw new Error(`O link do patrocinador "${sponsor.title}" é inválido.`);
            }
    
            if (!/^https?:\/\/[^\s]+$/.test(sponsor.image)) {
              throw new Error(`A URL da imagem do patrocinador "${sponsor.title}" é inválida.`);
            }
          });
        }
        return value;
      })
      .withMessage('Os patrocinadores devem ser uma lista de objetos com as propriedades "title", "link" e "image".')
      .customSanitizer((value) =>
        value.map((sponsor: any) => ({
          title: sanitizeText(sponsor.title), // Sanitiza o título
          link: sponsor.link, // Link não é modificado, apenas validado
          image: sponsor.image, // Imagem não é modificada, apenas validada
        }))
      ),
    
      body('ads')
        .optional()
        .isObject().withMessage('Os anúncios devem ser um objeto.')
        .customSanitizer(value => sanitizeHtml(JSON.stringify(value), { allowedTags: [], allowedAttributes: {} })),
    
      body('results')
        .optional()
        .isObject().withMessage('Os resultados devem ser um objeto.')
        .customSanitizer(value => sanitizeHtml(JSON.stringify(value), { allowedTags: [], allowedAttributes: {} })),
    
      body('variations')
        .optional()
        .isArray().withMessage('As variações devem ser uma lista.')
        .customSanitizer(value => value.map((variation: any) => ({
          ...variation,
          title: sanitizeText(variation.title),
          price: variation.price,
          route_description: sanitizeText(variation.route_description),
          official_photo: sanitizeText(variation.official_photo),
        }))),
    
      body('tags')
        .optional()
        .isArray().withMessage('As tags devem ser uma lista de strings.')
        .customSanitizer(value => value.map((tag: string) => sanitizeText(tag))),
    
      body('maximum_capacity')
        .optional()
        .isInt().withMessage('Capacidade máxima deve ser um número inteiro.')
        .toInt()
    ];

  // Validação e sanitização dos headers e cookies
  const validateAndSanitizeHeadersAndCookies = [
  // Validação de cabeçalho (ex: token de autenticação)
  header('authorization')
    .optional()
    .isString().withMessage('Token de autorização deve ser uma string.')
    .trim() // Remove espaços extras
    .customSanitizer(value => sanitizeText(value)) // Aplica a sanitização
    .withMessage('Token de autorização contém caracteres inválidos.'),

  // Validação de cookies (ex: sessão do usuário)
  cookie('session_id')
    .optional()
    .isString().withMessage('session_id deve ser uma string.')
    .trim() // Remove espaços extras
    .customSanitizer(value => sanitizeText(value)) // Aplica a sanitização
    .withMessage('session_id contém caracteres inválidos.')
  ];
  
  
  
  // Rota de atualização do evento
  router.put("/events/edit/:id", 
    checkAuth, // Verifica se o usuário está autenticado
    checkRole(["admin", "events_owner"]), // Verifica a permissão do usuário
    sanitizeFields, validateAndSanitizeHeadersAndCookies, // Aplica a validação e sanitização dos dados
    async (req: Request, res: Response, next: NextFunction): Promise<void> => {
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
  
  
    

// Exporta o router para que possa ser importado em outros arquivos
export default router;
  