"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.checkRole = void 0;
const http_errors_1 = __importDefault(require("http-errors"));
// Função de middleware para verificar se o usuário tem a role necessária
function checkRole(roles) {
    return (req, res, next) => {
        var _a;
        const userRole = (_a = req.user) === null || _a === void 0 ? void 0 : _a.role; // A role do usuário vem do token decodificado
        if (!userRole) {
            return next((0, http_errors_1.default)(403, "Acesso negado, role do usuário não encontrada."));
        }
        if (!roles.includes(userRole)) {
            // Utilizando http-errors para erro de permissão insuficiente
            return next((0, http_errors_1.default)(403, "Permissão insuficiente"));
        }
        next(); // Role válida, segue para a próxima função
    };
}
exports.checkRole = checkRole;
