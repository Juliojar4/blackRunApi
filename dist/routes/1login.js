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
const express_validator_1 = require("express-validator");
dotenv_1.default.config();
const router = express_1.default.Router();
const JWT_SECRET = process.env.JWT_SECRET || "blackrun";
//sanetize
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
// Rate limiter
const loginLimiter = (0, express_rate_limit_1.default)({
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
        // Geração do token JWT
        const token = jsonwebtoken_1.default.sign({
            id: user.id,
            name: user.first_name,
            role: user.role,
            type: tokenType
        }, JWT_SECRET, { expiresIn });
        // Se for uma requisição web, o token é enviado como cookie
        if (tokenType === 'web_login') {
            res.cookie("token", token, {
                httpOnly: true,
                secure: process.env.NODE_ENV === "production",
                sameSite: 'strict',
                maxAge: 90 * 24 * 60 * 60 * 1000 // 90 dias
            });
        }
        // Envia a resposta com o token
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
// Exporta o router para que possa ser importado em outros arquivos
exports.default = router;
