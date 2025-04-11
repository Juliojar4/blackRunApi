import express, { Request, Response, NextFunction } from "express";
import createError from 'http-errors';
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import db from "../database/db";
import { QueryError } from "mysql2";
import dotenv from 'dotenv';

import { convertToDatabaseFormat } from './../helpers/dateUtils';

dotenv.config();

const router = express.Router();
const JWT_SECRET = process.env.JWT_SECRET || "blackrun";


// Rotas
router.get("/", (req: Request, res: Response) => {
    const userName = (req.session as any).userName || null;
    res.json({ title: "Blackrun", userName });
});

// Registro Completo
router.post("/novousuario", async (req: Request, res: Response, next: NextFunction): Promise<void> => {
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

    // Parse do nascimento (converte de dd-mm-yyyy para yyyy-mm-dd usando a função de utilitário)
    let birthDate: Date | null = null;
    if (typeof datanascimento === "string" && /^\d{2}-\d{2}-\d{4}$/.test(datanascimento)) {
        const mysqlFormattedDate = convertToDatabaseFormat(datanascimento); // Converte para yyyy-mm-dd
        birthDate = new Date(mysqlFormattedDate);  // Cria o objeto Date com a data convertida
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
        !birthDate || // Não valida idade, apenas permite qualquer data válida de nascimento
        !["Masculino", "Feminino"].includes(sexo) || // 👈 só 2 gêneros agora
        typeof aceitarecebermkt !== "boolean"
    ) {
        return next(createError(400, "Dados inválidos ou incompletos."));
    }

    try {
        // Primeiro, verificar se o email já existe
        const checkEmailQuery = "SELECT id FROM users WHERE email = ?";
        db.query(checkEmailQuery, [email], (err: QueryError | null, result: any) => {
            if (err) {
                console.error("Erro ao verificar email:", err);
                return next(createError(500, "Erro ao verificar email."));
            }

            if (result.length > 0) {
                // Email já existe, retorna erro 409
                return next(createError(409, "Email já cadastrado. Tente outro."));
            }

            // Se o email não existir, continuar com a criação do usuário
            const hashedPassword = bcrypt.hashSync(password, 10);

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
                nomecontatodeemergencia, birthDate.toISOString().split('T')[0],  // Passa para o formato yyyy-mm-dd
                sexo, aceitarecebermkt, userRole
            ];

            db.query(query, values, (err: QueryError | null) => {
                if (err) {
                    console.error("Erro ao cadastrar:", err);
                    return next(createError(500, "Erro ao cadastrar o usuário."));
                }

                // Imprimir mensagem no terminal quando o usuário for criado com sucesso
                console.log(`Novo usuário criado: ${name} - Email: ${email}`);

                res.status(201).json({ message: "Usuário cadastrado com sucesso!" });
            });
        });
    } catch (error) {
        console.error("Erro interno:", error);
        return next(createError(500, "Erro interno ao cadastrar."));
    }
});


