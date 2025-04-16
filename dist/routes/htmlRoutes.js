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
const express_1 = require("express");
const db_1 = __importDefault(require("../database/db"));
const bcrypt_1 = __importDefault(require("bcrypt"));
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const JWT_SECRET = "blackrun_jwt_super_seguro";
const router = (0, express_1.Router)();
function checkAuth(req, res, next) {
    var _a;
    const token = (_a = req.cookies) === null || _a === void 0 ? void 0 : _a.token;
    if (!token)
        return res.redirect("/login");
    jsonwebtoken_1.default.verify(token, JWT_SECRET, (err, decoded) => {
        if (err)
            return res.redirect("/login");
        req.user = decoded;
        req.session.userId = decoded.id;
        next();
    });
}
// Todas as rotas HTML daqui pra frente
router.get("/login", (req, res) => res.render("login.html"));
router.post("/saveuser", (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    console.log("req.body recebido:", req.body);
    const { name, email, password, endereco, numerocasa, bairro, cep, cidade, estado, pais, telefone, contatoemergencia, nomecontatodeemergencia, datanascimento, sexo, aceitarecebermkt } = req.body;
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const senhaRegex = /^(?=.*[A-Za-z])(?=.*\d)[A-Za-z\d]{6,20}$/;
    const telefoneRegex = /^\d{10,11}$/;
    const cepRegex = /^\d{8}$/;
    let age = 0;
    let birthDate = null;
    if (typeof datanascimento === "string" && /^\d{4}-\d{2}-\d{2}$/.test(datanascimento)) {
        birthDate = new Date(datanascimento);
        if (!isNaN(birthDate.getTime())) {
            const today = new Date();
            age = today.getFullYear() - birthDate.getFullYear();
            const monthDiff = today.getMonth() - birthDate.getMonth();
            if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birthDate.getDate())) {
                age--;
            }
        }
    }
    // Verificações com log
    if (!name || name.length < 3 || name.length > 50) {
        console.log("Nome inválido:", name);
        return res.render("login.html", { error: "Preencha corretamente todos os campos obrigatórios." });
    }
    if (!email || !emailRegex.test(email) || email.length < 5 || email.length > 100) {
        console.log("Email inválido:", email);
        return res.render("login.html", { error: "Preencha corretamente todos os campos obrigatórios." });
    }
    if (!password || !senhaRegex.test(password)) {
        console.log("Senha inválida:", password);
        return res.render("login.html", { error: "Preencha corretamente todos os campos obrigatórios." });
    }
    if (!endereco || endereco.length < 5 || endereco.length > 80) {
        console.log("Endereço inválido:", endereco);
        return res.render("login.html", { error: "Preencha corretamente todos os campos obrigatórios." });
    }
    if (!Number.isInteger(Number(numerocasa)) || numerocasa <= 0 || numerocasa > 99999) {
        console.log("Número da casa inválido:", numerocasa);
        return res.render("login.html", { error: "Preencha corretamente todos os campos obrigatórios." });
    }
    if (!bairro || bairro.length < 3 || bairro.length > 50) {
        console.log("Bairro inválido:", bairro);
        return res.render("login.html", { error: "Preencha corretamente todos os campos obrigatórios." });
    }
    if (!cepRegex.test(cep.toString())) {
        console.log("CEP inválido:", cep);
        return res.render("login.html", { error: "Preencha corretamente todos os campos obrigatórios." });
    }
    if (!cidade || cidade.length < 2 || cidade.length > 50) {
        console.log("Cidade inválida:", cidade);
        return res.render("login.html", { error: "Preencha corretamente todos os campos obrigatórios." });
    }
    if (!estado || estado.length !== 2) {
        console.log("Estado inválido:", estado);
        return res.render("login.html", { error: "Preencha corretamente todos os campos obrigatórios." });
    }
    if (!pais || pais.length < 3 || pais.length > 50) {
        console.log("País inválido:", pais);
        return res.render("login.html", { error: "Preencha corretamente todos os campos obrigatórios." });
    }
    if (!telefoneRegex.test(telefone.toString())) {
        console.log("Telefone inválido:", telefone);
        return res.render("login.html", { error: "Preencha corretamente todos os campos obrigatórios." });
    }
    if (!telefoneRegex.test(contatoemergencia.toString())) {
        console.log("Contato de emergência inválido:", contatoemergencia);
        return res.render("login.html", { error: "Preencha corretamente todos os campos obrigatórios." });
    }
    if (!nomecontatodeemergencia || nomecontatodeemergencia.length < 3 || nomecontatodeemergencia.length > 50) {
        console.log("Nome do contato de emergência inválido:", nomecontatodeemergencia);
        return res.render("login.html", { error: "Preencha corretamente todos os campos obrigatórios." });
    }
    if (!birthDate || isNaN(birthDate.getTime()) || age < 13) {
        console.log("Data de nascimento inválida ou menor de 13 anos:", datanascimento, "Idade:", age);
        return res.render("login.html", { error: "Preencha corretamente todos os campos obrigatórios." });
    }
    if (!["Masculino", "Feminino", "Outro", "Prefiro não dizer"].includes(sexo)) {
        console.log("Sexo inválido:", sexo);
        return res.render("login.html", { error: "Preencha corretamente todos os campos obrigatórios." });
    }
    // Normaliza o valor recebido
    const aceitarecebermktStr = String(aceitarecebermkt).toLowerCase();
    // Validação segura
    if (aceitarecebermktStr !== "true" && aceitarecebermktStr !== "false") {
        console.log("Valor de marketing inválido:", aceitarecebermktStr);
        return res.render("login.html", { error: "Preencha corretamente todos os campos obrigatórios." });
    }
    try {
        const hashed = yield bcrypt_1.default.hash(password, 10);
        const query = `
            INSERT INTO users (
                name, email, password, endereco, numerocasa, bairro, cep,
                cidade, estado, pais, telefone, contatoemergencia,
                nomecontatodeemergencia, datanascimento, sexo, aceitarecebermkt
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `;
        const values = [
            name, email, hashed, endereco, numerocasa, bairro, cep,
            cidade, estado.toUpperCase(), pais, telefone, contatoemergencia,
            nomecontatodeemergencia, datanascimento, sexo,
            aceitarecebermktStr === "true" ? 1 : 0
        ];
        db_1.default.query(query, values, (err) => {
            if (err) {
                console.error("Erro ao cadastrar:", err);
                return res.render("login.html", { error: "Erro ao cadastrar no banco." });
            }
            console.log("Usuário cadastrado com sucesso:", name, email);
            res.render("login.html", { userSaved: true });
        });
    }
    catch (error) {
        console.error("Erro interno:", error);
        res.render("login.html", { error: "Erro interno ao cadastrar." });
    }
}));
router.post("/login", (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { email, password } = req.body;
    db_1.default.query("SELECT * FROM users WHERE email = ?", [email], (err, results) => __awaiter(void 0, void 0, void 0, function* () {
        if (err || results.length === 0)
            return res.status(401).send("Login inválido");
        const user = results[0];
        const match = yield bcrypt_1.default.compare(password, user.password);
        if (!match)
            return res.status(401).send("Login inválido");
        const token = jsonwebtoken_1.default.sign({ id: user.id, name: user.name }, JWT_SECRET, { expiresIn: "1d" });
        req.session.userId = user.id;
        req.session.userName = user.name;
        res.cookie("token", token, { httpOnly: true, maxAge: 86400000 });
        res.redirect("/");
    }));
}));
router.get("/create-point", checkAuth, (req, res) => {
    const userId = req.session.userId;
    db_1.default.query("SELECT * FROM users WHERE id = ?", [userId], (err, rows) => {
        if (err || rows.length === 0)
            return res.redirect("/login");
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
    db_1.default.query(query, values, (err) => {
        if (err)
            return res.send("Erro no cadastro");
        res.render("create-point.html", { saved: true });
    });
});
router.get("/search", (req, res) => {
    const search = req.query.search;
    if (!search)
        return res.render("search-results.html", { total: 0 });
    db_1.default.query("SELECT * FROM places WHERE city LIKE ?", [`%${search}%`], (err, rows) => {
        if (err)
            return res.send("Erro na busca");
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
    db_1.default.query("SELECT * FROM places", (err, rows) => {
        if (err)
            return res.send("Erro ao carregar eventos");
        res.render("search-results.html", { places: rows, total: rows.length });
    });
});
exports.default = router;
