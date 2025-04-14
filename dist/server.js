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
const bcrypt_1 = __importDefault(require("bcrypt"));
const express_session_1 = __importDefault(require("express-session"));
const nunjucks_1 = __importDefault(require("nunjucks"));
const db_1 = __importDefault(require("./database/db"));
const server = (0, express_1.default)();
// Configurar sessão
server.use((0, express_session_1.default)({
    secret: "blackrun_seguro",
    resave: false,
    saveUninitialized: false
}));
// Middleware de proteção
function checkAuth(req, res, next) {
    if (req.session.userId) {
        return next();
    }
    res.redirect("/login");
}
// Configurar pasta pública
server.use(express_1.default.static("public"));
// Habilitar req.body
server.use(express_1.default.urlencoded({ extended: true }));
// Configurar template engine
nunjucks_1.default.configure("src/views", {
    express: server,
    noCache: true
});
// Rotas
server.get("/", (req, res) => {
    const userName = req.session.userName || null;
    return res.render("index.html", {
        title: "Blackrun",
        userName: userName
    });
});
server.get("/login", (req, res) => {
    return res.render("login.html");
});
//comentei pois quebrou dps que atualizei de js para typescript preciso refazer o criacao de conta e login feito para typescript
server.post("/saveuser", (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { name, email, password } = req.body;
    try {
        const hashedPassword = yield bcrypt_1.default.hash(password, 10);
        const query = `
            INSERT INTO users (
                name,
                email,
                password
            ) VALUES (?, ?, ?);
        `;
        const values = [name, email, hashedPassword];
        db_1.default.query(query, values, (err) => {
            if (err) {
                console.log("Erro ao cadastrar:", err);
                return res.send("Erro ao cadastrar o usuário");
            }
            console.log("Usuário cadastrado com sucesso!");
            return res.render("login.html", { userSaved: true });
        });
    }
    catch (error) {
        console.log("Erro interno:", error);
        res.send("Erro interno ao cadastrar");
    }
}));
server.post("/login", (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { email, password } = req.body;
    try {
        const rows = yield new Promise((resolve, reject) => {
            db_1.default.query("SELECT * FROM users WHERE email = ?", [email], (err, results) => {
                if (err)
                    return reject(err);
                resolve(results);
            });
        });
        if (rows.length === 0) {
            res.render("login.html", { loginFailed: true });
            return;
        }
        const user = rows[0];
        const match = yield bcrypt_1.default.compare(password, user.password);
        if (!match) {
            res.render("login.html", { loginFailed: true });
            return;
        }
        req.session.userId = user.id;
        req.session.userName = user.name;
        res.redirect("/create-point");
    }
    catch (err) {
        console.error("Erro no login:", err);
        res.render("login.html", { loginFailed: true });
    }
}));
server.get("/create-point", checkAuth, (req, res) => {
    const userId = req.session.userId;
    const query = `SELECT * FROM users WHERE id = ?`;
    db_1.default.query(query, [userId], (err, rows) => {
        if (err || rows.length === 0) {
            console.log("Erro ao buscar usuário:", err);
            return res.redirect("/login");
        }
        const user = rows[0];
        return res.render("create-point.html", { userName: user.name });
    });
});
server.post("/savepoint", (req, res) => {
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
    const values = [
        req.body.image,
        req.body.name,
        req.body.address,
        req.body.address2,
        req.body.state,
        req.body.city,
        req.body.items
    ];
    db_1.default.query(query, values, (err) => {
        if (err) {
            console.log(err);
            return res.send("Erro no cadastro");
        }
        console.log("Cadastrado com sucesso");
        return res.render("create-point.html", { saved: true });
    });
});
server.get("/search", (req, res) => {
    const search = req.query.search;
    if (!search) {
        return res.render("search-results.html", { total: 0 });
    }
    const query = `SELECT * FROM places WHERE city LIKE ?`;
    db_1.default.query(query, [`%${search}%`], (err, rows) => {
        if (err) {
            return console.log(err);
        }
        const total = rows.length;
        return res.render("search-results.html", { places: rows, total: total });
    });
});
server.get("/logout", (req, res) => {
    req.session.destroy((err) => {
        if (err) {
            return res.send("Erro ao fazer logout");
        }
        res.redirect("/");
    });
});
server.get("/eventos", (req, res) => {
    const query = `SELECT * FROM places`;
    db_1.default.query(query, (err, rows) => {
        if (err) {
            return console.log(err);
        }
        const total = rows.length;
        return res.render("search-results.html", { places: rows, total: total });
    });
});
// Inicializa o servidor
server.listen(3000, () => {
    console.log("Servidor rodando em http://127.0.0.1:3000");
});
