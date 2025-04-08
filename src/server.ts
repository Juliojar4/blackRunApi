import express, { Request, Response, NextFunction } from "express";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import nunjucks from "nunjucks";
import db from "./database/db";
import { QueryError } from "mysql2";
import cors from "cors";
import session from "express-session"; // <-- aqui está o que faltava
import cookieParser from "cookie-parser";



const JWT_SECRET = "blackrun_jwt_super_seguro";



const server = express()

server.use(cookieParser());

// Configurar sessão
server.use(session({
    secret: "blackrun_seguro", // Substitua por uma string segura e armazene-a em variáveis de ambiente
    resave: false,
    saveUninitialized: false,
    cookie: {
        secure: false, // Altere para true se estiver usando HTTPS
        httpOnly: true,
        maxAge: 1000 * 60 * 60 * 24 // 1 dia
    }
}));

server.use(cors({
    origin: "http://127.0.0.1:5173",
    credentials: true
  }));

// Middleware de proteção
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


// Configurar pasta pública
server.use(express.static("public"))

// Para dados de formulários HTML (application/x-www-form-urlencoded)
server.use(express.urlencoded({ extended: true }))

// Para dados em JSON (application/json)
server.use(express.json())


// Configurar template engine
nunjucks.configure("src/views", {
    express: server,
    noCache: true
})

// Rotas

//html
server.get("/", (req: Request, res: Response) => {
    const userName = (req.session as any).userName || null;

    console.log("userName na sessão:", userName);

    return res.render("index.html", {
        title: "Blackrun",
        userName
    });
});


//json
server.get("/api", (req: Request, res: Response) => {
    const userName = (req.session as any).userName || null;

    res.status(200).json({
        title: "Blackrun",
        userName: userName
    });
});



//html
server.get("/login", (req: Request, res: Response) => {
    return res.render("login.html")
})

//json
server.get("/api/login", (req: Request, res: Response) => {
    res.status(200).json({ message: "Login API endpoint" });
})



//html
server.post("/saveuser", async (req: Request, res: Response): Promise<void> => {
    const { name, email, password } = req.body

    try {
        const hashedPassword = await bcrypt.hash(password, 10)

        const query = `
            INSERT INTO users (
                name,
                email,
                password
            ) VALUES (?, ?, ?);
        `

        const values = [name, email, hashedPassword]

        db.query(query, values, (err: QueryError | null) => {
            if (err) {
                console.log("Erro ao cadastrar:", err)
                return res.send("Erro ao cadastrar o usuário")
            }

            console.log("Usuário cadastrado com sucesso!")
            return res.render("login.html", { userSaved: true })
        })
    } catch (error) {
        console.log("Erro interno:", error)
        res.send("Erro interno ao cadastrar")
    }
})

//json
server.post("/api/saveuser", async (req, res) => {
    const { name, email, password } = req.body;

    if (!name || !email || !password) {
        res.status(400).json({ error: "Todos os campos são obrigatórios." });
        return;
    }

    try {
        const hashedPassword = await bcrypt.hash(password, 10);

        const query = `
            INSERT INTO users (name, email, password)
            VALUES (?, ?, ?);
        `;
        const values = [name, email, hashedPassword];

        db.query(query, values, (err: QueryError | null) => {
            if (err) {
                console.error("Erro ao cadastrar:", err);
                res.status(500).json({ error: "Erro ao cadastrar o usuário." });
                return;
            }

            console.log("Usuário cadastrado com sucesso!");
            res.status(201).json({ message: "Usuário cadastrado com sucesso!" });
        });
    } catch (error) {
        console.error("Erro interno:", error);
        res.status(500).json({ error: "Erro interno ao cadastrar." });
    }
});


