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
// Exporta o router para que possa ser importado em outros arquivos
exports.default = router;
