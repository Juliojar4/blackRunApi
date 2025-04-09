import express, { Request, Response, NextFunction } from "express";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import db from "../database/db";
import { QueryError } from "mysql2";
import { ResultSetHeader } from 'mysql2';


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

// // Registro Basico
// router.post("/saveuser", async (req: Request, res: Response): Promise<void> => {
//     const { name, email, password } = req.body;
//     if (!name || !email || !password) {
//         res.status(400).json({ error: "Todos os campos são obrigatórios." });
//         return;
//     }

//     try {
//         const hashedPassword = await bcrypt.hash(password, 10);
//         const query = "INSERT INTO users (name, email, password) VALUES (?, ?, ?)";
//         const values = [name, email, hashedPassword];

//         db.query(query, values, (err: QueryError | null) => {
//             if (err) {
//                 console.error("Erro ao cadastrar:", err);
//                 res.status(500).json({ error: "Erro ao cadastrar o usuário." });
//                 return;
//             }
//             res.status(201).json({ message: "Usuário cadastrado com sucesso!" });
//         });
//     } catch (error) {
//         res.status(500).json({ error: "Erro interno ao cadastrar." });
//     }
// });

// Registro Completo
router.post("/saveuser", async (req: Request, res: Response): Promise<void> => {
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

    // Regex e validações
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const senhaRegex = /^(?=.*[A-Za-z])(?=.*\d)[A-Za-z\d]{6,20}$/;
    const telefoneRegex = /^\d{10,11}$/;
    const cepRegex = /^\d{8}$/;

    const userRole = "usuario"; // 👈 sempre será usuário por padrão

    // Parse do nascimento (sem verificação de idade)
    let birthDate: Date | null = null;
    if (typeof datanascimento === "string" && /^\d{4}-\d{2}-\d{2}$/.test(datanascimento)) {
        birthDate = new Date(datanascimento);
    }

    // Validações
    if (
        !name || name.length < 3 || name.length > 50 ||
        !email || !emailRegex.test(email) || email.length < 5 || email.length > 100 ||
        !password || !senhaRegex.test(password) ||
        !endereco || endereco.length < 5 || endereco.length > 80 ||
        !Number.isInteger(numerocasa) || numerocasa <= 0 || numerocasa > 99999 ||
        !bairro || bairro.length < 3 || bairro.length > 50 ||
        !cepRegex.test(cep.toString()) ||
        !cidade || cidade.length < 2 || cidade.length > 50 ||
        !estado || estado.length !== 2 ||
        !pais || pais.length < 3 || pais.length > 50 ||
        !telefoneRegex.test(telefone.toString()) ||
        !telefoneRegex.test(contatoemergencia.toString()) ||
        !nomecontatodeemergencia || nomecontatodeemergencia.length < 3 || nomecontatodeemergencia.length > 50 ||
        !birthDate || isNaN(birthDate.getTime()) ||
        !["Masculino", "Feminino"].includes(sexo) || // 👈 só 2 gêneros agora
        typeof aceitarecebermkt !== "boolean"
    ) {
        res.status(400).json({ error: "Dados inválidos ou incompletos." });
        return;
    }

    try {
        const hashedPassword = await bcrypt.hash(password, 10);

        const query = `
            INSERT INTO users (
                name, email, password, endereco, numerocasa, bairro, cep,
                cidade, estado, pais, telefone, contatoemergencia,
                nomecontatodeemergencia, datanascimento, sexo, aceitarecebermkt, role
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `;

        const values = [
            name, email, hashedPassword, endereco, numerocasa, bairro, cep,
            cidade, estado.toUpperCase(), pais, telefone, contatoemergencia,
            nomecontatodeemergencia, datanascimento, sexo, aceitarecebermkt, userRole
        ];

        db.query(query, values, (err: QueryError | null) => {
            if (err) {
                console.error("Erro ao cadastrar:", err);
                res.status(500).json({ error: "Erro ao cadastrar o usuário." });
                return;
            }

            res.status(201).json({ message: "Usuário cadastrado com sucesso!" });
        });
    } catch (error) {
        console.error("Erro interno:", error);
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

            // Adiciona o role no payload do JWT
            const token = jwt.sign({ 
                id: user.id, 
                name: user.name,
                role: user.role // Aqui você está incluindo o role do usuário no token
            }, JWT_SECRET, { expiresIn: "1d" });

            (req.session as any).userId = user.id;
            (req.session as any).userName = user.name;

            res.cookie("token", token, {
                httpOnly: true,
                secure: process.env.NODE_ENV === "production",
                maxAge: 24 * 60 * 60 * 1000 // 1 dia
            });

            res.json({ message: "Login realizado com sucesso", token, user: { id: user.id, name: user.name, role: user.role } });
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

// Criar evento simples
// router.post("/savepoint", async (req: Request, res: Response): Promise<void> => {
//     const { image, name, address, address2, state, city, items } = req.body;

//     if (!image || !name || !address || !state || !city || !items) {
//         res.status(400).json({ error: "Preencha todos os campos obrigatórios." });
//         return;
//     }

//     const query = `
//         INSERT INTO places (image, name, address, address2, state, city, items)
//         VALUES (?, ?, ?, ?, ?, ?, ?)
//     `;
//     const values = [image, name, address, address2 || "", state, city, items];

//     try {
//         db.query(query, values, (err: QueryError | null) => {
//             if (err) {
//                 res.status(500).json({ error: "Erro ao cadastrar o evento" });
//                 return;
//             }
//             res.status(201).json({ message: "Evento cadastrado com sucesso" });
//         });
//     } catch (error) {
//         res.status(500).json({ error: "Erro interno ao salvar evento" });
//     }
// });

//savepoint completo
router.post("/novoevento", async (req: Request, res: Response): Promise<void> => {
    // 🔒 1. Verificar autenticação
    const authHeader = req.headers["authorization"];
    const cookieToken = req.cookies?.token;

    let token: string | undefined;

    if (authHeader && authHeader.startsWith("Bearer ")) {
        token = authHeader.split(" ")[1];
    } else if (cookieToken) {
        token = cookieToken;
    }

    if (!token) {
        res.status(401).json({ error: "Token não fornecido" });
        return;
    }

    let decoded: any;
    try {
        decoded = jwt.verify(token, JWT_SECRET);
    } catch (err) {
        res.status(403).json({ error: "Token inválido" });
        return;
    }

    // 🔐 2. Verificar se o role permite criar evento
    if (!["admin", "donodevento"].includes(decoded.role)) {
        res.status(403).json({ error: "Permissão insuficiente para criar eventos." });
        return;
    }

    // ✅ 3. Prosseguir com criação do evento
    const {
        title,
        description,
        highlight_image,
        start_date,
        end_date,
        start_time,
        end_time,
        opening_datetime,
        closing_datetime,
        location_name,
        full_address,
        organizer_name,
        organizer_site,
        organizer_phone,
        general_info,
        official_photos,
        rules,
        general_notice,
        important_notice,
        hide_price,
        status,
        visibility,
        sponsors,
        ads,
        results,
        modalities,
        tags
    } = req.body;

    console.log("📥 Dados recebidos:", req.body);

    if (!title || !start_date || !end_date || !modalities || modalities.length === 0) {
        res.status(400).json({ error: "Preencha os campos obrigatórios: título, datas e ao menos uma modalidade." });
        return;
    }

    const eventQuery = `
        INSERT INTO events (
            title, description, highlight_image,
            start_date, end_date, start_time, end_time,
            opening_datetime, closing_datetime,
            location_name, full_address,
            organizer_name, organizer_site, organizer_phone,
            general_info, official_photos, rules,
            general_notice, important_notice,
            hide_price, status, visibility,
            sponsors, ads, results
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;

    const eventValues = [
        title,
        description || "",
        highlight_image || null,
        start_date,
        end_date,
        start_time || null,
        end_time || null,
        opening_datetime || null,
        closing_datetime || null,
        location_name || "",
        full_address || "",
        organizer_name || "",
        organizer_site || "",
        organizer_phone || "",
        general_info || "",
        official_photos || "",
        rules || "",
        general_notice || "",
        important_notice || "",
        hide_price ? 1 : 0,
        status || "rascunho",
        visibility || "publico",
        JSON.stringify(sponsors || []),
        JSON.stringify(ads || {}),
        JSON.stringify(results || {})
    ];

    try {
        db.query(eventQuery, eventValues, (err: QueryError | null, result: any) => {
            if (err) {
                console.error("❌ Erro ao inserir evento:", err?.message || err);
                res.status(500).json({ error: "Erro ao inserir evento" });
                return;
            }

            const eventId = result.insertId;
            console.log("✅ Evento inserido com ID:", eventId);

            // Inserir modalidades
            if (modalities.length > 0) {
                modalities.forEach((modality: any, index: number) => {
                    const { title, price, route_description, official_photo } = modality;

                    const modQuery = `
                        INSERT INTO modalities (event_id, title, price, route_description, official_photo)
                        VALUES (?, ?, ?, ?, ?)
                    `;
                    const modValues = [eventId, title, price, route_description, official_photo];

                    db.query(modQuery, modValues, (err) => {
                        if (err) {
                            console.error(`❌ Modalidade ${index + 1} (${title}) falhou:`, err.message);
                        } else {
                            console.log(`✅ Modalidade ${index + 1} inserida: ${title}`);
                        }
                    });
                });
            }

            // Inserir tags
            if (tags && tags.length > 0) {
                tags.forEach((tag: string) => {
                    db.query(`INSERT IGNORE INTO tags (name) VALUES (?)`, [tag], (err, tagResult: any) => {
                        if (err) {
                            console.error(`❌ Erro ao criar tag "${tag}":`, err.message);
                        } else {
                            const tagId = tagResult.insertId;
                            if (tagId) {
                                db.query(`INSERT INTO event_tags (event_id, tag_id) VALUES (?, ?)`, [eventId, tagId]);
                            } else {
                                db.query(`SELECT id FROM tags WHERE name = ?`, [tag], (err, rows: any[]) => {
                                    if (!err && rows.length > 0) {
                                        const existingTagId = rows[0].id;
                                        db.query(`INSERT INTO event_tags (event_id, tag_id) VALUES (?, ?)`, [eventId, existingTagId]);
                                    }
                                });
                            }
                        }
                    });
                });
            }

            res.status(201).json({ message: "Evento cadastrado com sucesso", eventId });
        });

    } catch (error: any) {
        console.error("❌ Erro inesperado:", error.message);
        res.status(500).json({ error: "Erro inesperado ao cadastrar evento" });
    }
});


//deletar evento
router.delete("/delevento/:id", async (req: Request, res: Response): Promise<void> => {
    const eventId = parseInt(req.params.id);

    if (isNaN(eventId)) {
        res.status(400).json({ error: "ID do evento inválido." });
        return;
    }

    // 🔒 Verificar autenticação e autorização (role)
    const authHeader = req.headers["authorization"];
    const cookieToken = req.cookies?.token;

    let token: string | undefined;

    if (authHeader && authHeader.startsWith("Bearer ")) {
        token = authHeader.split(" ")[1];
    } else if (cookieToken) {
        token = cookieToken;
    }

    if (!token) {
        res.status(401).json({ error: "Token não fornecido" });
        return;
    }

    let decoded: any;
    try {
        decoded = jwt.verify(token, JWT_SECRET);
    } catch (err) {
        res.status(403).json({ error: "Token inválido" });
        return;
    }

    // 🔐 Verificar se o usuário tem o role necessário (admin ou dono do evento)
    if (!["admin", "donodevento"].includes(decoded.role)) {
        res.status(403).json({ error: "Permissão insuficiente para deletar evento." });
        return;
    }

    try {
        // Apaga os relacionamentos com tags
        await new Promise<void>((resolve, reject) => {
            db.query("DELETE FROM event_tags WHERE event_id = ?", [eventId], (err) => {
                if (err) {
                    console.error("❌ Erro ao deletar tags do evento:", err.message);
                    reject(err);
                } else {
                    console.log("🗑️ Tags do evento removidas.");
                    resolve();
                }
            });
        });

        // Apaga modalidades
        await new Promise<void>((resolve, reject) => {
            db.query("DELETE FROM modalities WHERE event_id = ?", [eventId], (err) => {
                if (err) {
                    console.error("❌ Erro ao deletar modalidades do evento:", err.message);
                    reject(err);
                } else {
                    console.log("🗑️ Modalidades do evento removidas.");
                    resolve();
                }
            });
        });

        // Apaga o evento principal
        await new Promise<void>((resolve, reject) => {
            db.query("DELETE FROM events WHERE id = ?", [eventId], (err, result) => {
                if (err) {
                    console.error("❌ Erro ao deletar evento:", err.message);
                    reject(err);
                } else if ((result as any).affectedRows === 0) {
                    res.status(404).json({ error: "Evento não encontrado." });
                    return;
                } else {
                    console.log("✅ Evento deletado com sucesso.");
                    resolve();
                }
            });
        });

        // Limpa tags órfãs (que não estão mais vinculadas a nenhum evento)
        await new Promise<void>((resolve, reject) => {
            db.query(`
                DELETE FROM tags
                WHERE id NOT IN (SELECT DISTINCT tag_id FROM event_tags)
            `, (err) => {
                if (err) {
                    console.error("⚠️ Erro ao limpar tags órfãs:", err.message);
                    reject(err);
                } else {
                    console.log("🧹 Tags órfãs removidas.");
                    resolve();
                }
            });
        });

        res.status(200).json({ message: "Evento e dados relacionados deletados com sucesso." });

    } catch (error: any) {
        console.error("❌ Erro inesperado ao deletar evento:", error.message);
        res.status(500).json({ error: "Erro inesperado ao deletar evento." });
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
