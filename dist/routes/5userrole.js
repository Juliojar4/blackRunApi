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
//middlewares
const checkAuth_1 = require("../middlewares/checkAuth");
const checkRole_1 = require("../middlewares/checkRole");
dotenv_1.default.config();
const router = express_1.default.Router();
const sanitizeAndValidateUserRole = (id, role, requesterRole, allowedRoles) => {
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
router.put("/user/role/:id", checkAuth_1.checkAuth, (0, checkRole_1.checkRole)(["admin", "events_owner"]), (req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
    const { id } = req.params;
    const { role } = req.body;
    const requesterRole = req.user.role;
    const requesterId = req.user.id;
    const allowedRoles = ["admin", "events_owner", "user"];
    // Sanitizar e validar os dados de entrada
    const { userId, sanitizedRole, error } = sanitizeAndValidateUserRole(id, role, requesterRole, allowedRoles);
    if (error) {
        return next((0, http_errors_1.default)(400, error));
    }
    // Buscar o cargo atual do usuário alvo de forma segura
    db_1.default.query("SELECT role FROM users WHERE id = ?", [userId], (err, result) => {
        if (err)
            return next((0, http_errors_1.default)(500, "Erro ao consultar usuário"));
        if (result.length === 0)
            return next((0, http_errors_1.default)(404, "Usuário não encontrado"));
        const targetRole = result[0].role;
        // Atualizar o cargo do usuário de forma segura
        const updateQuery = `
            UPDATE users SET 
            role = ?, 
            updated_by = ?
            WHERE id = ?
        `;
        db_1.default.query(updateQuery, [sanitizedRole, requesterId, userId], (err, result) => {
            if (err)
                return next((0, http_errors_1.default)(500, "Erro ao atualizar role do usuário"));
            if (result.affectedRows === 0)
                return next((0, http_errors_1.default)(404, "Usuário não encontrado"));
            console.log(`Role do usuário ${userId} atualizado para '${sanitizedRole}' por ${requesterRole} (${requesterId})`);
            res.status(200).json({ message: "Role do usuário atualizado com sucesso", userId });
        });
    });
}));
// Exporta o router para que possa ser importado em outros arquivos
exports.default = router;
