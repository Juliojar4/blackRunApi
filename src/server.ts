import express, { Request, Response, NextFunction } from "express";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import nunjucks from "nunjucks";
import db from "./database/db";
import cors from "cors";
import session from "express-session";
import cookieParser from "cookie-parser";

import htmlRoutes from "./routes/htmlRoutes";
import apiRoutes from "./routes/apiRoutes";

const JWT_SECRET = "blackrun_jwt_super_seguro";
const server = express();

server.use(cookieParser());
server.use(session({
    secret: "blackrun_seguro",
    resave: false,
    saveUninitialized: false,
    cookie: {
        secure: false,
        httpOnly: true,
        maxAge: 1000 * 60 * 60 * 24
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

// Rota base
server.get("/", (req: Request, res: Response) => {
    const userName = (req.session as any).userName || null;
    return res.render("index.html", {
        title: "Blackrun",
        userName
    });
});

// Usa os grupos de rotas
server.use("/", htmlRoutes);
server.use("/api", apiRoutes);

// Start
server.listen(3000, () => {
    console.log("Servidor rodando em http://127.0.0.1:3000");
});
