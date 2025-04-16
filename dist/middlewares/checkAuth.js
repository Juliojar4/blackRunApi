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
exports.checkAuth = void 0;
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const http_errors_1 = __importDefault(require("http-errors"));
const JWT_SECRET = process.env.JWT_SECRET || "blackrun_jwt_super_seguro";
function checkAuth(req, res, next) {
    var _a;
    return __awaiter(this, void 0, void 0, function* () {
        const authHeader = req.headers["authorization"];
        const cookieToken = (_a = req.cookies) === null || _a === void 0 ? void 0 : _a.token;
        let token;
        // Obtém o token do cabeçalho ou do cookie
        if (authHeader === null || authHeader === void 0 ? void 0 : authHeader.startsWith("Bearer ")) {
            token = authHeader.split(" ")[1];
        }
        else if (cookieToken) {
            token = cookieToken;
        }
        if (!token) {
            return next((0, http_errors_1.default)(401, "Usuário não logado"));
        }
        try {
            // Decodifica o token para verificar o conteúdo
            const decoded = jsonwebtoken_1.default.verify(token, JWT_SECRET);
            // Verifica se o tipo de token é válido (web_login ou mobile_login)
            if (decoded.type !== "web_login" && decoded.type !== "mobile_login") {
                return next((0, http_errors_1.default)(403, "Tipo de token inválido"));
            }
            // Passa as informações decodificadas para o request
            req.user = decoded;
            next();
        }
        catch (err) {
            return next((0, http_errors_1.default)(403, "Sessão expirada ou token inválido"));
        }
    });
}
exports.checkAuth = checkAuth;
