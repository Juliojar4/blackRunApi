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
const checkAuth_1 = require("./../middlewares/checkAuth");
const checkRole_1 = require("./../middlewares/checkRole");
//helpers
const dateUtils_1 = require("./../helpers/dateUtils");
dotenv_1.default.config();
const router = express_1.default.Router();
const JWT_SECRET = process.env.JWT_SECRET || "blackrun";
//sanetizar
// Middleware de validação e sanitização
const loginValidation = [
    (0, express_validator_1.body)('email')
        .trim()
        .isEmail().withMessage('Email inválido')
        .normalizeEmail(),
    (0, express_validator_1.body)('password')
        .trim()
        .isLength({ min: 8 }).withMessage('Senha muito curta'),
    (0, express_validator_1.body)('deviceType')
        .optional()
        .trim()
        .isIn(['web_login', 'mobile_login']).withMessage('Tipo de dispositivo inválido')
];
// Rotas
router.get("/", (req, res) => {
    const userName = req.session.userName || null; // Primeiro nome
    const userLastName = req.session.userLastName || null; // Sobrenome
    res.json({
        title: "Blackrun",
        userName,
        userLastName // Retorna o sobrenome
    });
});
// Rate limiter
const loginLimiter = (0, express_rate_limit_1.default)({
    windowMs: 15 * 60 * 1000,
    max: 5,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req, res, next, options) => {
        return res.status(options.statusCode).json({
            status: options.statusCode,
            error: "Too Many Requests",
            message: "Muitas tentativas de login. Tente novamente em 15 minutos."
        });
    }
});
// Rota de login
router.post("/login", loginLimiter, loginValidation, (req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
    // Verifica erros de validação
    const errors = (0, express_validator_1.validationResult)(req);
    if (!errors.isEmpty()) {
        return next((0, http_errors_1.default)(400, { errors: errors.array() }));
    }
    const { email, password, deviceType } = req.body;
    try {
        const query = "SELECT * FROM users WHERE email = ?";
        const [results] = yield db_1.default.promise().query(query, [email]);
        if (results.length === 0) {
            return next((0, http_errors_1.default)(401, "Verifique seus dados"));
        }
        const user = results[0];
        if (!user.password) {
            return next((0, http_errors_1.default)(401, "Senha não encontrada"));
        }
        const match = yield bcrypt_1.default.compare(password, user.password);
        if (!match) {
            return next((0, http_errors_1.default)(401, "Senha incorreta"));
        }
        const tokenType = deviceType === 'mobile_login' ? 'mobile_login' : 'web_login';
        const expiresIn = tokenType === 'mobile_login' ? '365d' : '90d';
        const token = jsonwebtoken_1.default.sign({
            id: user.id,
            name: user.first_name,
            role: user.role,
            type: tokenType
        }, JWT_SECRET, { expiresIn });
        req.session.userId = user.id;
        req.session.userName = user.first_name;
        req.session.userLastName = user.last_name;
        if (tokenType === 'web_login') {
            res.cookie("token", token, {
                httpOnly: true,
                secure: process.env.NODE_ENV === "production",
                sameSite: 'strict',
                maxAge: 90 * 24 * 60 * 60 * 1000 // 90 dias
            });
        }
        res.json({
            message: "Login realizado com sucesso",
            token,
            user: {
                id: user.id,
                name: user.first_name,
                last_name: user.last_name,
                role: user.role
            }
        });
    }
    catch (error) {
        if (error.status)
            return next(error);
        console.error(error);
        return next((0, http_errors_1.default)(500, "Erro interno ao fazer login"));
    }
}));
router.get("/logout", (req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        // Limpa o cookie de login
        res.clearCookie("token", {
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            sameSite: 'strict'
        });
        // Limpa a sessão do servidor
        req.session.destroy((err) => {
            if (err) {
                return next((0, http_errors_1.default)(500, "Erro ao finalizar a sessão"));
            }
            res.json({ message: "Logout realizado com sucesso" });
        });
    }
    catch (err) {
        console.error(err);
        return next((0, http_errors_1.default)(500, "Erro interno ao fazer logout"));
    }
}));
// Registro Completo
router.post("/newuser", (req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
    const { first_name, last_name, email, password } = req.body;
    // Regex e validações
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    // Regex para senha com 8 caracteres, 1 letra minúscula, 1 letra maiúscula, 1 número, 1 símbolo
    const passwordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[!@#$%^&*(),.?":{}|<>])[a-zA-Z\d!@#$%^&*(),.?":{}|<>]{8,}$/;
    const userRole = "user"; // sempre será usuário por padrão
    // Validações
    if (!first_name || first_name.length < 3 || first_name.length > 50 ||
        !last_name || last_name.length < 3 || last_name.length > 50 ||
        !email || !emailRegex.test(email) || email.length < 5 || email.length > 100 ||
        !password || !passwordRegex.test(password)) {
        // Verificar se o problema é com a senha
        if (!password) {
            return next((0, http_errors_1.default)(400, "A senha é obrigatória."));
        }
        if (password.length < 8) {
            return next((0, http_errors_1.default)(400, "A senha deve ter pelo menos 8 caracteres."));
        }
        if (!/[a-z]/.test(password)) {
            return next((0, http_errors_1.default)(400, "A senha deve conter pelo menos uma letra minúscula."));
        }
        if (!/[A-Z]/.test(password)) {
            return next((0, http_errors_1.default)(400, "A senha deve conter pelo menos uma letra maiúscula."));
        }
        if (!/\d/.test(password)) {
            return next((0, http_errors_1.default)(400, "A senha deve conter pelo menos um número."));
        }
        if (!/[!@#$%^&*(),.?":{}|<>]/.test(password)) {
            return next((0, http_errors_1.default)(400, "A senha deve conter pelo menos um símbolo especial."));
        }
        return next((0, http_errors_1.default)(400, "Dados inválidos ou incompletos."));
    }
    try {
        // Primeiro, verificar se o email já existe
        const checkEmailQuery = "SELECT id FROM users WHERE email = ?";
        db_1.default.query(checkEmailQuery, [email], (err, result) => {
            if (err) {
                console.error("Error checking email:", err);
                return next((0, http_errors_1.default)(500, "Erro ao verificar se o email é válido."));
            }
            if (result.length > 0) {
                // Email já existe, retorna erro 409
                return next((0, http_errors_1.default)(409, "Não foi possível criar conta com esse email."));
            }
            // Se o email não existe, continua com a criação do usuário
            const hashedPassword = bcrypt_1.default.hashSync(password, 10);
            const query = `
              INSERT INTO users (
                  first_name, last_name, email, password, role
              ) VALUES (?, ?, ?, ?, ?)
          `;
            const values = [
                first_name, last_name, email, hashedPassword, userRole
            ];
            db_1.default.query(query, values, (err) => {
                if (err) {
                    console.error("Error registering user:", err);
                    return next((0, http_errors_1.default)(500, "Erro ao registrar usuário."));
                }
                // Log de sucesso
                console.log(`Novo usuário criado: ${first_name} ${last_name} - Email: ${email}`);
                res.status(201).json({ message: "Usuário registrado com sucesso!" });
            });
        });
    }
    catch (error) {
        console.error("Erro ao criar conta:", error);
        return next((0, http_errors_1.default)(500, "Erro ao criar conta."));
    }
}));
//editar informacoes do usuario
router.put("/user/:id", checkAuth_1.checkAuth, (0, checkRole_1.checkRole)(["admin", "events_owner", "user"]), (req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
    const { id } = req.params;
    const userId = req.user.id; // Agora 'req.user' contém as informações do usuário decodificadas pelo middleware 'checkAuth'
    const requesterRole = req.user.role;
    // Busca o usuário alvo
    db_1.default.query("SELECT role FROM users WHERE id = ?", [id], (err, result) => __awaiter(void 0, void 0, void 0, function* () {
        if (err)
            return next((0, http_errors_1.default)(500, "Erro ao verificar o cargo do usuário alvo"));
        if (result.length === 0)
            return next((0, http_errors_1.default)(404, "Usuário não encontrado"));
        const targetRole = result[0].role;
        // Regras de permissão
        if (userId != id && requesterRole === "user") {
            return next((0, http_errors_1.default)(403, "voce so pode editar a própria conta."));
        }
        if (userId != id && requesterRole === "events_owner") {
            return next((0, http_errors_1.default)(403, "voce so pode editar a própria conta."));
        }
        // admin pode tudo – sem bloqueio
        // Prosseguir com a edição
        const { first_name, last_name, email, password, address, house_number, neighborhood, postal_code, city, state, country, phone, emergency_contact_phone, emergency_contact_name, birth_date, gender, marketing_opt_in } = req.body;
        if (Object.keys(req.body).length === 0) {
            return next((0, http_errors_1.default)(400, "Pelo menos um campo precisa ser enviado para a edição"));
        }
        const passwordRegex = /^(?=.*[A-Za-z])(?=.*\d)[A-Za-z\d]{6,20}$/;
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (first_name && (first_name.length < 3 || first_name.length > 100) ||
            last_name && (last_name.length < 3 || last_name.length > 100) ||
            password && !passwordRegex.test(password) ||
            email && !emailRegex.test(email)) {
            return next((0, http_errors_1.default)(400, "Dados inválidos ou incompletos."));
        }
        const hashedPassword = password ? bcrypt_1.default.hashSync(password, 10) : undefined;
        // Proibido alterar esses campos
        const camposProibidos = ['role', 'created_at', 'updated_at', 'updated_by'];
        for (const campo of camposProibidos) {
            if (req.body.hasOwnProperty(campo)) {
                return next((0, http_errors_1.default)(400, `O campo '${campo}' não pode ser alterado por esta rota.`));
            }
        }
        const updateFields = {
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
            return next((0, http_errors_1.default)(400, "Nenhum campo válido fornecido para atualização."));
        }
        userValues.push(id);
        const updateQuery = `
            UPDATE users SET 
            ${setValues.join(", ")}
            WHERE id = ?
        `;
        db_1.default.query(updateQuery, userValues, (err, result) => {
            if (err) {
                console.error("Erro ao atualizar usuário:", err.message);
                return next((0, http_errors_1.default)(500, "Erro ao atualizar usuário"));
            }
            if (result.affectedRows === 0) {
                return next((0, http_errors_1.default)(404, "Usuário não encontrado"));
            }
            console.log("Usuário atualizado com sucesso:", id);
            res.status(200).json({ message: "Usuário atualizado com sucesso", userId: id });
        });
    }));
}));
//editar permissoes do usuario (usando checkAuth e checkRole)
router.put("/user/role/:id", checkAuth_1.checkAuth, (0, checkRole_1.checkRole)(["admin", "events_owner"]), (req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
    const { id } = req.params;
    const { role } = req.body;
    const requesterRole = req.user.role;
    const requesterId = req.user.id;
    const allowedNewRoles = ["admin", "events_owner", "user"];
    const roleHierarchy = {
        "admin": 3,
        "events_owner": 2,
        "user": 1
    };
    // 1. Verificar se o novo role é permitido
    if (!allowedNewRoles.includes(role)) {
        return next((0, http_errors_1.default)(400, "role invalido."));
    }
    // 2. Impedir user e events_owner de alterar cargos
    if (requesterRole === "user" || requesterRole === "events_owner") {
        return next((0, http_errors_1.default)(403, "Você não tem permissão para alterar cargos."));
    }
    // 3. Buscar o cargo atual do usuário alvo
    db_1.default.query("SELECT role FROM users WHERE id = ?", [id], (err, result) => {
        if (err)
            return next((0, http_errors_1.default)(500, "Erro ao consultar usuário"));
        if (result.length === 0)
            return next((0, http_errors_1.default)(404, "Usuário não encontrado"));
        const targetRole = result[0].role;
        // 5. Atualiza o cargo
        const updateQuery = `
            UPDATE users SET 
            role = ?, 
            updated_by = ?
            WHERE id = ?
        `;
        db_1.default.query(updateQuery, [role, requesterId, id], (err, result) => {
            if (err)
                return next((0, http_errors_1.default)(500, "Erro ao atualizar role do usuário"));
            if (result.affectedRows === 0)
                return next((0, http_errors_1.default)(404, "Usuário não encontrado"));
            console.log(`Role do usuário ${id} atualizado para '${role}' por ${requesterRole} (${requesterId})`);
            res.status(200).json({ message: "Role do usuário atualizado com sucesso", userId: id });
        });
    });
}));
//apagar conta
router.delete("/user/delete/:id", checkAuth_1.checkAuth, (0, checkRole_1.checkRole)(["admin", "events_owner", "user"]), (req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
    const { id } = req.params;
    const requesterRole = req.user.role;
    const requesterId = req.user.id;
    const roleHierarchy = {
        "admin": 3,
        "events_owner": 2,
        "user": 1
    };
    // Busca o role do usuário que será deletado
    db_1.default.query("SELECT role FROM users WHERE id = ?", [id], (err, result) => {
        if (err)
            return next((0, http_errors_1.default)(500, "Erro ao buscar usuário"));
        if (result.length === 0)
            return next((0, http_errors_1.default)(404, "Usuário não encontrado"));
        const targetRole = result[0].role;
        // Verificações de permissão
        if (requesterRole === "user" && requesterId != id) {
            return next((0, http_errors_1.default)(403, "Você só pode deletar a própria conta."));
        }
        if (requesterRole === "events_owner" && requesterId != id) {
            return next((0, http_errors_1.default)(403, "Você só pode deletar a própria conta."));
        }
        // Admin pode deletar qualquer um
        // Executar a exclusão
        db_1.default.query("DELETE FROM users WHERE id = ?", [id], (err, result) => {
            if (err)
                return next((0, http_errors_1.default)(500, "Erro ao deletar usuário"));
            if (result.affectedRows === 0) {
                return next((0, http_errors_1.default)(404, "Usuário não encontrado ou já deletado"));
            }
            console.log(`Usuário com ID ${id} deletado por ${requesterRole} (${requesterId})`);
            res.status(200).json({ message: "Usuário deletado com sucesso", userId: id });
        });
    });
}));
//novo evento
router.post("/newevent", checkAuth_1.checkAuth, (0, checkRole_1.checkRole)(["admin", "events_owner"]), (req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
    const { title, description, highlight_image, eventstart_datetime, eventend_datetime, opening_datetime, closing_datetime, location_name, address, address_number, address_neighborhood, city, state, country, organizer_name, organizer_site, organizer_phone, general_info, official_photos, rules, general_notice, important_notice, hide_price, status, visibility, sponsors, ads, results, variations, tags, maximum_capacity // <- novo campo
     } = req.body;
    console.log("Dados recebidos:", req.body);
    if (!title || !eventstart_datetime || !eventend_datetime || !variations || variations.length === 0) {
        return next((0, http_errors_1.default)(400, "Preencha os campos obrigatórios: título, datas e ao menos uma variacao do evento."));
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
        db_1.default.query(eventQuery, eventValues, (err, result) => {
            if (err) {
                console.error("Erro ao inserir evento:", err.message);
                return next((0, http_errors_1.default)(500, "Erro ao inserir evento: " + err.message));
            }
            const eventId = result.insertId;
            console.log("Evento inserido com ID:", eventId);
            // Inserção de variações
            if (variations.length > 0) {
                variations.forEach((variation, index) => {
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
                    db_1.default.query(modQuery, modValues, (err) => {
                        if (err) {
                            console.error(`Variação ${index + 1} (${title}) falhou:`, err.message);
                        }
                        else {
                            console.log(`Variação ${index + 1} inserida: ${title}`);
                        }
                    });
                });
            }
            // Inserção de tags
            if (tags && tags.length > 0) {
                tags.forEach((tag) => {
                    db_1.default.query(`INSERT IGNORE INTO tags (name) VALUES (?)`, [tag], (err, tagResult) => {
                        if (err) {
                            console.error(`Erro ao criar tag "${tag}":`, err.message);
                        }
                        else {
                            const tagId = tagResult.insertId;
                            if (tagId) {
                                db_1.default.query(`INSERT INTO events_tags (event_id, tag_id) VALUES (?, ?)`, [eventId, tagId]);
                            }
                            else {
                                db_1.default.query(`SELECT id FROM tags WHERE name = ?`, [tag], (err, rows) => {
                                    if (!err && rows.length > 0) {
                                        const existingTagId = rows[0].id;
                                        db_1.default.query(`INSERT INTO events_tags (event_id, tag_id) VALUES (?, ?)`, [eventId, existingTagId]);
                                    }
                                });
                            }
                        }
                    });
                });
            }
            res.status(201).json({ message: "Evento cadastrado com sucesso", eventId, userId });
        });
    }
    catch (error) {
        console.error("Erro inesperado:", error.message);
        return next((0, http_errors_1.default)(500, "Erro inesperado ao cadastrar evento"));
    }
}));
// Editar evento
router.put("/events/edit/:id", checkAuth_1.checkAuth, (0, checkRole_1.checkRole)(["admin", "events_owner"]), (req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
    const { id } = req.params;
    const requester = req.user;
    const requesterRole = requester.role;
    const requesterId = requester.id;
    const roleHierarchy = {
        "admin": 2,
        "events_owner": 1,
        "user": 0
    };
    if (roleHierarchy[requesterRole] < 1) {
        return next((0, http_errors_1.default)(403, "Você não tem permissão para editar eventos."));
    }
    if (requesterRole === "events_owner") {
        try {
            const ownerId = yield getEventOwnerId(id);
            if (ownerId != requesterId) {
                return next((0, http_errors_1.default)(403, "Você só pode editar seus próprios eventos."));
            }
        }
        catch (err) {
            return next((0, http_errors_1.default)(500, "Erro ao verificar o proprietário do evento."));
        }
    }
    editEvent();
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
    function editEvent() {
        const convertToDatabaseFormat = (date) => {
            const dateObj = new Date(date);
            if (isNaN(dateObj.getTime()))
                throw new Error("Data inválida");
            return dateObj.toISOString().slice(0, 19).replace('T', ' ');
        };
        const { title, description, highlight_image, eventstart_datetime, eventend_datetime, opening_datetime, closing_datetime, location_name, address, address_number, address_neighborhood, city, state, country, organizer_name, organizer_site, organizer_phone, general_info, official_photos, rules, general_notice, important_notice, hide_price, status, visibility, sponsors, ads, results, maximum_capacity // <- campo novo
         } = req.body;
        const restrictedFields = ["owner_event", "create_at", "update_at"];
        const updateFields = {
            title, description, highlight_image,
            eventstart_datetime: eventstart_datetime ? convertToDatabaseFormat(eventstart_datetime) : undefined,
            eventend_datetime: eventend_datetime ? convertToDatabaseFormat(eventend_datetime) : undefined,
            opening_datetime: opening_datetime ? convertToDatabaseFormat(opening_datetime) : undefined,
            closing_datetime: closing_datetime ? convertToDatabaseFormat(closing_datetime) : undefined,
            location_name, address, address_number, address_neighborhood,
            city, state, country,
            organizer_name, organizer_site, organizer_phone,
            general_info, official_photos: JSON.stringify(official_photos || []),
            rules, general_notice, important_notice,
            hide_price: hide_price ? 1 : 0,
            status, visibility,
            sponsors: JSON.stringify(sponsors || []),
            ads: JSON.stringify(ads || {}),
            results: JSON.stringify(results || {}),
            maximum_capacity: maximum_capacity || null,
            updated_by: requesterId
        };
        for (const key of restrictedFields)
            delete updateFields[key];
        const validFields = Object.entries(updateFields).filter(([_, value]) => value !== undefined && value !== null);
        if (validFields.length === 0) {
            return next((0, http_errors_1.default)(400, "Nenhum campo válido fornecido para atualização."));
        }
        const setValues = validFields.map(([key]) => `${key} = ?`);
        const eventValues = validFields.map(([_, value]) => value);
        eventValues.push(id);
        const updateQuery = `
        UPDATE events SET 
        ${setValues.join(", ")}
        WHERE id = ?
      `;
        db_1.default.query(updateQuery, eventValues, (err, result) => {
            if (err) {
                console.error("Erro ao atualizar evento:", (err === null || err === void 0 ? void 0 : err.message) || err);
                return next((0, http_errors_1.default)(500, "Erro ao atualizar evento"));
            }
            if (result.affectedRows === 0) {
                return next((0, http_errors_1.default)(404, "Evento não encontrado"));
            }
            console.log("Evento atualizado com ID:", id);
            res.status(200).json({ message: "Evento atualizado com sucesso", eventId: id, userId: requesterId });
        });
    }
}));
// Editar variações do evento
router.put("/variations/edit/:id", checkAuth_1.checkAuth, (0, checkRole_1.checkRole)(["admin", "events_owner"]), (req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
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
                        // Se a variação existir, realiza a atualização
                        const updateVariationQuery = `
              UPDATE variations
              SET 
                title = ?, 
                price = ?, 
                route_description = ?, 
                official_photo = ?, 
                tickets_available = ?,
                updated_at = CURRENT_TIMESTAMP,  -- Atualiza a data de modificação
                updated_by = ?                  -- Atualiza o ID do usuário que fez a alteração
              WHERE id = ? AND event_id = ?
            `;
                        const values = [
                            title,
                            price,
                            route_description || "",
                            official_photo || "",
                            tickets_available || null,
                            requesterId,
                            variationId,
                            id
                        ];
                        db_1.default.query(updateVariationQuery, values, (err, result) => {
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
// Editar tags do evento
router.put("/tags/edit/:id", checkAuth_1.checkAuth, (0, checkRole_1.checkRole)(["admin", "events_owner"]), (req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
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
//api gera link pro whatsapp
router.post("/contact", (req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
    const { name, email, phone, subject, comments } = req.body;
    // Regex to validate the phone number (you can adjust if needed)
    const phoneRegex = /^\d{10,11}$/; // Example: phone number in 10 or 11 digits format
    // Validate required fields and phone format
    if (!name || name.length < 3 || name.length > 50 ||
        !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length < 5 || email.length > 100 ||
        !phone || !phoneRegex.test(phone) ||
        !subject || subject.length < 3 || subject.length > 100) {
        return next((0, http_errors_1.default)(400, "Dados invalidos ou incompletos"));
    }
    try {
        // Create a message for the WhatsApp link
        const message = `Name: ${name || ""}
      Email: ${email || ""}
      Phone: ${phone}
      Subject: ${subject || ""}
      Comments: ${comments || ""}`;
        const encodedMessage = encodeURIComponent(message);
        const cleanPhone = phone.replace(/\D/g, "");
        // Add country code for Brazil (55)
        const internationalPhone = `55${cleanPhone}`;
        const url = `https://wa.me/${internationalPhone}?text=${encodedMessage}`;
        // Return the WhatsApp URL without storing in the database
        res.status(200).json({ whatsappUrl: url });
    }
    catch (error) {
        console.error("Erro ao gerar link de contato", error);
        return next((0, http_errors_1.default)(500, "Erro ao gerar link de contato"));
    }
}));
//adiciona resultados do evento que e um link de um pdf
router.post("/addeventresult", checkAuth_1.checkAuth, (0, checkRole_1.checkRole)(["admin", "events_owner"]), (req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
    const { event_id, result_title, pdf_link } = req.body;
    // Validação básica
    if (!event_id || !result_title || !pdf_link) {
        return next((0, http_errors_1.default)(400, "Preencha todos os campos obrigatórios: event_id, result_title e pdf_link."));
    }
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
const forgotPasswordLimiter = (0, express_rate_limit_1.default)({
    windowMs: 15 * 60 * 1000,
    max: 5,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req, res) => {
        res.status(429).json({
            status: 429,
            error: "Too Many Requests",
            message: "Muitas tentativas de recuperação de senha. Tente novamente em 15 minutos.",
        });
    },
});
const FRONTEND_URL = process.env.FRONTEND_URL || "http://127.0.0.1/forgot-password"; // Usa o valor do .env ou o padrão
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
// //api contato whatsapp que armazena no banco de dados
// router.post("/contact", async (req: Request, res: Response, next: NextFunction): Promise<void> => {
//   const { name, email, phone, subject, comments } = req.body;
//   // Regex to validate the phone number (you can adjust if needed)
//   const phoneRegex = /^\d{10,11}$/; // Example: phone number in 10 or 11 digits format
//   // Validate required fields and phone format
//   if (!name || name.length < 3 || name.length > 50 ||
//       !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length < 5 || email.length > 100 ||
//       !phone || !phoneRegex.test(phone) ||
//       !subject || subject.length < 3 || subject.length > 100) {
//       return next(createError(400, "Invalid or incomplete data."));
//   }
//   try {
//       // Check if the phone already exists in the database
//       const checkPhoneQuery = "SELECT id FROM contacts WHERE phone = ?";
//       db.query(checkPhoneQuery, [phone], (err: QueryError | null, result: any) => {
//           if (err) {
//               console.error("Error checking phone:", err);
//               return next(createError(500, "Error checking if the phone is already registered."));
//           }
//           if (result.length > 0) {
//               // Phone already exists, return error 409 (Conflict)
//               return next(createError(409, "A contact with this phone number already exists."));
//           }
//           // If the phone doesn't exist, proceed with registering the contact
//           const message = `Name: ${name || ""}
// Email: ${email || ""}
// Phone: ${phone}
// Subject: ${subject || ""}
// Comments: ${comments || ""}`;
//           const encodedMessage = encodeURIComponent(message);
//           const cleanPhone = phone.replace(/\D/g, "");
//           const url = `https://wa.me/${cleanPhone}?text=${encodedMessage}`;
//           // Insert the contact into the database
//           const query = `
//               INSERT INTO contacts (name, email, phone, subject, comments)
//               VALUES (?, ?, ?, ?, ?)
//           `;
//           const values = [name, email, phone, subject, comments];
//           db.query(query, values, (err: QueryError | null) => {
//               if (err) {
//                   console.error("Error registering the contact:", err);
//                   return next(createError(500, "Error registering the contact."));
//               }
//               // Success message
//               console.log(`New contact registered: ${name} - Phone: ${phone}`);
//               // Return the WhatsApp URL
//               res.status(201).json({ whatsappUrl: url });
//           });
//       });
//   } catch (error) {
//       console.error("Error creating the contact:", error);
//       return next(createError(500, "Error creating the contact."));
//   }
// });
// Buscar simples
// router.get("/search", (req: Request, res: Response) => {
//     const search = (req.query.search as string) || "itapetininga";
//     db.query("SELECT * FROM places WHERE city LIKE ?", [`%${search}%`], (err: QueryError | null, rows: any[]) => {
//         if (err) return res.status(500).json({ error: "Erro ao buscar dados." });
//         const total = rows.length;
//         res.json({ places: rows, total });
//     });
// });
// Login sem verificaco de força bruta
// router.post("/login", async (req: Request, res: Response, next: NextFunction) => {
//     const { email, password } = req.body;
//     try {
//         // Verifica se o email e senha foram fornecidos
//         if (!email || !password) {
//             return next(createError(400, "Email e senha são obrigatórios"));
//         }
//         // Consulta ao banco de dados para verificar o usuário
//         const query = "SELECT * FROM users WHERE email = ?";
//         const [results]: any[] = await db.promise().query(query, [email]);
//         if (results.length === 0) {
//             return next(createError(401, "Verifique seus dados"));
//         }
//         const user = results[0];
//         // Verificação da senha
//         const match = await bcrypt.compare(password, user.password);
//         if (!match) {
//             return next(createError(401, "Senha incorreta"));
//         }
//         // Criação do token JWT
//         const token = jwt.sign(
//             {
//                 id: user.id,
//                 name: user.first_name,
//                 role: user.role
//             },
//             JWT_SECRET,  // Utilizando a variável do .env
//             { expiresIn: "1d" }
//         );
//         // Configuração da sessão
//         (req.session as any).userId = user.id;
//         (req.session as any).userName = user.first_name;
//         // Configuração do cookie
//         res.cookie("token", token, {
//             httpOnly: true,
//             secure: process.env.NODE_ENV === "production",
//             maxAge: 24 * 60 * 60 * 1000 // 1 dia
//         });
//         // Resposta com sucesso
//         res.json({
//             message: "Login realizado com sucesso",
//             token,
//             user: {
//                 id: user.id,
//                 name: user.first_name,
//                 role: user.role
//             }
//         });
//     } catch (error: any) {
//         // Caso o erro seja gerado pelo createError, passa para o next
//         if (error.status) {
//             return next(error);
//         }
//         // Caso seja um erro inesperado, retorna erro genérico 500
//         console.error(error); // Log do erro para depuração
//         return next(createError(500, "Erro interno ao fazer login"));
//     }
// });
// Buscar todos os eventos retorna tudo sem filtro
// router.get("/eventos", (req: Request, res: Response) => {
//     db.query("SELECT * FROM events", (err: QueryError | null, rows: any[]) => {
//         if (err) return res.status(500).json({ error: "Erro ao buscar eventos" });
//         const total = rows.length;
//         res.json({ events: rows, total });
//     });
// });
exports.default = router;
