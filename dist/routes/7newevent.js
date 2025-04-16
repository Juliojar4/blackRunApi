"use strict";
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = __importDefault(require("express"));
const http_errors_1 = __importDefault(require("http-errors"));
const db_1 = __importDefault(require("../database/db"));
const dotenv_1 = __importDefault(require("dotenv"));
const express_validator_1 = require("express-validator");
const sanitize_html_1 = __importDefault(require("sanitize-html"));
//middlewares
const checkAuth_1 = require("../middlewares/checkAuth");
const checkRole_1 = require("../middlewares/checkRole");
dotenv_1.default.config();
const router = express_1.default.Router();
const sanitizeText = (value) => {
    if (typeof value !== 'string') {
        return '';
    }
    // Remove tags HTML diretamente sem transformar em entidades
    const noTags = value.replace(/<[^>]*>?/gm, ''); // remove qualquer tag HTML
    // Remove qualquer caractere não alfanumérico (com acentos e espaço)
    return noTags.replace(/[^a-zA-Z0-9á-úÁ-Ú\s]/g, '');
};
// Middleware de validação e sanitização dos dados do evento
const validateAndSanitizeEventData = [
    // Validação e sanitização do título
    (0, express_validator_1.body)('title')
        .notEmpty().withMessage('Título é obrigatório.')
        .isString().trim()
        .customSanitizer(value => sanitizeText(value))
        .withMessage('Título contém caracteres inválidos.'),
    // Validação e sanitização da descrição
    (0, express_validator_1.body)('description')
        .optional()
        .isString().trim()
        .customSanitizer(value => sanitizeText(value))
        .withMessage('Descrição contém caracteres inválidos.'),
    // Validação e sanitização do nome da localização
    (0, express_validator_1.body)('location_name')
        .optional()
        .isString().trim()
        .customSanitizer(value => sanitizeText(value))
        .withMessage('Nome da localização contém caracteres inválidos.'),
    // Validação e sanitização do nome do organizador
    (0, express_validator_1.body)('organizer_name')
        .optional()
        .isString().trim()
        .customSanitizer(value => sanitizeText(value))
        .withMessage('Nome do organizador contém caracteres inválidos.'),
    // Validação de telefone do organizador
    (0, express_validator_1.body)('organizer_phone')
        .optional()
        .isString().trim()
        .customSanitizer(value => (0, sanitize_html_1.default)(value, { allowedTags: [], allowedAttributes: {} }))
        .customSanitizer(value => value.replace(/\D/g, '')) // Remove qualquer caractere não numérico
        .withMessage('Telefone do organizador inválido. Apenas números são permitidos.'),
    // Validação de URL do site do organizador
    (0, express_validator_1.body)('organizer_site')
        .optional()
        .isURL().trim()
        .withMessage('URL do site do organizador inválida.')
        .customSanitizer(value => (0, sanitize_html_1.default)(value, { allowedTags: [], allowedAttributes: {} })),
    // Validação de imagem de destaque
    (0, express_validator_1.body)('highlight_image')
        .optional()
        .isString().trim()
        .customSanitizer(value => (0, sanitize_html_1.default)(value, { allowedTags: [], allowedAttributes: {} })),
    // Validação de datas no formato "YYYY-MM-DD HH:mm:ss"
    (0, express_validator_1.body)('eventstart_datetime')
        .notEmpty().withMessage('Data de início do evento é obrigatória.')
        .isString().trim()
        .matches(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/).withMessage('Data de início do evento deve estar no formato "YYYY-MM-DD HH:mm:ss".')
        .customSanitizer(value => (0, sanitize_html_1.default)(value, { allowedTags: [], allowedAttributes: {} })),
    (0, express_validator_1.body)('eventend_datetime')
        .notEmpty().withMessage('Data de término do evento é obrigatória.')
        .isString().trim()
        .matches(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/).withMessage('Data de término do evento deve estar no formato "YYYY-MM-DD HH:mm:ss".')
        .customSanitizer(value => (0, sanitize_html_1.default)(value, { allowedTags: [], allowedAttributes: {} })),
    (0, express_validator_1.body)('opening_datetime')
        .optional()
        .isString().trim()
        .matches(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/).withMessage('Data de abertura deve estar no formato "YYYY-MM-DD HH:mm:ss".')
        .customSanitizer(value => (0, sanitize_html_1.default)(value, { allowedTags: [], allowedAttributes: {} })),
    (0, express_validator_1.body)('closing_datetime')
        .optional()
        .isString().trim()
        .matches(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/).withMessage('Data de fechamento deve estar no formato "YYYY-MM-DD HH:mm:ss".')
        .customSanitizer(value => (0, sanitize_html_1.default)(value, { allowedTags: [], allowedAttributes: {} })),
    // Validação de outros campos de texto
    (0, express_validator_1.body)('address')
        .optional()
        .isString().trim()
        .customSanitizer(value => sanitizeText(value))
        .withMessage('Endereço contém caracteres inválidos.'),
    (0, express_validator_1.body)('address_number')
        .optional()
        .isString().trim()
        .customSanitizer(value => sanitizeText(value))
        .withMessage('Número de endereço contém caracteres inválidos.'),
    (0, express_validator_1.body)('address_neighborhood')
        .optional()
        .isString().trim()
        .customSanitizer(value => sanitizeText(value))
        .withMessage('Bairro contém caracteres inválidos.'),
    (0, express_validator_1.body)('city')
        .optional()
        .isString().trim()
        .customSanitizer(value => sanitizeText(value))
        .withMessage('Cidade contém caracteres inválidos.'),
    (0, express_validator_1.body)('state')
        .optional()
        .isString().trim()
        .customSanitizer(value => sanitizeText(value))
        .withMessage('Estado contém caracteres inválidos.'),
    (0, express_validator_1.body)('country')
        .optional()
        .isString().trim()
        .customSanitizer(value => sanitizeText(value))
        .withMessage('País contém caracteres inválidos.'),
    (0, express_validator_1.body)('general_info')
        .optional()
        .isString().trim()
        .customSanitizer(value => sanitizeText(value))
        .withMessage('Informações gerais contém caracteres inválidos.'),
    // Validação e sanitização de 'official_photos' - deve ser um array de URLs válidas
    (0, express_validator_1.body)('official_photos')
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
    (0, express_validator_1.body)('rules')
        .optional()
        .isString().trim()
        .customSanitizer(value => sanitizeText(value)) // Chama a função de sanitização
        .withMessage('Regras contém caracteres inválidos.'),
    (0, express_validator_1.body)('general_notice')
        .optional()
        .isString().trim()
        .customSanitizer(value => sanitizeText(value))
        .withMessage('Avisos gerais contém caracteres inválidos.'),
    (0, express_validator_1.body)('important_notice')
        .optional()
        .isString().trim()
        .customSanitizer(value => sanitizeText(value))
        .withMessage('Avisos importantes contém caracteres inválidos.'),
    (0, express_validator_1.body)('hide_price')
        .optional()
        .isBoolean().withMessage('Valor de "hide_price" deve ser booleano.')
        .toBoolean(),
    (0, express_validator_1.body)('status')
        .optional()
        .isString().trim()
        .customSanitizer(value => sanitizeText(value))
        .withMessage('Status contém caracteres inválidos.'),
    (0, express_validator_1.body)('visibility')
        .optional()
        .isString().trim()
        .customSanitizer(value => sanitizeText(value))
        .withMessage('Visibilidade contém caracteres inválidos.'),
    (0, express_validator_1.body)('sponsors')
        .optional()
        .isArray().withMessage('Os patrocinadores devem ser uma lista de objetos.')
        .custom(value => {
        if (Array.isArray(value)) {
            value.forEach((sponsor) => {
                if (sponsor && typeof sponsor === 'object') {
                    sponsor.title = sanitizeText(sponsor.title); // Sanitiza o título
                    sponsor.link = sanitizeText(sponsor.link); // Sanitiza o link
                    sponsor.image = sanitizeText(sponsor.image); // Sanitiza a imagem
                }
            });
        }
        return value; // Retorna o array de patrocinadores já sanitizado
    })
        .withMessage('Os patrocinadores contém dados inválidos.'),
    (0, express_validator_1.body)('ads')
        .optional()
        .isObject().withMessage('Os anúncios devem ser um objeto.')
        .customSanitizer(value => (0, sanitize_html_1.default)(JSON.stringify(value), { allowedTags: [], allowedAttributes: {} })),
    (0, express_validator_1.body)('results')
        .optional()
        .isObject().withMessage('Os resultados devem ser um objeto.')
        .customSanitizer(value => (0, sanitize_html_1.default)(JSON.stringify(value), { allowedTags: [], allowedAttributes: {} })),
    (0, express_validator_1.body)('variations')
        .optional()
        .isArray().withMessage('As variações devem ser uma lista.')
        .customSanitizer(value => value.map((variation) => (Object.assign(Object.assign({}, variation), { title: sanitizeText(variation.title), price: variation.price, route_description: sanitizeText(variation.route_description), official_photo: sanitizeText(variation.official_photo) })))),
    (0, express_validator_1.body)('tags')
        .optional()
        .isArray().withMessage('As tags devem ser uma lista de strings.')
        .customSanitizer(value => value.map((tag) => sanitizeText(tag))),
    (0, express_validator_1.body)('maximum_capacity')
        .optional()
        .isInt().withMessage('Capacidade máxima deve ser um número inteiro.')
        .toInt()
];
// Rota para criar um novo evento
router.post("/newevent", checkAuth_1.checkAuth, (0, checkRole_1.checkRole)(["admin", "events_owner"]), validateAndSanitizeEventData, (req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
    const errors = (0, express_validator_1.validationResult)(req);
    // Verifica se há erros de validação
    if (!errors.isEmpty()) {
        console.log("Erros de validação:", errors.array());
        return next((0, http_errors_1.default)(400, {
            message: "Erro de validação",
            errors: errors.array()
        }));
    }
    const { title, description, highlight_image, eventstart_datetime, eventend_datetime, opening_datetime, closing_datetime, location_name, address, address_number, address_neighborhood, city, state, country, organizer_name, organizer_site, organizer_phone, general_info, official_photos, rules, general_notice, important_notice, hide_price, status, visibility, sponsors, ads, results, variations, tags, maximum_capacity } = req.body;
    // Verifica campos obrigatórios
    if (!title || !eventstart_datetime || !eventend_datetime || !variations || variations.length === 0) {
        return next((0, http_errors_1.default)(400, "Preencha os campos obrigatórios: título, datas e ao menos uma variação do evento."));
    }
    const userId = req.user.id;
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
        const eventResult = yield db_1.default.promise().query(eventQuery, eventValues);
        // A resposta é um array, então acessamos o primeiro elemento e pegamos o `insertId`
        const eventId = eventResult[0].insertId;
        console.log("Evento inserido com ID:", eventId);
        // Inserção de variações
        if (variations.length > 0) {
            const variationQueries = variations.map((variation) => {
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
                return db_1.default.promise().query(modQuery, modValues);
            });
            yield Promise.all(variationQueries);
        }
        // Inserção de tags
        if (tags && tags.length > 0) {
            const tagQueries = tags.map((tag) => {
                return db_1.default.promise().query('INSERT IGNORE INTO tags (name) VALUES (?)', [tag])
                    .then((tagResult) => {
                    const tagId = tagResult[0].insertId;
                    if (tagId) {
                        return db_1.default.promise().query('INSERT INTO events_tags (event_id, tag_id) VALUES (?, ?)', [eventId, tagId]);
                    }
                    else {
                        return db_1.default.promise().query('SELECT id FROM tags WHERE name = ?', [tag])
                            .then((rows) => {
                            if (rows.length > 0) {
                                const existingTagId = rows[0].id;
                                return db_1.default.promise().query('INSERT INTO events_tags (event_id, tag_id) VALUES (?, ?)', [eventId, existingTagId]);
                            }
                        });
                    }
                });
            });
            yield Promise.all(tagQueries);
        }
        res.status(201).json({ message: "Evento cadastrado com sucesso", eventId, userId });
    }
    catch (error) {
        console.error("Erro inesperado:", error.message);
        return next((0, http_errors_1.default)(500, "Erro inesperado ao cadastrar evento"));
    }
}));
// Exporta o router para que possa ser importado em outros arquivos
exports.default = router;
