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
const bcrypt_1 = __importDefault(require("bcrypt"));
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const db_1 = __importDefault(require("../database/db"));
const dotenv_1 = __importDefault(require("dotenv"));
const express_rate_limit_1 = __importDefault(require("express-rate-limit"));
const nodemailer_1 = __importDefault(require("nodemailer"));
const express_validator_1 = require("express-validator");
//middlewares
const checkAuth_1 = require("../middlewares/checkAuth");
const checkRole_1 = require("../middlewares/checkRole");
//helpers
const dateUtils_1 = require("../helpers/dateUtils");
//importar rotas 
const _1login_1 = __importDefault(require("./1login"));
const _2logout_1 = __importDefault(require("./2logout"));
const _3newuser_1 = __importDefault(require("./3newuser"));
const _4useredit_1 = __importDefault(require("./4useredit"));
const _5userrole_1 = __importDefault(require("./5userrole"));
const _6userdelete_1 = __importDefault(require("./6userdelete"));
const _7newevent_1 = __importDefault(require("./7newevent"));
dotenv_1.default.config();
const router = express_1.default.Router();
const JWT_SECRET = process.env.JWT_SECRET || "blackrun";
// Usando as rotas
router.use('/', _1login_1.default);
router.use('/', _2logout_1.default);
router.use('/', _3newuser_1.default);
router.use('/', _4useredit_1.default);
router.use('/', _5userrole_1.default);
router.use('/', _6userdelete_1.default);
router.use('/', _7newevent_1.default);
// Middleware de validação e sanitização
const editVariationsValidation = [
    (0, express_validator_1.body)('variations')
        .isArray({ min: 1 })
        .withMessage('É necessário fornecer pelo menos uma variação.'),
    // Valida cada item do array de variações
    (0, express_validator_1.body)('variations.*.id')
        .notEmpty().withMessage('O ID da variação é obrigatório.')
        .isNumeric().withMessage('O ID da variação deve ser numérico.'),
    (0, express_validator_1.body)('variations.*.title')
        .optional()
        .trim()
        .matches(/^[a-zA-Z0-9\s]*$/).withMessage('O título deve conter apenas letras, números e espaços.'),
    (0, express_validator_1.body)('variations.*.route_description')
        .optional()
        .trim()
        .matches(/^[a-zA-Z0-9\s]*$/).withMessage('A descrição deve conter apenas letras, números e espaços.'),
    (0, express_validator_1.body)('variations.*.price')
        .optional()
        .isFloat({ gt: 0 }).withMessage('O preço deve ser um número positivo.'),
    (0, express_validator_1.body)('variations.*.official_photo')
        .optional()
        .isString().withMessage('A URL da foto oficial deve ser uma string.'),
    (0, express_validator_1.body)('variations.*.tickets_available')
        .optional()
        .isInt({ min: 0 }).withMessage('Ingressos disponíveis devem ser um número inteiro igual ou maior que zero.')
];
router.put("/variations/edit/:id", checkAuth_1.checkAuth, (0, checkRole_1.checkRole)(["admin", "events_owner"]), editVariationsValidation, (req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
    const { id } = req.params; // id do evento
    const requester = req.user;
    const requesterRole = requester.role;
    const requesterId = requester.id;
    const roleHierarchy = {
        "admin": 2,
        "events_owner": 1,
        "user": 0
    };
    if (roleHierarchy[requesterRole] < 1) {
        return next((0, http_errors_1.default)(403, "Você não tem permissão para editar variações de eventos."));
    }
    if (requesterRole === "events_owner") {
        try {
            const ownerId = yield getEventOwnerId(id);
            if (ownerId !== requesterId) {
                return next((0, http_errors_1.default)(403, "Você só pode editar as variações de seus próprios eventos."));
            }
        }
        catch (err) {
            return next((0, http_errors_1.default)(500, "Erro ao verificar o proprietário do evento."));
        }
    }
    // Função para editar variações
    editEventVariations();
    function getEventOwnerId(eventId) {
        return __awaiter(this, void 0, void 0, function* () {
            return new Promise((resolve, reject) => {
                db_1.default.query("SELECT owner_event FROM events WHERE id = ?", [eventId], (err, results) => {
                    if (err)
                        return reject(err);
                    if (results.length === 0)
                        return reject(new Error("Evento não encontrado"));
                    resolve(results[0].owner_event);
                });
            });
        });
    }
    // Função de atualização de variações
    function editEventVariations() {
        return __awaiter(this, void 0, void 0, function* () {
            const { variations } = req.body; // Variáveis de variação enviadas no corpo da requisição
            if (!variations || variations.length === 0) {
                return next((0, http_errors_1.default)(400, "Nenhuma variação fornecida para atualização."));
            }
            const updatePromises = variations.map((variation) => {
                const { id: variationId, title, price, route_description, official_photo, tickets_available } = variation;
                if (!variationId) {
                    return next((0, http_errors_1.default)(400, "O ID da variação é necessário."));
                }
                // Verifica se a variação existe no banco de dados
                return new Promise((resolve, reject) => {
                    const variationQuery = 'SELECT id FROM variations WHERE id = ? AND event_id = ?';
                    db_1.default.query(variationQuery, [variationId, id], (err, results) => {
                        if (err)
                            return reject(err);
                        if (results.length === 0) {
                            return reject((0, http_errors_1.default)(404, `Variação com ID ${variationId} não encontrada para o evento.`));
                        }
                        // Cria a query de atualização com base nos campos fornecidos
                        let updateFields = [];
                        let updateValues = [];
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
                            return reject((0, http_errors_1.default)(400, "Nenhum campo foi fornecido para atualização."));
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
                        db_1.default.query(updateVariationQuery, updateValues, (err, result) => {
                            if (err)
                                return reject(err);
                            if (result.affectedRows === 0) {
                                return reject((0, http_errors_1.default)(404, "Variação não encontrada ou não foi modificada"));
                            }
                            resolve(result);
                        });
                    });
                });
            });
            try {
                yield Promise.all(updatePromises); // Espera todas as atualizações serem feitas
                res.status(200).json({ message: "Variações atualizadas com sucesso!" });
            }
            catch (err) {
                next(err);
            }
        });
    }
}));
// Middleware de validação e sanitização
const editTagsValidation = [
    (0, express_validator_1.body)('tags')
        .isArray({ min: 1 }).withMessage('É necessário fornecer pelo menos uma tag.')
        .custom((tags) => {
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
router.put("/tags/edit/:id", checkAuth_1.checkAuth, (0, checkRole_1.checkRole)(["admin", "events_owner"]), editTagsValidation, (req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
    const { id } = req.params; // id do evento
    const requester = req.user;
    const requesterRole = requester.role;
    const requesterId = requester.id;
    const roleHierarchy = {
        "admin": 2,
        "events_owner": 1,
        "user": 0
    };
    if (roleHierarchy[requesterRole] < 1) {
        return next((0, http_errors_1.default)(403, "Você não tem permissão para editar tags de eventos."));
    }
    if (requesterRole === "events_owner") {
        try {
            const ownerId = yield getEventOwnerId(id);
            if (ownerId !== requesterId) {
                return next((0, http_errors_1.default)(403, "Você só pode editar as tags de seus próprios eventos."));
            }
        }
        catch (err) {
            return next((0, http_errors_1.default)(500, "Erro ao verificar o proprietário do evento."));
        }
    }
    // Função para editar tags
    yield editEventTags();
    function getEventOwnerId(eventId) {
        return __awaiter(this, void 0, void 0, function* () {
            return new Promise((resolve, reject) => {
                db_1.default.query("SELECT owner_event FROM events WHERE id = ?", [eventId], (err, results) => {
                    if (err)
                        return reject(err);
                    if (results.length === 0)
                        return reject(new Error("Evento não encontrado"));
                    resolve(results[0].owner_event);
                });
            });
        });
    }
    function editEventTags() {
        return __awaiter(this, void 0, void 0, function* () {
            const { tags } = req.body; // Tags enviadas no corpo da requisição
            if (!tags || tags.length === 0) {
                return next((0, http_errors_1.default)(400, "Nenhuma tag fornecida para atualização."));
            }
            const updatePromises = tags.map((tag) => {
                const { tagId, newName } = tag;
                if (!tagId || !newName) {
                    return next((0, http_errors_1.default)(400, "O ID e o novo nome da tag são necessários."));
                }
                // Verifica se a tag está relacionada ao evento
                return new Promise((resolve, reject) => {
                    const tagQuery = `
          SELECT t.id 
          FROM tags t
          JOIN events_tags et ON t.id = et.tag_id
          WHERE t.id = ? AND et.event_id = ?
        `;
                    db_1.default.query(tagQuery, [tagId, id], (err, results) => {
                        if (err)
                            return reject(err);
                        if (results.length === 0) {
                            return reject((0, http_errors_1.default)(403, `A tag com ID ${tagId} não pertence ao evento ${id}, ou não existe.`));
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
                        db_1.default.query(updateTagQuery, [newName, requesterId, tagId], (err, result) => {
                            if (err)
                                return reject(err);
                            if (result.affectedRows === 0) {
                                return reject((0, http_errors_1.default)(404, "Tag não encontrada ou não foi modificada"));
                            }
                            resolve(result);
                        });
                    });
                });
            });
            try {
                yield Promise.all(updatePromises); // Espera todas as atualizações serem feitas
                res.status(200).json({ message: "Tags atualizadas com sucesso!" });
            }
            catch (err) {
                next(err);
            }
        });
    }
}));
//deletar evento
router.delete("/delevent/:id", checkAuth_1.checkAuth, (req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
    const eventId = req.params.id;
    const requester = req.user;
    const requesterRole = requester.role;
    const requesterId = requester.id;
    if (!eventId || isNaN(Number(eventId))) {
        return next((0, http_errors_1.default)(400, "ID do evento inválido."));
    }
    const roleHierarchy = {
        "admin": 2,
        "events_owner": 1,
        "user": 0
    };
    if (roleHierarchy[requesterRole] < 1) {
        return next((0, http_errors_1.default)(403, "Você não tem permissão para deletar eventos."));
    }
    try {
        const ownerId = yield new Promise((resolve, reject) => {
            db_1.default.query("SELECT owner_event FROM events WHERE id = ?", [eventId], (err, results) => {
                if (err)
                    return reject(err);
                if (results.length === 0)
                    return resolve(null);
                resolve(results[0].owner_event);
            });
        });
        if (!ownerId) {
            return next((0, http_errors_1.default)(404, "Evento não encontrado."));
        }
        if (requesterRole === "events_owner" && ownerId !== requesterId) {
            return next((0, http_errors_1.default)(403, "Você só pode deletar eventos que você criou."));
        }
        // Deletar relacionamentos com tags
        yield new Promise((resolve, reject) => {
            db_1.default.query("DELETE FROM events_tags WHERE event_id = ?", [eventId], (err) => {
                if (err)
                    return reject(err);
                resolve();
            });
        });
        // Deletar variações
        yield new Promise((resolve, reject) => {
            db_1.default.query("DELETE FROM variations WHERE event_id = ?", [eventId], (err) => {
                if (err)
                    return reject(err);
                resolve();
            });
        });
        // Deletar evento principal
        yield new Promise((resolve, reject) => {
            db_1.default.query("DELETE FROM events WHERE id = ?", [eventId], (err) => {
                if (err)
                    return reject(err);
                resolve();
            });
        });
        // Limpar tags órfãs
        yield new Promise((resolve, reject) => {
            db_1.default.query(`
                DELETE FROM tags
                WHERE id NOT IN (SELECT DISTINCT tag_id FROM events_tags)
            `, (err) => {
                if (err)
                    return reject(err);
                resolve();
            });
        });
        res.status(200).json({
            message: "Evento e dados relacionados deletados com sucesso.",
            eventId,
            deletedBy: requesterId
        });
    }
    catch (error) {
        console.error("Erro ao deletar evento:", error.message);
        return next((0, http_errors_1.default)(500, "Erro inesperado ao deletar evento."));
    }
}));
//api de busca
router.get("/search", (req, res, next) => {
    const term = req.query.term || "";
    const tags = req.query.tags || "";
    const date = req.query.date || "";
    const filters = [];
    const values = [];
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
    db_1.default.query(query, values, (err, rows) => {
        if (err) {
            console.error("Erro ao buscar eventos:", err.message);
            return next((0, http_errors_1.default)(500, "Erro ao buscar eventos"));
        }
        if (rows.length === 0) {
            return next((0, http_errors_1.default)(404, "Nenhum evento encontrado"));
        }
        const formatDate = (dateInput) => {
            const date = new Date(dateInput);
            if (isNaN(date.getTime()))
                return "Data inválida";
            const day = String(date.getDate()).padStart(2, "0");
            const month = String(date.getMonth() + 1).padStart(2, "0");
            const year = date.getFullYear();
            return `${day}/${month}/${year}`;
        };
        const formattedEvents = rows.map((event) => ({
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
router.get("/events", (req, res) => {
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
    db_1.default.query(query, (err, rows) => {
        if (err)
            return res.status(500).json({ error: "Erro ao buscar eventos" });
        if (rows.length === 0) {
            return res.status(404).json({ error: "Nenhum evento encontrado" });
        }
        // Formatando as datas dos eventos retornados
        const formattedEvents = rows.map((event) => ({
            id: event.id,
            title: event.title,
            highlight_image: event.highlight_image,
            start_date: (0, dateUtils_1.formatDate)(event.eventstart_datetime),
            end_date: (0, dateUtils_1.formatDate)(event.eventend_datetime),
            opening_datetime: (0, dateUtils_1.formatDate)(event.opening_datetime),
            closing_datetime: (0, dateUtils_1.formatDate)(event.closing_datetime),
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
router.get("/events/future", (req, res, next) => {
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
    db_1.default.query(query, (err, rows) => {
        if (err)
            return next((0, http_errors_1.default)(500, "Erro ao buscar eventos futuros"));
        if (rows.length === 0) {
            return next((0, http_errors_1.default)(404, "Nenhum evento futuro encontrado"));
        }
        // Formatando as datas dos eventos retornados
        const formattedEvents = rows.map((event) => ({
            id: event.id,
            title: event.title,
            highlight_image: event.highlight_image,
            start_date: (0, dateUtils_1.formatDate)(event.eventstart_datetime),
            end_date: (0, dateUtils_1.formatDate)(event.eventend_datetime),
            opening_datetime: (0, dateUtils_1.formatDate)(event.opening_datetime),
            closing_datetime: (0, dateUtils_1.formatDate)(event.closing_datetime),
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
router.get("/events/past", (req, res, next) => {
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
    db_1.default.query(query, (err, rows) => {
        if (err)
            return next((0, http_errors_1.default)(500, "Erro ao buscar eventos passados"));
        if (rows.length === 0) {
            return next((0, http_errors_1.default)(404, "Nenhum evento passado encontrado"));
        }
        // Formatando as datas dos eventos retornados
        const formattedEvents = rows.map((event) => ({
            id: event.id,
            title: event.title,
            highlight_image: event.highlight_image,
            start_date: (0, dateUtils_1.formatDate)(event.eventstart_datetime),
            end_date: (0, dateUtils_1.formatDate)(event.eventend_datetime),
            opening_datetime: (0, dateUtils_1.formatDate)(event.opening_datetime),
            closing_datetime: (0, dateUtils_1.formatDate)(event.closing_datetime),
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
router.get("/event/:id", (req, res, next) => {
    const { id } = req.params; // Pega o ID do evento pela URL
    // Query para pegar os dados do evento específico
    db_1.default.query(`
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
        WHERE id = ?`, [id], (err, rows) => {
        if (err)
            return next((0, http_errors_1.default)(500, "Erro interno ao buscar evento"));
        // Se o evento não for encontrado
        if (rows.length === 0) {
            return next((0, http_errors_1.default)(404, "Evento não encontrado"));
        }
        const event = rows[0];
        // Formatando os dados do evento com as datas e endereço detalhado
        const formattedEvent = {
            id: event.id,
            title: event.title,
            start_date: (0, dateUtils_1.formatDate)(event.eventstart_datetime),
            end_date: (0, dateUtils_1.formatDate)(event.eventend_datetime),
            opening_datetime: (0, dateUtils_1.formatDate)(event.opening_datetime),
            closing_datetime: (0, dateUtils_1.formatDate)(event.closing_datetime),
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
const contactRateLimiter = (0, express_rate_limit_1.default)({
    windowMs: 15 * 60 * 1000,
    max: 5,
    handler: (req, res, next, options) => {
        return res.status(options.statusCode).json({
            status: options.statusCode,
            error: 'Too Many Requests',
            message: 'Muitas tentativas. Tente novamente em 15 minutos.'
        });
    }
});
const contactValidation = [
    (0, express_validator_1.body)('name')
        .trim()
        .isLength({ min: 3, max: 50 }).withMessage('O nome deve ter entre 3 e 50 caracteres.')
        .escape(),
    (0, express_validator_1.body)('email')
        .trim()
        .isEmail().withMessage('O e-mail deve ser válido.')
        .isLength({ min: 5, max: 100 }).withMessage('O e-mail deve ter entre 5 e 100 caracteres.')
        .escape(),
    (0, express_validator_1.body)('phone')
        .trim()
        .matches(/^\d{10,11}$/).withMessage('O telefone deve conter apenas números e ter entre 10 e 11 dígitos.')
        .escape(),
    (0, express_validator_1.body)('subject')
        .trim()
        .isLength({ min: 3, max: 100 }).withMessage('O assunto deve ter entre 3 e 100 caracteres.')
        .escape(),
    (0, express_validator_1.body)('comments')
        .optional()
        .trim()
        .escape()
];
router.post("/contact", contactRateLimiter, contactValidation, (req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
    // Verifica erros de validação
    const errors = (0, express_validator_1.validationResult)(req);
    if (!errors.isEmpty()) {
        return next((0, http_errors_1.default)(400, { errors: errors.array() }));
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
    }
    catch (error) {
        console.error("Erro ao gerar link de contato", error);
        return next((0, http_errors_1.default)(500, "Erro ao gerar link de contato"));
    }
}));
// Middleware de validação e sanitização
const addEventResultValidation = [
    (0, express_validator_1.body)('event_id')
        .trim()
        .isInt({ min: 1 }).withMessage('O event_id deve ser um número válido.')
        .escape(),
    (0, express_validator_1.body)('result_title')
        .trim()
        .isLength({ min: 1 }).withMessage('O título do resultado é obrigatório.')
        .escape(),
    (0, express_validator_1.body)('pdf_link')
        .trim()
        .isURL().withMessage('O link do PDF não é válido.')
        .escape()
];
// Rota para adicionar resultados de evento
router.post("/addeventresult", checkAuth_1.checkAuth, (0, checkRole_1.checkRole)(["admin", "events_owner"]), addEventResultValidation, (req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
    const errors = (0, express_validator_1.validationResult)(req);
    if (!errors.isEmpty()) {
        return next((0, http_errors_1.default)(400, { errors: errors.array() }));
    }
    const { event_id, result_title, pdf_link } = req.body;
    const userId = req.user.id; // ID do usuário logado
    const requesterRole = req.user.role; // Papel do usuário logado
    // Verifica se o evento existe
    const checkEventQuery = `SELECT id, owner_event, results FROM events WHERE id = ?`;
    db_1.default.query(checkEventQuery, [event_id], (err, rows) => {
        if (err) {
            console.error("Erro ao verificar evento:", err.message);
            return next((0, http_errors_1.default)(500, "Erro ao verificar evento"));
        }
        if (rows.length === 0) {
            return next((0, http_errors_1.default)(404, "Evento não encontrado"));
        }
        const event = rows[0];
        // Verificação para garantir que 'events_owner' só pode adicionar resultados aos eventos que ele criou
        if (requesterRole === "events_owner" && event.owner_event !== userId) {
            return next((0, http_errors_1.default)(403, "Você não tem permissão para adicionar resultados a este evento"));
        }
        // Verificar se já existem resultados
        let newResults = [
            { title: result_title, pdf: pdf_link }
        ];
        // Se já houver resultados, substituímos todos os valores atuais por um novo conjunto
        if (event.results && event.results.length > 0) {
            newResults = [
                { title: result_title, pdf: pdf_link } // Substituímos o valor atual
            ];
        }
        // Atualiza o campo "results" com o novo valor ou substitui os existentes
        const updateResultsQuery = `
      UPDATE events
      SET results = ?
      WHERE id = ?
    `;
        const updateResultsValues = [JSON.stringify(newResults), event_id];
        db_1.default.query(updateResultsQuery, updateResultsValues, (err, result) => {
            if (err) {
                console.error("Erro ao atualizar resultados:", err.message);
                return next((0, http_errors_1.default)(500, "Erro ao atualizar resultados do evento"));
            }
            console.log(`Resultado do evento ${event_id} atualizado com sucesso.`);
            res.status(200).json({ message: "Resultado do evento atualizado com sucesso", event_id });
        });
    });
}));
//rota retorna anunciantes
router.get("/event/sponsors/:id", (req, res, next) => {
    const { id } = req.params; // Pega o ID do evento pela URL
    // Query para pegar os patrocinadores do evento específico
    db_1.default.query(`
      SELECT sponsors 
      FROM events 
      WHERE id = ?`, [id], (err, rows) => {
        if (err)
            return next((0, http_errors_1.default)(500, "Erro interno ao buscar patrocinadores"));
        // Se o evento não for encontrado
        if (rows.length === 0) {
            return next((0, http_errors_1.default)(404, "Evento não encontrado"));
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
router.get("/event/ads/:id", (req, res, next) => {
    const { id } = req.params; // Pega o ID do evento pela URL
    // Query para pegar os anúncios do evento específico
    db_1.default.query(`
      SELECT ads 
      FROM events 
      WHERE id = ?`, [id], (err, rows) => {
        if (err)
            return next((0, http_errors_1.default)(500, "Erro interno ao buscar anúncios"));
        // Se o evento não for encontrado
        if (rows.length === 0) {
            return next((0, http_errors_1.default)(404, "Evento não encontrado"));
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
const forgotPasswordLimiter = (0, express_rate_limit_1.default)({
    windowMs: 15 * 60 * 1000,
    max: 5,
    handler: (req, res, next, options) => {
        return res.status(options.statusCode).json({
            status: options.statusCode,
            error: 'Too Many Requests',
            message: 'Muitas tentativas. Tente novamente em 15 minutos.'
        });
    }
});
// Middleware de validação e sanitização
const forgotPasswordValidation = [
    (0, express_validator_1.body)('email')
        .trim() // Remove espaços em branco no começo e no fim
        .isEmail().withMessage('Email inválido') // Verifica se é um email válido
        .normalizeEmail() // Normaliza o email para um formato padrão
];
// Rota de esqueci a senha
router.post("/forgot-password", forgotPasswordLimiter, forgotPasswordValidation, (req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
    // Verifica erros de validação
    const errors = (0, express_validator_1.validationResult)(req);
    if (!errors.isEmpty()) {
        return next((0, http_errors_1.default)(400, { errors: errors.array() }));
    }
    const { email } = req.body;
    try {
        if (!email) {
            return next((0, http_errors_1.default)(400, "Email é obrigatório"));
        }
        // Verifica se o e-mail existe no banco
        const [results] = yield db_1.default.promise().query("SELECT * FROM users WHERE email = ?", [email]);
        // Sempre responde igual, mesmo se o e-mail não existir
        res.json({
            message: "Se o e-mail estiver cadastrado, você receberá um link de recuperação.",
        });
        if (results.length === 0)
            return; // Se o e-mail não existir, nada é feito
        const user = results[0];
        // Invalida tokens anteriores de reset de senha para o usuário
        yield db_1.default.promise().query("DELETE FROM tokens WHERE user_id = ? AND type = 'reset_password'", [user.id]);
        // Gera o token de reset de senha
        const token = jsonwebtoken_1.default.sign({ id: user.id, email: user.email, type: "reset_password" }, JWT_SECRET, { expiresIn: "1h" } // Expira em 1 hora
        );
        // Adiciona o novo token à tabela de tokens
        yield db_1.default.promise().query("INSERT INTO tokens (user_id, token, type) VALUES (?, ?, ?)", [user.id, token, 'reset_password']);
        // Gera o link de reset de senha
        const resetLink = `${FRONTEND_URL.replace(/\/$/, '')}/resetar-senha?token=${token}`;
        // Configuração do transporte para envio de e-mail
        const transporter = nodemailer_1.default.createTransport({
            service: 'gmail',
            auth: {
                user: process.env.EMAIL_USER,
                pass: process.env.EMAIL_PASS,
            },
        });
        // Envia o e-mail com o link de recuperação
        yield transporter.sendMail({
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
    }
    catch (error) {
        console.error("Erro em /forgot-password:", error);
        return next((0, http_errors_1.default)(500, "Erro interno ao enviar e-mail de recuperação"));
    }
}));
// Middleware de rate limiter
const resetPasswordLimiter = (0, express_rate_limit_1.default)({
    windowMs: 15 * 60 * 1000,
    max: 5,
    handler: (req, res, next, options) => {
        return res.status(options.statusCode).json({
            status: options.statusCode,
            error: 'Too Many Requests',
            message: 'Muitas tentativas. Tente novamente em 15 minutos.'
        });
    }
});
// Middleware de validação e sanitização para reset de senha
const resetPasswordValidation = [
    (0, express_validator_1.body)('token')
        .notEmpty().withMessage('Token é obrigatório')
        .trim(),
    (0, express_validator_1.body)('newPassword')
        .notEmpty().withMessage('Nova senha é obrigatória')
        .trim()
        .isLength({ min: 8 }).withMessage('A nova senha deve ter no mínimo 8 caracteres')
        .matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,}$/).withMessage('A nova senha deve conter pelo menos uma letra maiúscula, uma minúscula, um número e um símbolo.')
];
// Rota de reset de senha
router.post("/reset-password", resetPasswordLimiter, resetPasswordValidation, (req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
    // Verifica erros de validação
    const errors = (0, express_validator_1.validationResult)(req);
    if (!errors.isEmpty()) {
        return next((0, http_errors_1.default)(400, { errors: errors.array() }));
    }
    const { token, newPassword } = req.body;
    try {
        if (!token || !newPassword) {
            return next((0, http_errors_1.default)(400, "Token e nova senha são obrigatórios."));
        }
        // Verifica se o token existe e está válido (a expiração será automaticamente verificada pelo JWT)
        const [tokenResults] = yield db_1.default.promise().query("SELECT * FROM tokens WHERE token = ? AND type = 'reset_password'", [token]);
        if (tokenResults.length === 0) {
            return next((0, http_errors_1.default)(400, "Token inválido ou expirado."));
        }
        const decoded = jsonwebtoken_1.default.verify(token, JWT_SECRET);
        if (decoded.type !== "reset_password") {
            return next((0, http_errors_1.default)(400, "Token inválido para redefinição de senha."));
        }
        const userId = decoded.id;
        // Criptografa a nova senha
        const hashedPassword = yield bcrypt_1.default.hash(newPassword, 10);
        // Atualiza a senha no banco de dados
        yield db_1.default.promise().query("UPDATE users SET password = ? WHERE id = ?", [hashedPassword, userId]);
        // Marca o token como usado (não é mais necessário, mas podemos marcar no banco para fins de controle)
        yield db_1.default.promise().query("DELETE FROM tokens WHERE token = ? AND type = 'reset_password'", [token]);
        res.json({ message: "Senha redefinida com sucesso!" });
    }
    catch (err) {
        console.error("Erro em /reset-password:", err);
        if (err.name === "TokenExpiredError") {
            return next((0, http_errors_1.default)(401, "Token expirado."));
        }
        return next((0, http_errors_1.default)(500, "Erro interno ao redefinir a senha."));
    }
}));
// Buscar todos os eventos retorna tudo sem filtro
// router.get("/eventos", (req: Request, res: Response) => {
//     db.query("SELECT * FROM events", (err: QueryError | null, rows: any[]) => {
//         if (err) return res.status(500).json({ error: "Erro ao buscar eventos" });
//         const total = rows.length;
//         res.json({ events: rows, total });
//     });
// });
exports.default = router;
