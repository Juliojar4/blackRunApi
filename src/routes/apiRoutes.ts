import express, { Request, Response, NextFunction } from "express";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import db from "../database/db";
import { QueryError } from "mysql2";

const router = express.Router();
const JWT_SECRET = "blackrun_jwt_super_seguro";

// Middleware de autenticação
function checkAuth(req: Request, res: Response, next: NextFunction): void {
    const authHeader = req.headers["authorization"];
    const cookieToken = req.cookies?.token;

    let token: string | undefined;

    if (authHeader && authHeader.startsWith("Bearer ")) {
        token = authHeader.split(" ")[1];
    } else if (cookieToken) {
        token = cookieToken;
    }

    const isApi = req.originalUrl.startsWith("/api");

    if (!token) {
        if (isApi) {
            res.status(401).json({ error: "Token não fornecido" });
        } else {
            res.redirect("/login");
        }
        return; // 👈 Importante! Evita continuar
    }

    jwt.verify(token, JWT_SECRET, (err, decoded) => {
        if (err) {
            if (isApi) {
                res.status(403).json({ error: "Token inválido" });
            } else {
                res.redirect("/login");
            }
            return; // 👈 Outro return necessário
        }

        (req as any).user = decoded;
        (req.session as any).userId = (decoded as any).id;
        next(); // 👈 Só chega aqui se o token for válido
    });
}

// Rotas

// Teste básico
router.get("/", (req: Request, res: Response) => {
    const userName = (req.session as any).userName || null;
    res.json({ title: "Blackrun", userName });
});

// Registro
router.post("/saveuser", async (req: Request, res: Response): Promise<void> => {
    const { name, email, password } = req.body;
    if (!name || !email || !password) {
        res.status(400).json({ error: "Todos os campos são obrigatórios." });
        return;
    }

    try {
        const hashedPassword = await bcrypt.hash(password, 10);
        const query = "INSERT INTO users (name, email, password) VALUES (?, ?, ?)";
        const values = [name, email, hashedPassword];

        db.query(query, values, (err: QueryError | null) => {
            if (err) {
                console.error("Erro ao cadastrar:", err);
                res.status(500).json({ error: "Erro ao cadastrar o usuário." });
                return;
            }
            res.status(201).json({ message: "Usuário cadastrado com sucesso!" });
        });
    } catch (error) {
        res.status(500).json({ error: "Erro interno ao cadastrar." });
    }
});


// Login
router.post("/login", async (req: Request, res: Response) => {
    const { email, password } = req.body;

    try {
        db.query("SELECT * FROM users WHERE email = ?", [email], async (err: QueryError | null, results: any[]) => {
            if (err) return res.status(500).json({ error: "Erro ao tentar fazer login" });
            if (results.length === 0) return res.status(401).json({ error: "Usuário não encontrado" });

            const user = results[0];
            const match = await bcrypt.compare(password, user.password);
            if (!match) return res.status(401).json({ error: "Senha incorreta" });

            const token = jwt.sign({ id: user.id, name: user.name }, JWT_SECRET, { expiresIn: "1d" });

            (req.session as any).userId = user.id;
            (req.session as any).userName = user.name;

            res.cookie("token", token, {
                httpOnly: true,
                secure: process.env.NODE_ENV === "production",
                maxAge: 24 * 60 * 60 * 1000
            });

            res.json({ message: "Login realizado com sucesso", token, user: { id: user.id, name: user.name } });
        });
    } catch (error) {
        res.status(500).json({ error: "Erro interno ao fazer login" });
    }
});

// Logout
router.get("/logout", (req: Request, res: Response) => {
    req.session.destroy((err) => {
        if (err) return res.status(500).json({ error: "Erro ao fazer logout" });
        res.clearCookie("token");
        res.json({ message: "Logout realizado com sucesso" });
    });
});

// Buscar eventos
router.get("/eventos", (req: Request, res: Response) => {
    db.query("SELECT * FROM places", (err: QueryError | null, rows: any[]) => {
        if (err) return res.status(500).json({ error: "Erro ao buscar eventos" });

        const total = rows.length;
        res.json({ places: rows, total });
    });
});

// Criar evento
router.post("/savepoint", async (req: Request, res: Response): Promise<void> => {
    const { image, name, address, address2, state, city, items } = req.body;

    if (!image || !name || !address || !state || !city || !items) {
        res.status(400).json({ error: "Preencha todos os campos obrigatórios." });
        return;
    }

    const query = `
        INSERT INTO places (image, name, address, address2, state, city, items)
        VALUES (?, ?, ?, ?, ?, ?, ?)
    `;
    const values = [image, name, address, address2 || "", state, city, items];

    try {
        db.query(query, values, (err: QueryError | null) => {
            if (err) {
                res.status(500).json({ error: "Erro ao cadastrar o evento" });
                return;
            }
            res.status(201).json({ message: "Evento cadastrado com sucesso" });
        });
    } catch (error) {
        res.status(500).json({ error: "Erro interno ao salvar evento" });
    }
});


// Página de criar evento protegida
router.get("/create-point", checkAuth, (req: Request, res: Response, next: NextFunction): void => {
    const userId = (req.session as any).userId;

    db.query("SELECT * FROM users WHERE id = ?", [userId], (err: QueryError | null, rows: any[]) => {
        if (err || rows.length === 0) {
            void res.status(404).json({ error: "Usuário não encontrado" });
            return;
        }

        const user = rows[0];
        void res.json({ userName: user.name, userId: user.id });
    });
});


// Buscar por cidade
router.get("/search", (req: Request, res: Response) => {
    const search = (req.query.search as string) || "itapetininga";

    db.query("SELECT * FROM places WHERE city LIKE ?", [`%${search}%`], (err: QueryError | null, rows: any[]) => {
        if (err) return res.status(500).json({ error: "Erro ao buscar dados." });

        const total = rows.length;
        res.json({ places: rows, total });
    });
});

export default router;
