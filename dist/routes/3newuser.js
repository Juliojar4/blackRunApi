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
const db_1 = __importDefault(require("../database/db"));
const dotenv_1 = __importDefault(require("dotenv"));
const express_validator_1 = require("express-validator");
const sanitize_html_1 = __importDefault(require("sanitize-html"));
dotenv_1.default.config();
const router = express_1.default.Router();
// Função de sanitização e validação do corpo da requisição
const validateAndSanitizeNewUser = [
    (0, express_validator_1.body)('first_name')
        .isLength({ min: 1 }).withMessage('Nome não pode ser vazio.')
        .isAlpha('pt-BR', { ignore: ' ' }).withMessage('Nome deve conter apenas letras.')
        .customSanitizer((value) => (0, sanitize_html_1.default)(value)),
    (0, express_validator_1.body)('last_name')
        .isLength({ min: 1 }).withMessage('Sobrenome não pode ser vazio.')
        .isAlpha('pt-BR', { ignore: ' ' }).withMessage('Sobrenome deve conter apenas letras.')
        .customSanitizer((value) => (0, sanitize_html_1.default)(value)),
    (0, express_validator_1.body)('email')
        .isEmail().withMessage('E-mail inválido.')
        .normalizeEmail(),
    (0, express_validator_1.body)('password')
        .isLength({ min: 6 }).withMessage('A senha deve ter pelo menos 6 caracteres.')
];
// Rota para registrar um novo usuário
router.post("/newuser", validateAndSanitizeNewUser, (req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
    const errors = (0, express_validator_1.validationResult)(req);
    // Se houver erros de validação, retornamos um erro com detalhes
    if (!errors.isEmpty()) {
        return next((0, http_errors_1.default)(400, {
            message: "Erro de validação",
            errors: errors.array()
        }));
    }
    const { first_name, last_name, email, password } = req.body;
    try {
        // Primeiro, verificar se o email já existe
        const checkEmailQuery = "SELECT id FROM users WHERE email = ?";
        db_1.default.query(checkEmailQuery, [email], (err, result) => {
            if (err) {
                console.error("Erro ao verificar email:", err);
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
                first_name, last_name, email, hashedPassword, "user" // Sempre 'user' por padrão
            ];
            db_1.default.query(query, values, (err) => {
                if (err) {
                    console.error("Erro ao registrar usuário:", err);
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
// Exporta o router para que possa ser importado em outros arquivos
exports.default = router;
