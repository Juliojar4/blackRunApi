import { RowDataPacket } from "mysql2";
import { Router, Request, Response } from "express";
import db from "../database/db";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";

const JWT_SECRET = "blackrun_jwt_super_seguro";
const router = Router();

function checkAuth(req: Request, res: Response, next: Function) {
    const token = req.cookies?.token;

    if (!token) return res.redirect("/login");

    jwt.verify(token, JWT_SECRET, (err: any, decoded: any) => {
        if (err) return res.redirect("/login");

        (req as any).user = decoded;
        (req.session as any).userId = decoded.id;
        next();
    });
}

// Todas as rotas HTML daqui pra frente
router.get("/login", (req, res) => res.render("login.html"));

router.post("/saveuser", async (req, res) => {
    const { name, email, password } = req.body;
    const hashed = await bcrypt.hash(password, 10);

    const query = `INSERT INTO users (name, email, password) VALUES (?, ?, ?)`;
    db.query(query, [name, email, hashed], (err) => {
        if (err) return res.send("Erro ao cadastrar");
        res.render("login.html", { userSaved: true });
    });
});

router.post("/login", async (req, res) => {
    const { email, password } = req.body;

    db.query("SELECT * FROM users WHERE email = ?", [email], async (err, results: RowDataPacket[]) => {
        if (err || results.length === 0) return res.status(401).send("Login inválido");

        const user = results[0];
        const match = await bcrypt.compare(password, user.password);

        if (!match) return res.status(401).send("Login inválido");

        const token = jwt.sign({ id: user.id, name: user.name }, JWT_SECRET, { expiresIn: "1d" });
        (req.session as any).userId = user.id;
        (req.session as any).userName = user.name;
        res.cookie("token", token, { httpOnly: true, maxAge: 86400000 });
        res.redirect("/");
    });
});

router.get("/create-point", checkAuth, (req, res) => {
    const userId = (req.session as any).userId;
    db.query("SELECT * FROM users WHERE id = ?", [userId], (err, rows: RowDataPacket[]) => {
        if (err || rows.length === 0) return res.redirect("/login");
        res.render("create-point.html", { userName: rows[0].name });
    });
});

router.post("/savepoint", (req, res) => {
    const { image, name, address, address2, state, city, items } = req.body;

    const query = `
        INSERT INTO places (image, name, address, address2, state, city, items)
        VALUES (?, ?, ?, ?, ?, ?, ?)
    `;
    const values = [image, name, address, address2, state, city, items];

    db.query(query, values, (err) => {
        if (err) return res.send("Erro no cadastro");
        res.render("create-point.html", { saved: true });
    });
});

router.get("/search", (req, res) => {
    const search = req.query.search as string;
    if (!search) return res.render("search-results.html", { total: 0 });

    db.query("SELECT * FROM places WHERE city LIKE ?", [`%${search}%`], (err, rows: RowDataPacket[]) => {
        if (err) return res.send("Erro na busca");
        res.render("search-results.html", { places: rows, total: rows.length });
    });
});

router.get("/logout", (req, res) => {
    req.session.destroy(() => {
        res.clearCookie("token");
        res.redirect("/");
    });
});

router.get("/eventos", (req, res) => {
    db.query("SELECT * FROM places", (err, rows: RowDataPacket[]) => {
        if (err) return res.send("Erro ao carregar eventos");
        res.render("search-results.html", { places: rows, total: rows.length });
    });
});

export default router;
