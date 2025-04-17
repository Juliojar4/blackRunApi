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
//middlewares
const checkAuth_1 = require("../middlewares/checkAuth");
const checkRole_1 = require("../middlewares/checkRole");
dotenv_1.default.config();
const router = express_1.default.Router();
// Função de sanitização e validação
const validateAndSanitizeUserEdit = [
    // Validação do ID do usuário (garante que seja composto apenas por números)
    (req, res, next) => {
        const { id } = req.params;
        // Verifica se o ID contém apenas números
        if (!/^\d+$/.test(id)) {
            return next((0, http_errors_1.default)(400, 'ID do usuário deve conter apenas números.'));
        }
        req.params.id = id.trim(); // Sanitiza o ID, removendo quaisquer caracteres indesejados
        next();
    },
    // Validação e sanitização dos campos do corpo da requisição
    (0, express_validator_1.body)('first_name')
        .optional()
        .isLength({ min: 3, max: 100 }).withMessage('Nome deve ter entre 3 e 100 caracteres.')
        .isAlpha('pt-BR', { ignore: ' ' }).withMessage('Nome deve conter apenas letras.')
        .customSanitizer((value) => (0, sanitize_html_1.default)(value)),
    (0, express_validator_1.body)('last_name')
        .optional()
        .isLength({ min: 3, max: 100 }).withMessage('Sobrenome deve ter entre 3 e 100 caracteres.')
        .isAlpha('pt-BR', { ignore: ' ' }).withMessage('Sobrenome deve conter apenas letras.')
        .customSanitizer((value) => (0, sanitize_html_1.default)(value)),
    (0, express_validator_1.body)('email')
        .optional()
        .isEmail().withMessage('Email inválido.')
        .normalizeEmail(),
    (0, express_validator_1.body)('password')
        .optional()
        .isLength({ min: 6, max: 20 }).withMessage('A senha deve ter entre 6 e 20 caracteres.')
        .matches(/^(?=.*[A-Za-z])(?=.*\d)[A-Za-z\d]{6,20}$/).withMessage('A senha deve conter letras e números.'),
    (0, express_validator_1.body)('address')
        .optional()
        .trim()
        .customSanitizer((value) => (0, sanitize_html_1.default)(value)),
    (0, express_validator_1.body)('house_number')
        .optional()
        .isNumeric().withMessage('Número da casa deve ser um valor numérico.'),
    (0, express_validator_1.body)('neighborhood')
        .optional()
        .trim()
        .customSanitizer((value) => (0, sanitize_html_1.default)(value)),
    (0, express_validator_1.body)('postal_code')
        .optional()
        .isPostalCode('BR').withMessage('CEP inválido.'),
    (0, express_validator_1.body)('city')
        .optional()
        .trim()
        .customSanitizer((value) => (0, sanitize_html_1.default)(value)),
    (0, express_validator_1.body)('state')
        .optional()
        .trim()
        .customSanitizer((value) => (0, sanitize_html_1.default)(value)),
    (0, express_validator_1.body)('country')
        .optional()
        .trim()
        .customSanitizer((value) => (0, sanitize_html_1.default)(value)),
    // Adicionando a validação do campo phone
    (0, express_validator_1.body)('phone')
        .optional()
        .isNumeric().withMessage('Telefone inválido.')
        .isLength({ min: 10, max: 12 }).withMessage('Telefone deve ter entre 10 e 12 dígitos.'),
    // Adicionando a validação do campo emergency_contact_phone com 10, 11 ou 12 dígitos
    (0, express_validator_1.body)('emergency_contact_phone')
        .optional()
        .isNumeric().withMessage('Telefone de contato de emergência inválido.')
        .isLength({ min: 10, max: 12 }).withMessage('Telefone de contato de emergência deve ter entre 10 e 12 dígitos.')
];
// Rota para editar as informações do usuário
router.put("/user/:id", checkAuth_1.checkAuth, (0, checkRole_1.checkRole)(["admin", "events_owner", "user"]), validateAndSanitizeUserEdit, (req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
    const errors = (0, express_validator_1.validationResult)(req);
    // Se houver erros de validação, retornamos um erro com detalhes
    if (!errors.isEmpty()) {
        return next((0, http_errors_1.default)(400, {
            message: "Erro de validação",
            errors: errors.array()
        }));
    }
    const { id } = req.params;
    const userId = req.user.id; // 'user' foi decodificado pelo middleware checkAuth
    const requesterRole = req.user.role;
    // Verifica se o usuário tem permissão para editar a conta
    if (userId !== parseInt(id, 10) && requesterRole !== "admin") {
        return next((0, http_errors_1.default)(403, "Você só pode editar a própria conta."));
    }
    // Verifica se o usuário está tentando alterar a senha de outro usuário, o que é restrito
    if (req.body.password && userId !== parseInt(id, 10) && requesterRole !== "admin") {
        return next((0, http_errors_1.default)(403, "Você não tem permissão para alterar a senha de outro usuário."));
    }
    // Busca o usuário alvo
    db_1.default.query("SELECT role FROM users WHERE id = ?", [id], (err, result) => __awaiter(void 0, void 0, void 0, function* () {
        if (err)
            return next((0, http_errors_1.default)(500, "Erro ao verificar o cargo do usuário alvo"));
        if (result.length === 0)
            return next((0, http_errors_1.default)(404, "Usuário não encontrado"));
        const targetRole = result[0].role;
        // Regras de permissão
        if (userId != id && requesterRole === "user") {
            return next((0, http_errors_1.default)(403, "Você só pode editar a própria conta."));
        }
        if (userId != id && requesterRole === "events_owner") {
            return next((0, http_errors_1.default)(403, "Você só pode editar a própria conta."));
        }
        // Campos a serem atualizados
        const { first_name, last_name, email, password, address, house_number, neighborhood, postal_code, city, state, country, phone, emergency_contact_phone, emergency_contact_name, birth_date, gender, marketing_opt_in } = req.body;
        // Se nenhum campo for enviado, retorna erro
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
        // Definindo os campos a serem atualizados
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
// Exporta o router para que possa ser importado em outros arquivos
exports.default = router;
