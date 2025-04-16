"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = __importDefault(require("express"));
const nunjucks_1 = __importDefault(require("nunjucks"));
const cors_1 = __importDefault(require("cors"));
const express_session_1 = __importDefault(require("express-session"));
const cookie_parser_1 = __importDefault(require("cookie-parser"));
const dotenv_1 = __importDefault(require("dotenv"));
// Carregar variáveis de ambiente do arquivo .env
dotenv_1.default.config();
const JWT_SECRET = process.env.JWT_SECRET || "blackrun"; // Usando a variável de ambiente ou fallback
const SESSION_SECRET = process.env.SESSION_SECRET || "blackrun"; // Usando a variável de ambiente ou fallback
// Importando o middleware de erro global
const errorHandler_1 = require("./middlewares/errorHandler");
// import htmlRoutes from "./routes/htmlRoutes";
const _0rotas_1 = __importDefault(require("./routes/0rotas"));
const server = (0, express_1.default)();
server.use((0, cookie_parser_1.default)());
server.use((0, express_session_1.default)({
    secret: process.env.SESSION_SECRET || "blackrun",
    resave: false,
    saveUninitialized: false,
    cookie: {
        secure: process.env.NODE_ENV === "production",
        httpOnly: true,
        maxAge: 1000 * 60 * 60 * 24 // 1 dia
    }
}));
server.use((0, cors_1.default)({
    origin: "http://127.0.0.1:5173",
    credentials: true
}));
server.use(express_1.default.static("public"));
server.use(express_1.default.urlencoded({ extended: true }));
server.use(express_1.default.json());
nunjucks_1.default.configure("src/views", {
    express: server,
    noCache: true
});
// // Rota base
// server.get("/", (req: Request, res: Response) => {
//     const userName = (req.session as any).userName || null; // Agora a propriedade userName é reconhecida
//     return res.render("index.html", {
//         title: "Blackrun",
//         userName
//     });
// });
// Usa os grupos de rotas
// server.use("/", htmlRoutes);
server.use("/api", _0rotas_1.default);
// Middleware global de erro
server.use(errorHandler_1.errorHandler);
// Inicie o servidor
server.listen(3000, () => {
    console.log(`JWT_SECRET está usando: ${JWT_SECRET}`);
    console.log(`SESSION_SECRET está usando: ${SESSION_SECRET}`);
    console.log("Servidor rodando em http://127.0.0.1:3000");
});
