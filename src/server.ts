
import express, { Request, Response, NextFunction } from "express"
import bcrypt from "bcrypt"
import session from "express-session"
import nunjucks from "nunjucks"
import db from "./database/db"
import { QueryError } from "mysql2"



const server = express()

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

// Middleware de proteção
function checkAuth(req: Request, res: Response, next: NextFunction) {
    if ((req.session as any).userId) {
        return next()
    }
    res.redirect("/login")
}


// Configurar pasta pública
server.use(express.static("public"))

// Habilitar req.body
server.use(express.urlencoded({ extended: true }))

// Configurar template engine
nunjucks.configure("src/views", {
    express: server,
    noCache: true
})

// Rotas
server.get("/", (req: Request, res: Response) => {
    const userName = (req.session as any).userName || null
    return res.render("index.html", {
        title: "Blackrun",
        userName: userName
    })
})

server.get("/login", (req: Request, res: Response) => {
    return res.render("login.html")
})

//comentei pois quebrou dps que atualizei de js para typescript preciso refazer o criacao de conta e login feito para typescript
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
                return res.status(401).send("Usuário não encontrado");
            }

            const user = results[0];
            const match = await bcrypt.compare(password, user.password);

            if (!match) {
                return res.status(401).send("Senha incorreta");
            }

            // ✅ Salvar dados na sessão
            (req.session as any).userId = user.id;
            (req.session as any).userName = user.name;

            console.log("Login realizado com sucesso!");
            return res.redirect('/');
        });
    } catch (error) {
        console.error("Erro interno no login:", error);
        res.status(500).send("Erro interno ao fazer login");
    }
});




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

server.get("/logout", (req: Request, res: Response) => {
    req.session.destroy((err: Error) => {
        if (err) {
            return res.send("Erro ao fazer logout")
        }

        res.redirect("/")
    })
})

server.get("/eventos", (req: Request, res: Response) => {
    const query = `SELECT * FROM places`
    db.query(query, (err: QueryError | null, rows: any[]) => {

        if (err) {
            return console.log(err)
        }

        const total = rows.length
        return res.render("search-results.html", { places: rows, total: total })
    })
})


// Inicializa o servidor
server.listen(3000, () => {
    console.log("Servidor rodando em http://localhost:3000")
})