//html
server.post("/login", async (req: Request, res: Response): Promise<void> => {
    const { email, password } = req.body;

    try {
        const query = "SELECT * FROM users WHERE email = ?";
        db.query(query, [email], async (err: QueryError | null, results: any[]) => {
            if (err) {
                console.error("Erro na consulta:", err);
                return res.status(500).send("Erro ao tentar fazer login");
            }

            if (results.length === 0) {
                return res.status(401).send("Não foi possível fazer login. Verifique suas credenciais e tente novamente.");
            }

            const user = results[0];
            const match = await bcrypt.compare(password, user.password);

            if (!match) {
                return res.status(401).send("Não foi possível cadastrar o produto. Verifique os dados informados e tente novamente.");
            }

            // 🔐 Criar JWT
            const token = jwt.sign({ id: user.id, name: user.name }, JWT_SECRET, {
                expiresIn: "1d"
            });

            console.log("🔐 Token gerado (HTML):", token);

            // ✅ Salvar na sessão
            (req.session as any).userId = user.id;
            (req.session as any).userName = user.name;

            console.log("✅ Dados salvos na sessão:", req.session);

            // 🍪 Salvar JWT em cookie
            res.cookie("token", token, {
                httpOnly: true,
                secure: process.env.NODE_ENV === "production",
                maxAge: 24 * 60 * 60 * 1000 // 1 dia
            });

            console.log("Login realizado com sucesso!");
            return res.redirect('/');
        });
    } catch (error) {
        console.error("Erro interno no login:", error);
        res.status(500).send("Erro interno ao fazer login");
    }
});


//json
server.post("/api/login", async (req: Request, res: Response) => {
    const { email, password } = req.body;

    try {
        const query = "SELECT * FROM users WHERE email = ?";
        db.query(query, [email], async (err: QueryError | null, results: any[]) => {
            if (err) return res.status(500).json({ error: "Erro ao tentar fazer login" });

            if (results.length === 0) return res.status(401).json({ error: "Usuário não encontrado" });

            const user = results[0];
            const match = await bcrypt.compare(password, user.password);

            if (!match) return res.status(401).json({ error: "Senha incorreta" });

            // Criar JWT
            const token = jwt.sign({ id: user.id, name: user.name }, JWT_SECRET, {
                expiresIn: "1d"
            });

            console.log("🔐 Token gerado (Json):", token); // 👈 loga no terminal

            return res.status(200).json({ 
                message: "Login realizado com sucesso", 
                token,
                user: { id: user.id, name: user.name }
            });
        });
    } catch (error) {
        res.status(500).json({ error: "Erro interno ao fazer login" });
    }
});


//html pagina criar eventos se nao tiver logado redireciona pagina de login
server.get("/create-point", checkAuth, (req: Request, res: Response) => {
    const userId = (req.session as any).userId

    const query = `SELECT * FROM users WHERE id = ?`
    db.query(query, [userId], (err: QueryError | null, rows: any[]) => {

        if (err || rows.length === 0) {
            console.log("Erro ao buscar usuário:", err)
            return res.redirect("/login")
        }

        const user = rows[0]
        return res.render("create-point.html", { userName: user.name })
    })
})

//json pagina criar eventos se nao tiver logado redireciona pagina de login
server.get("/api/create-point", checkAuth, (req: Request, res: Response) => {
    const userId = (req.session as any).userId;

    const query = `SELECT * FROM users WHERE id = ?`;
    db.query(query, [userId], (err: QueryError | null, rows: any[]) => {
        if (err) {
            console.error("Erro ao buscar usuário:", err);
            return res.status(500).json({ error: "Erro ao buscar usuário" });
        }

        if (rows.length === 0) {
            return res.status(404).json({ error: "Usuário não encontrado" });
        }

        const user = rows[0];
        return res.json({ userName: user.name, userId: user.id });
    });
});


