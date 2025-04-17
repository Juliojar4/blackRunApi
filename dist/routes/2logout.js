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
const dotenv_1 = __importDefault(require("dotenv"));
dotenv_1.default.config();
const router = express_1.default.Router();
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
// Exporta o router para que possa ser importado em outros arquivos
exports.default = router;
