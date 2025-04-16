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
const bcrypt_1 = __importDefault(require("bcrypt")); // Importa o bcrypt
const db_1 = __importDefault(require("../database/db")); // ou o caminho correto pro seu banco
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
            // Verifica se o token ainda é válido no banco
            const [results] = yield db_1.default.promise().query("SELECT * FROM tokens WHERE user_id = ? AND type = ?", [decoded.id, decoded.type] // Consultando pelo id do usuário e tipo de token
            );
            if (results.length === 0) {
                return next((0, http_errors_1.default)(401, "Sessão expirada ou inválida"));
            }
            const hashedToken = results[0].token; // Obtém o hash do token armazenado no banco
            // Compara o token enviado com o hash armazenado no banco
            const match = yield bcrypt_1.default.compare(token, hashedToken); // Verifica se o token corresponde ao hash
            if (!match) {
                return next((0, http_errors_1.default)(401, "Sessão expirada ou inválida"));
            }
            // Se o token for válido, passa as informações decodificadas para o request
            req.user = decoded;
            next();
        }
        catch (err) {
            return next((0, http_errors_1.default)(403, "Sessão expirada ou token inválido"));
        }
    });
}
exports.checkAuth = checkAuth;
