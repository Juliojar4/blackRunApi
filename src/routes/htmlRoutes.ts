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

router.post("/saveuser", async (req: Request, res: Response) => {
    console.log("req.body recebido:", req.body);

    const {
        name,
        email,
        password,
        endereco,
        numerocasa,
        bairro,
        cep,
        cidade,
        estado,
        pais,
        telefone,
        contatoemergencia,
        nomecontatodeemergencia,
        datanascimento,
        sexo,
        aceitarecebermkt
    } = req.body;

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const senhaRegex = /^(?=.*[A-Za-z])(?=.*\d)[A-Za-z\d]{6,20}$/;
    const telefoneRegex = /^\d{10,11}$/;
    const cepRegex = /^\d{8}$/;

    let age = 0;
    let birthDate: Date | null = null;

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
        const hashed = await bcrypt.hash(password, 10);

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
        

        db.query(query, values, (err) => {
            if (err) {
                console.error("Erro ao cadastrar:", err);
                return res.render("login.html", { error: "Erro ao cadastrar no banco." });
            }

            console.log("Usuário cadastrado com sucesso:", name, email);
            res.render("login.html", { userSaved: true });
        });

    } catch (error) {
        console.error("Erro interno:", error);
        res.render("login.html", { error: "Erro interno ao cadastrar." });
    }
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
