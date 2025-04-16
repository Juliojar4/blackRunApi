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
const sanitizeFields = [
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
        .isArray().withMessage('Os patrocinadores devem ser uma lista de strings.')
        .customSanitizer(value => value.map((sponsor) => sanitizeText(sponsor))),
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
// Rota de atualização do evento
router.put("/events/edit/:id", checkAuth_1.checkAuth, // Verifica se o usuário está autenticado
(0, checkRole_1.checkRole)(["admin", "events_owner"]), // Verifica a permissão do usuário
sanitizeFields, // Aplica a validação e sanitização dos dados
(req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
    const { id } = req.params;
    const requester = req.user;
    const requesterRole = requester.role;
    const requesterId = requester.id;
    const roleHierarchy = {
        "admin": 2,
        "events_owner": 1,
        "user": 0
    };
    // Verifica se o requester tem permissão para editar
    if (roleHierarchy[requesterRole] < 1) {
        return next((0, http_errors_1.default)(403, "Você não tem permissão para editar eventos."));
    }
    if (requesterRole === "events_owner") {
        try {
            const ownerId = yield getEventOwnerId(id);
            if (ownerId !== requesterId) {
                return next((0, http_errors_1.default)(403, "Você só pode editar seus próprios eventos."));
            }
        }
        catch (err) {
            return next((0, http_errors_1.default)(500, "Erro ao verificar o proprietário do evento."));
        }
    }
    // Atualiza o evento
    const data = req.body;
    const restrictedFields = ["owner_event", "create_at", "update_at"];
    for (const field of restrictedFields)
        delete data[field];
    const updateFields = Object.entries(data).filter(([_, v]) => v !== undefined && v !== null);
    if (updateFields.length === 0) {
        return next((0, http_errors_1.default)(400, "Nenhum campo válido fornecido para atualização."));
    }
    const setClause = updateFields.map(([k]) => `${k} = ?`).join(", ");
    const values = updateFields.map(([_, v]) => typeof v === "object" ? JSON.stringify(v) : v);
    values.push(requester.id, id); // updated_by e id
    const query = `
      UPDATE events SET ${setClause}, updated_by = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `;
    db_1.default.query(query, values, (err, result) => {
        if (err)
            return next((0, http_errors_1.default)(500, "Erro ao atualizar evento."));
        // Ajustando para o tipo correto
        if (result.affectedRows === 0) {
            return next((0, http_errors_1.default)(404, "Evento não encontrado."));
        }
        res.status(200).json({ message: "Evento atualizado com sucesso!", id });
    });
}));
function getEventOwnerId(eventId) {
    return new Promise((resolve, reject) => {
        db_1.default.query("SELECT owner_event FROM events WHERE id = ?", [eventId], (err, results) => {
            if (err)
                return reject(err);
            if (!results.length)
                return reject(new Error("Evento não encontrado"));
            resolve(results[0].owner_event);
        });
    });
}
// Exporta o router para que possa ser importado em outros arquivos
exports.default = router;
