import express, { Request, Response, NextFunction } from "express";
import nunjucks from "nunjucks";
import cors from "cors";
import session from "express-session";
import cookieParser from "cookie-parser";
import dotenv from 'dotenv';

// Carregar variáveis de ambiente do arquivo .env
dotenv.config();

const JWT_SECRET = process.env.JWT_SECRET || "blackrun"; // Usando a variável de ambiente ou fallback
const SESSION_SECRET = process.env.SESSION_SECRET || "blackrun"; // Usando a variável de ambiente ou fallback


// Importando o middleware de erro global
import { errorHandler } from './middlewares/errorHandler';

// import htmlRoutes from "./routes/htmlRoutes";
import apiRoutes from "./routes/apiRoutes";

const server = express();

server.use(cookieParser());
server.use(session({
    secret: process.env.SESSION_SECRET || "blackrun", // Usar o .env
    resave: false,
    saveUninitialized: false,
    cookie: {
        secure: process.env.NODE_ENV === "production", // Usar HTTPS em produção
        httpOnly: true,
        maxAge: 1000 * 60 * 60 * 24 // 1 dia
    }
}));

server.use(cors({
    origin: "http://127.0.0.1:5173",
    credentials: true
}));

server.use(express.static("public"));
server.use(express.urlencoded({ extended: true }));
server.use(express.json());

nunjucks.configure("src/views", {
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
server.use("/api", apiRoutes);

// Middleware global de erro
server.use(errorHandler);

// Inicie o servidor
server.listen(3000, () => {
    console.log(`JWT_SECRET está usando: ${JWT_SECRET}`);
    console.log(`SESSION_SECRET está usando: ${SESSION_SECRET}`);

    console.log("Servidor rodando em http://127.0.0.1:3000");
});