// Login
router.post("/login", async (req: Request, res: Response, next: NextFunction) => {
    const { email, password } = req.body;

    try {
        // Verifica se o email e senha foram fornecidos
        if (!email || !password) {
            return next(createError(400, "Email e senha são obrigatórios"));
        }

        // Consulta ao banco de dados para verificar o usuário
        const query = "SELECT * FROM users WHERE email = ?";
        const [results]: any[] = await db.promise().query(query, [email]);

        if (results.length === 0) {
            return next(createError(401, "Verifique seus dados"));
        }

        const user = results[0];

        // Verificação da senha
        const match = await bcrypt.compare(password, user.password);
        if (!match) {
            return next(createError(401, "Senha incorreta"));
        }

        // Criação do token JWT
        const token = jwt.sign(
            {
                id: user.id,
                name: user.name,
                role: user.role
            },
            JWT_SECRET,  // Utilizando a variável do .env
            { expiresIn: "1d" }
        );

        // Configuração da sessão
        (req.session as any).userId = user.id;
        (req.session as any).userName = user.name;

        // Configuração do cookie
        res.cookie("token", token, {
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            maxAge: 24 * 60 * 60 * 1000 // 1 dia
        });

        // Resposta com sucesso
        res.json({
            message: "Login realizado com sucesso",
            token,
            user: {
                id: user.id,
                name: user.name,
                role: user.role
            }
        });
    } catch (error: any) {
        // Caso o erro seja gerado pelo createError, passa para o next
        if (error.status) {
            return next(error);
        }

        // Caso seja um erro inesperado, retorna erro genérico 500
        console.error(error); // Log do erro para depuração
        return next(createError(500, "Erro interno ao fazer login"));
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

// Buscar todos os eventos retorna tudo
// router.get("/eventos", (req: Request, res: Response) => {
//     db.query("SELECT * FROM events", (err: QueryError | null, rows: any[]) => {
//         if (err) return res.status(500).json({ error: "Erro ao buscar eventos" });

//         const total = rows.length;
//         res.json({ events: rows, total });
//     });
// });

//retorna os dados essenciais dos eventos para mostrar em uma pagina onde o usuario clicaria para abrir o evento
router.get("/eventos", (req: Request, res: Response) => {
    const { page = 1, limit = 10 } = req.query; // Página e limite de itens
    const offset = (parseInt(page as string) - 1) * parseInt(limit as string);
    
    // Query para pegar os eventos com imagem, título, data de início e fim, e endereço
    db.query(`
        SELECT id, title, start_date, end_date, highlight_image, location_name, full_address
        FROM eventos
        LIMIT ? OFFSET ?`, 
        [limit, offset], 
        (err: QueryError | null, rows: any[]) => {
            if (err) return res.status(500).json({ error: "Erro ao buscar eventos" });

            // Contar o total de eventos
            db.query("SELECT COUNT(*) as total FROM eventos", (err2, result: any) => {
                if (err2) return res.status(500).json({ error: "Erro ao contar eventos" });

                const total = result[0].total;

                // Formatando os dados para incluir apenas o necessário
                const formattedEvents = rows.map(event => ({
                    id: event.id,
                    title: event.title,
                    start_date: event.start_date,
                    end_date: event.end_date,
                    highlight_image: event.highlight_image,
                    location: {
                        name: event.location_name,
                        address: event.full_address
                    }
                }));

                // Retornar os eventos formatados com total
                res.json({ events: formattedEvents, total });
            });
        });
});

//retornar todos os dados de um evento
router.get("/evento/:id", (req: Request, res: Response, next: Function) => {
    const { id } = req.params; // Pega o ID do evento pela URL

    // Query para pegar os dados do evento específico
    db.query(`
        SELECT id, title, start_date, end_date, highlight_image, location_name, full_address
        FROM eventos
        WHERE id = ?`, 
        [id], 
        (err: QueryError | null, rows: any[]) => {
            if (err) return next(createError(500, "Erro interno ao buscar evento"));

            // Se o evento não for encontrado
            if (rows.length === 0) {
                return next(createError(404, "Evento não encontrado"));
            }

            const event = rows[0];

            // Formatando os dados do evento para incluir apenas o necessário
            const formattedEvent = {
                id: event.id,
                title: event.title,
                start_date: event.start_date,
                end_date: event.end_date,
                highlight_image: event.highlight_image,
                location: {
                    name: event.location_name,
                    address: event.full_address
                }
            };

            // Retornar o evento formatado
            res.json({ event: formattedEvent });
        });
});




//novo evento
router.post("/novoevento", async (req: Request, res: Response, next: NextFunction): Promise<void> => {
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
        return next(createError(401, "Token não fornecido"));
    }

    let decoded: any;
    try {
        // Verifica se o token é válido
        decoded = jwt.verify(token, JWT_SECRET);
    } catch (err) {
        return next(createError(403, "Token inválido"));
    }

    // 🔐 2. Verificar se o role permite criar evento
    if (!["admin", "donodevento"].includes(decoded.role)) {
        return next(createError(403, "Permissão insuficiente para criar eventos."));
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
        return next(createError(400, "Preencha os campos obrigatórios: título, datas e ao menos uma modalidade."));
    }

    // Converte as datas de dd-MM-yyyy para yyyy-MM-dd usando a função do utilitário
    const formattedStartDate = convertToDatabaseFormat(start_date);
    const formattedEndDate = convertToDatabaseFormat(end_date);

    const eventQuery = `
        INSERT INTO eventos (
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
        formattedStartDate, // Usando a data formatada
        formattedEndDate,   // Usando a data formatada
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
                return next(createError(500, "Erro ao inserir evento"));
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
        return next(createError(500, "Erro inesperado ao cadastrar evento"));
    }
});



//editar evento
router.put("/evento/:id", async (req: Request, res: Response, next: NextFunction): Promise<void> => {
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
        return next(createError(401, "Token não fornecido"));
    }

    let decoded: any;
    try {
        decoded = jwt.verify(token, JWT_SECRET);
    } catch (err) {
        return next(createError(403, "Token inválido"));
    }

    // 🔐 2. Verificar se o role permite editar evento
    if (!["admin", "donodevento"].includes(decoded.role)) {
        return next(createError(403, "Permissão insuficiente para editar eventos."));
    }

    const { id } = req.params;

    // ✅ 3. Prosseguir com edição do evento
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

    // Se ao menos 1 campo for enviado, prosseguir com a atualização
    if (Object.keys(req.body).length === 0) {
        return next(createError(400, "Pelo menos um campo precisa ser enviado para a edição"));
    }

    // Converte as datas de dd-MM-yyyy para yyyy-MM-dd
    const formattedStartDate = start_date ? convertToDatabaseFormat(start_date) : undefined;
    const formattedEndDate = end_date ? convertToDatabaseFormat(end_date) : undefined;

    // Utiliza reduce para dinamicamente formar a query e valores de atualização
    const updateFields = {
        title,
        description,
        highlight_image,
        start_date: formattedStartDate,
        end_date: formattedEndDate,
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
        hide_price: hide_price ? 1 : 0,
        status,
        visibility,
        sponsors: JSON.stringify(sponsors || []),
        ads: JSON.stringify(ads || {}),
        results: JSON.stringify(results || {})
    };

    // Filtra os campos que foram realmente enviados
    const setValues = Object.entries(updateFields)
        .filter(([key, value]) => value !== undefined && value !== null) // Remove campos com valores indefinidos ou nulos
        .map(([key, value]) => `${key} = ?`); // Cria o formato "campo = ?"
    
    // Se não houver campos a atualizar, retorna um erro
    if (setValues.length === 0) {
        return next(createError(400, "Nenhum campo fornecido para atualização."));
    }

    // Cria os valores a serem passados para a query
    const eventValues = Object.entries(updateFields)
        .filter(([key, value]) => value !== undefined && value !== null) // Filtra novamente
        .map(([key, value]) => value); // Extrai os valores dos campos

    // Adiciona o ID no final para a cláusula WHERE
    eventValues.push(id);

    // Cria a query dinamicamente
    const updateQuery = `
        UPDATE eventos SET 
        ${setValues.join(", ")}
        WHERE id = ?
    `;

    try {
        db.query(updateQuery, eventValues, (err: QueryError | null, result: any) => {
            if (err) {
                console.error("❌ Erro ao atualizar evento:", err?.message || err);
                return next(createError(500, "Erro ao atualizar evento"));
            }

            // Verifica se o evento foi encontrado e atualizado
            if (result.affectedRows === 0) {
                return next(createError(404, "Evento não encontrado"));
            }

            console.log("✅ Evento atualizado com ID:", id);

            // Atualizar modalidades
            if (modalities && modalities.length > 0) {
                modalities.forEach((modality: any, index: number) => {
                    const { title, price, route_description, official_photo } = modality;

                    const modQuery = `
                        INSERT INTO modalities (event_id, title, price, route_description, official_photo)
                        VALUES (?, ?, ?, ?, ?)
                        ON DUPLICATE KEY UPDATE title = ?, price = ?, route_description = ?, official_photo = ?
                    `;
                    const modValues = [id, title, price, route_description, official_photo, title, price, route_description, official_photo];

                    db.query(modQuery, modValues, (err) => {
                        if (err) {
                            console.error(`❌ Modalidade ${index + 1} (${title}) falhou:`, err.message);
                        } else {
                            console.log(`✅ Modalidade ${index + 1} atualizada: ${title}`);
                        }
                    });
                });
            }

            // Atualizar tags
            if (tags && tags.length > 0) {
                tags.forEach((tag: string) => {
                    db.query(`INSERT IGNORE INTO tags (name) VALUES (?)`, [tag], (err, tagResult: any) => {
                        if (err) {
                            console.error(`❌ Erro ao criar tag "${tag}":`, err.message);
                        } else {
                            const tagId = tagResult.insertId;
                            if (tagId) {
                                db.query(`INSERT INTO event_tags (event_id, tag_id) VALUES (?, ?)`, [id, tagId]);
                            } else {
                                db.query(`SELECT id FROM tags WHERE name = ?`, [tag], (err, rows: any[]) => {
                                    if (!err && rows.length > 0) {
                                        const existingTagId = rows[0].id;
                                        db.query(`INSERT INTO event_tags (event_id, tag_id) VALUES (?, ?)`, [id, existingTagId]);
                                    }
                                });
                            }
                        }
                    });
                });
            }

            res.status(200).json({ message: "Evento atualizado com sucesso", eventId: id });
        });

    } catch (error: any) {
        console.error("❌ Erro inesperado:", error.message);
        return next(createError(500, "Erro inesperado ao atualizar evento"));
    }
});



//deletar evento
router.delete("/delevento/:id", async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const eventId = parseInt(req.params.id);

    if (isNaN(eventId)) {
        return next(createError(400, "ID do evento inválido."));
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
        return next(createError(401, "Token não fornecido"));
    }

    let decoded: any;
    try {
        // Verifica se o token é válido
        decoded = jwt.verify(token, JWT_SECRET);  // A chave secreta deve ser definida corretamente
    } catch (err) {
        // Se o token for inválido, retorna erro de autorização
        return next(createError(403, "Token inválido"));
    }

    // 🔐 Verificar se o usuário tem o role necessário (admin ou dono do evento)
    if (!["admin", "donodevento"].includes(decoded.role)) {
        // Se o role do usuário não for autorizado, retorna um erro de permissão
        return next(createError(403, "Permissão insuficiente para deletar evento."));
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
            db.query("DELETE FROM eventos WHERE id = ?", [eventId], (err, result) => {
                if (err) {
                    console.error("❌ Erro ao deletar evento:", err.message);
                    reject(err);
                } else if ((result as any).affectedRows === 0) {
                    return next(createError(404, "Evento não encontrado."));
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
        return next(createError(500, "Erro inesperado ao deletar evento."));
    }
});

// Buscar simples
// router.get("/search", (req: Request, res: Response) => {
//     const search = (req.query.search as string) || "itapetininga";

//     db.query("SELECT * FROM places WHERE city LIKE ?", [`%${search}%`], (err: QueryError | null, rows: any[]) => {
//         if (err) return res.status(500).json({ error: "Erro ao buscar dados." });

//         const total = rows.length;
//         res.json({ places: rows, total });
//     });
// });

//busca por tags
router.get("/search", (req: Request, res: Response) => {
    const search = (req.query.search as string) || "";

    const query = `
        SELECT 
            e.id, e.title, e.start_date, e.status, e.location_name, e.full_address
        FROM eventos e
        JOIN event_tags et ON e.id = et.event_id
        JOIN tags t ON et.tag_id = t.id
        WHERE t.name LIKE ?
        AND e.status = 'publicado'
        AND e.visibility = 'publico'
        GROUP BY e.id
        ORDER BY e.start_date ASC
    `;

    db.query(query, [`%${search}%`], (err: QueryError | null, rows: any[]) => {
        if (err) {
            console.error("❌ Erro ao buscar eventos:", err.message);
            return res.status(500).json({ error: "Erro ao buscar eventos." });
        }

        const formatDate = (dateInput: any) => {
            const date = new Date(dateInput);
            if (isNaN(date.getTime())) return "Data inválida";
            const day = String(date.getDate()).padStart(2, "0");
            const month = String(date.getMonth() + 1).padStart(2, "0");
            const year = date.getFullYear();
            return `${day}/${month}/${year}`;
        };

        const formattedEvents = rows.map((event: any) => {
            return {
                inscricoes: "Inscrições em breve!",
                titulo: event.title,
                data: formatDate(event.start_date),
                local: `${event.location_name}, ${event.full_address}`,
                evento_id: event.id,
                botao: "Ver detalhes"
            };
        });

        res.json({
            resultados: formattedEvents,
            total: formattedEvents.length
        });
    });
});



export default router;