//html
server.post("/savepoint", (req: Request, res: Response) => {
    const query = `
        INSERT INTO places (
            image,
            name,
            address,
            address2,
            state,
            city,
            items
        ) VALUES (?, ?, ?, ?, ?, ?, ?);
    `

    const values = [
        req.body.image,
        req.body.name,
        req.body.address,
        req.body.address2,
        req.body.state,
        req.body.city,
        req.body.items
    ]

    db.query(query, values, (err: QueryError | null) => {

        if (err) {
            console.log(err)
            return res.send("Erro no cadastro")
        }

        console.log("Cadastrado com sucesso")
        return res.render("create-point.html", { saved: true })
    })
})

//json
// Versão API - JSON
server.post("/api/savepoint", (req: Request, res: Response): void => {
    const { image, name, address, address2, state, city, items } = req.body;

    // Validação simples
    if (!image || !name || !address || !state || !city || !items) {
        res.status(400).json({ error: "Preencha todos os campos obrigatórios." });
        return;
    }

    const query = `
        INSERT INTO places (
            image,
            name,
            address,
            address2,
            state,
            city,
            items
        ) VALUES (?, ?, ?, ?, ?, ?, ?);
    `;

    const values = [image, name, address, address2 || "", state, city, items];

    db.query(query, values, (err: QueryError | null) => {
        if (err) {
            console.error("Não foi possível cadastrar o produto. Verifique os dados informados e tente novamente.", err);
            res.status(500).json({ error: "Não foi possível cadastrar o produto. Verifique os dados informados e tente novamente." });
            return;
        }

        console.log("Produto cadastrado com sucesso");
        res.status(201).json({ message: "Produto cadastrado com sucesso" });
    });
});


//html
server.get("/search", (req: Request, res: Response) => {
    const search = req.query.search as string

    if (!search) {
        return res.render("search-results.html", { total: 0 })
    }

    const query = `SELECT * FROM places WHERE city LIKE ?`
    db.query(query, [`%${search}%`], (err: QueryError | null, rows: any[]) => {

        if (err) {
            return console.log(err)
        }

        const total = rows.length
        return res.render("search-results.html", { places: rows, total: total })
    })
})

//json
server.get("/api/search", (req: Request, res: Response) => {
    // Usa "itapetininga" como valor padrão se não tiver nada na query
    const search = (req.query.search as string) || "itapetininga";
  
    const query = `SELECT * FROM places WHERE city LIKE ?`;
    db.query(query, [`%${search}%`], (err: QueryError | null, rows: any[]) => {
      if (err) {
        console.error("Erro na busca:", err);
        return res.status(500).json({ error: "Erro ao buscar dados." });
      }
  
      const total = rows.length;
      return res.json({ places: rows, total });
    });
  });
  

//html
server.get("/logout", (req: Request, res: Response) => {
    req.session.destroy((err: Error) => {
        if (err) {
            return res.send("Erro ao fazer logout");
        }

        // Limpa o cookie com o JWT
        res.clearCookie("token");

        res.redirect("/");
    });
});


//json
server.get("/api/logout", (req: Request, res: Response) => {
    req.session.destroy((err: Error) => {
        if (err) {
            return res.status(500).json({ error: "Erro ao fazer logout" });
        }

        // Limpa o cookie com o JWT
        res.clearCookie("token");

        res.json({ message: "Logout realizado com sucesso" });
    });
});


//html
server.get("/eventos", (req: Request, res: Response) => {
    const query = `SELECT * FROM places`;
    db.query(query, (err: QueryError | null, rows: any[]) => {
        if (err) {
            return res.send("Erro ao carregar eventos");
        }

        const total = rows.length;
        return res.render("search-results.html", { places: rows, total });
    });
});

//json
server.get("/api/eventos", (req: Request, res: Response) => {
    const query = `SELECT * FROM places`;
    db.query(query, (err: QueryError | null, rows: any[]) => {
        if (err) {
            return res.status(500).json({ error: "Erro ao buscar eventos" });
        }

        const total = rows.length;
        return res.json({ places: rows, total });
    });
});



  


// Inicializa o servidor
server.listen(3000, () => {
    console.log("Servidor rodando em http://localhost:3000")
})
