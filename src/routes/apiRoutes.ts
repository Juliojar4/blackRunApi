import express, { Request, Response, NextFunction } from "express";
import createError from 'http-errors';
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import db from "../database/db";
import { QueryError } from "mysql2";
import dotenv from 'dotenv';
import rateLimit from 'express-rate-limit';
import validator from 'validator';



//middlewares
import { checkAuth } from './../middlewares/checkAuth'; 
import { checkRole } from './../middlewares/checkRole'; 

//helpers
import { formatDate } from './../helpers/dateUtils'; 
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
        nome,
        sobrenome,
        email,
        senha
    } = req.body;

    // Regex e validações
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const senhaRegex = /^(?=.*[A-Za-z])(?=.*\d)[A-Za-z\d]{6,20}$/;

    const userRole = "user"; // sempre será usuário por padrão

    // Validações
    if (
        !nome || nome.length < 3 || nome.length > 50 ||
        !sobrenome || sobrenome.length < 3 || sobrenome.length > 50 ||
        !email || !emailRegex.test(email) || email.length < 5 || email.length > 100 ||
        !senha || !senhaRegex.test(senha)
    ) {
        return next(createError(400, "dados invalidos ou incompletos."));
    }

    try {
        // Primeiro, verificar se o email já existe
        const checkEmailQuery = "SELECT id FROM users WHERE email = ?";
        db.query(checkEmailQuery, [email], (err: QueryError | null, result: any) => {
            if (err) {
                console.error("Error checking email:", err);
                return next(createError(500, "erro checar se o email e valido."));
            }

            if (result.length > 0) {
                // Email already exists, return error 409
                return next(createError(409, "Não foi possivel criar conta com esse email."));
            }

            // If email does not exist, continue with user creation
            const hashedPassword = bcrypt.hashSync(senha, 10);

            const query = `
                INSERT INTO users (
                    first_name, last_name, email, password, role
                ) VALUES (?, ?, ?, ?, ?)
            `;

            const values = [
                nome, sobrenome, email, hashedPassword, userRole
            ];

            db.query(query, values, (err: QueryError | null) => {
                if (err) {
                    console.error("Error registering user:", err);
                    return next(createError(500, "Error registering user."));
                }

                // Log message when user is created successfully
                console.log(`Novo usuario criado: ${nome} ${sobrenome} - Email: ${email}`);

                res.status(201).json({ message: "Usuario registrado com sucesso" });
            });
        });
    } catch (error) {
        console.error("erro ao criar conta:", error);
        return next(createError(500, "erro ao criar conta."));
    }
});

//editar informacoes do usuario
router.put("/usuario/:id", checkAuth, checkRole(["admin", "events_owner", "user"]), async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const { id } = req.params;
    const userId = (req as any).user.id; // Agora 'req.user' contém as informações do usuário decodificadas pelo middleware 'checkAuth'
    const requesterRole = (req as any).user.role;

    // Busca o usuário alvo
    db.query("SELECT role FROM users WHERE id = ?", [id], async (err: QueryError | null, result: any[]) => {
        if (err) return next(createError(500, "Erro ao verificar o cargo do usuário alvo"));
        if (result.length === 0) return next(createError(404, "Usuário não encontrado"));

        const targetRole = result[0].role;

        // Regras de permissão
        if (userId != id && requesterRole === "user") {
            return next(createError(403, "voce so pode editar a própria conta."));
        }

        if (userId != id && requesterRole === "events_owner") {
            return next(createError(403, "voce so pode editar a própria conta."));
        }

        // admin pode tudo – sem bloqueio
        // Prosseguir com a edição
        const {
            first_name, last_name, email, password, address,
            house_number, neighborhood, postal_code, city,
            state, country, phone, emergency_contact_phone,
            emergency_contact_name, birth_date, gender, marketing_opt_in
        } = req.body;

        if (Object.keys(req.body).length === 0) {
            return next(createError(400, "Pelo menos um campo precisa ser enviado para a edição"));
        }

        const senhaRegex = /^(?=.*[A-Za-z])(?=.*\d)[A-Za-z\d]{6,20}$/;
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

        if (
            first_name && (first_name.length < 3 || first_name.length > 100) ||
            last_name && (last_name.length < 3 || last_name.length > 100) ||
            password && !senhaRegex.test(password) ||
            email && !emailRegex.test(email)
        ) {
            return next(createError(400, "Dados inválidos ou incompletos."));
        }

        const hashedPassword = password ? bcrypt.hashSync(password, 10) : undefined;

        // Proibido alterar esses campos
        const camposProibidos = ['role', 'created_at', 'updated_at', 'updated_by'];
        for (const campo of camposProibidos) {
            if (req.body.hasOwnProperty(campo)) {
                return next(createError(400, `O campo '${campo}' não pode ser alterado por esta rota.`));
            }
        }

        const updateFields: any = {
            first_name,
            last_name,
            password: hashedPassword,
            email,
            address,
            house_number,
            neighborhood,
            postal_code,
            city,
            state,
            country,
            phone,
            emergency_contact_phone,
            emergency_contact_name,
            birth_date,
            gender,
            marketing_opt_in,
            updated_by: userId
        };

        const setValues = Object.entries(updateFields)
            .filter(([_, value]) => value !== undefined && value !== null)
            .map(([key]) => `${key} = ?`);

        const userValues = Object.entries(updateFields)
            .filter(([_, value]) => value !== undefined && value !== null)
            .map(([_, value]) => value);

        if (setValues.length === 0) {
            return next(createError(400, "Nenhum campo válido fornecido para atualização."));
        }

        userValues.push(id);

        const updateQuery = `
            UPDATE users SET 
            ${setValues.join(", ")}
            WHERE id = ?
        `;

        db.query(updateQuery, userValues, (err: QueryError | null, result: any) => {
            if (err) {
                console.error("Erro ao atualizar usuário:", err.message);
                return next(createError(500, "Erro ao atualizar usuário"));
            }

            if (result.affectedRows === 0) {
                return next(createError(404, "Usuário não encontrado"));
            }

            console.log("Usuário atualizado com sucesso:", id);
            res.status(200).json({ message: "Usuário atualizado com sucesso", userId: id });
        });
    });
});


//editar permissoes do usuario (usando checkAuth e checkRole)
router.put("/usuario/role/:id", checkAuth, checkRole(["admin", "events_owner"]), async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const { id } = req.params;
    const { role } = req.body;
    const requesterRole = (req as any).user.role;
    const requesterId = (req as any).user.id;

    const allowedNewRoles = ["admin", "events_owner", "user"];
    const roleHierarchy: { [key: string]: number } = {
        "admin": 3,
        "events_owner": 2,
        "user": 1
    };

    // 1. Verificar se o novo role é permitido
    if (!allowedNewRoles.includes(role)) {
        return next(createError(400, "cargo inválido. Apenas 'admin', 'events_owner' e 'user' são permitidos."));
    }

    // 2. Impedir user e events_owner de alterar cargos
    if (requesterRole === "user" || requesterRole === "events_owner") {
        return next(createError(403, "Você não tem permissão para alterar cargos."));
    }

    // 3. Buscar o cargo atual do usuário alvo
    db.query("SELECT role FROM users WHERE id = ?", [id], (err: QueryError | null, result: any) => {
        if (err) return next(createError(500, "Erro ao consultar usuário"));
        if (result.length === 0) return next(createError(404, "Usuário não encontrado"));

        const targetRole = result[0].role;


        // 5. Atualiza o cargo
        const updateQuery = `
            UPDATE users SET 
            role = ?, 
            updated_by = ?
            WHERE id = ?
        `;

        db.query(updateQuery, [role, requesterId, id], (err: QueryError | null, result: any) => {
            if (err) return next(createError(500, "Erro ao atualizar role do usuário"));
            if (result.affectedRows === 0) return next(createError(404, "Usuário não encontrado"));

            console.log(`Role do usuário ${id} atualizado para '${role}' por ${requesterRole} (${requesterId})`);
            res.status(200).json({ message: "Role do usuário atualizado com sucesso", userId: id });
        });
    });
});

//apagar conta
router.delete("/apagarusuario/:id", checkAuth, checkRole(["admin", "events_owner", "user"]), async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const { id } = req.params;
    const requesterRole = (req as any).user.role;
    const requesterId = (req as any).user.id;

    const roleHierarchy: { [key: string]: number } = {
        "admin": 3,
        "events_owner": 2,
        "user": 1
    };

    // Busca o role do usuário que será deletado
    db.query("SELECT role FROM users WHERE id = ?", [id], (err: QueryError | null, result: any[]) => {
        if (err) return next(createError(500, "Erro ao buscar usuário"));
        if (result.length === 0) return next(createError(404, "Usuário não encontrado"));

        const targetRole = result[0].role;

        // Verificações de permissão
        if (requesterRole === "user" && requesterId != id) {
            return next(createError(403, "Você só pode deletar a própria conta."));
        }

        if (requesterRole === "events_owner" && requesterId != id) {
            return next(createError(403, "Você só pode deletar a própria conta."));
        }

        // Admin pode deletar qualquer um
        // Executar a exclusão
        db.query("DELETE FROM users WHERE id = ?", [id], (err: QueryError | null, result: any) => {
            if (err) return next(createError(500, "Erro ao deletar usuário"));

            if (result.affectedRows === 0) {
                return next(createError(404, "Usuário não encontrado ou já deletado"));
            }

            console.log(`Usuário com ID ${id} deletado por ${requesterRole} (${requesterId})`);
            res.status(200).json({ message: "Usuário deletado com sucesso", userId: id });
        });
    });
});



//login melhorado com protecao de força bruta
const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutos
    // windowMs: 1 * 60 * 1000, // 1 minuto para testes interno

    max: 5, // Máximo de 5 tentativas
    standardHeaders: true, // Envia RateLimit-* headers
    legacyHeaders: false, // Desativa X-RateLimit-* headers antigos
    handler: (req, res, next, options) => {
        return res.status(options.statusCode).json({
            status: options.statusCode,
            error: "Too Many Requests",
            message: "Muitas tentativas de login. Tente novamente em 15 minutos."
        });
    }
});

router.post("/login", loginLimiter, async (req: Request, res: Response, next: NextFunction) => {
    const { email, password } = req.body;

    try {
        // Verifica se o email e senha foram fornecidos
        if (!email || !password) {
            return next(createError(400, "Email e senha são obrigatórios"));
        }

        // Valida o formato do email
        if (!validator.isEmail(email)) {
            return next(createError(400, "Email inválido"));
        }

        // Consulta ao banco de dados para verificar o usuário
        const query = "SELECT * FROM users WHERE email = ?";
        const [results]: any[] = await db.promise().query(query, [email]);

        if (results.length === 0) {
            return next(createError(401, "Verifique seus dados"));
        }

        const user = results[0];

        // Verificação da senha
        if (!user.password) {
            return next(createError(401, "Senha não encontrada"));
        }

        const match = await bcrypt.compare(password, user.password);
        if (!match) {
            return next(createError(401, "Senha incorreta"));
        }

        // Criação do token JWT
        const token = jwt.sign(
            {
                id: user.id,
                name: user.first_name,
                role: user.role
            },
            JWT_SECRET,
            { expiresIn: "1d" }
        );

        // Configuração da sessão
        (req.session as any).userId = user.id;
        (req.session as any).userName = user.first_name;

        // Configuração do cookie
        res.cookie("token", token, {
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            sameSite: 'strict',
            maxAge: 24 * 60 * 60 * 1000 // 1 dia
        });

        // Resposta com sucesso
        res.json({
            message: "Login realizado com sucesso",
            token,
            user: {
                id: user.id,
                name: user.first_name,
                role: user.role
            }
        });
    } catch (error: any) {
        // Caso o erro seja gerado pelo createError, passa para o next
        if (error.status) {
            return next(error);
        }

        // Caso seja um erro inesperado, retorna erro genérico 500
        console.error(error); 
        return next(createError(500, "Erro interno ao fazer login"));
    }
});


// Login sem verificaco de força bruta
// router.post("/login", async (req: Request, res: Response, next: NextFunction) => {
//     const { email, password } = req.body;

//     try {
//         // Verifica se o email e senha foram fornecidos
//         if (!email || !password) {
//             return next(createError(400, "Email e senha são obrigatórios"));
//         }

//         // Consulta ao banco de dados para verificar o usuário
//         const query = "SELECT * FROM users WHERE email = ?";
//         const [results]: any[] = await db.promise().query(query, [email]);

//         if (results.length === 0) {
//             return next(createError(401, "Verifique seus dados"));
//         }

//         const user = results[0];

//         // Verificação da senha
//         const match = await bcrypt.compare(password, user.password);
//         if (!match) {
//             return next(createError(401, "Senha incorreta"));
//         }

//         // Criação do token JWT
//         const token = jwt.sign(
//             {
//                 id: user.id,
//                 name: user.first_name,
//                 role: user.role
//             },
//             JWT_SECRET,  // Utilizando a variável do .env
//             { expiresIn: "1d" }
//         );

//         // Configuração da sessão
//         (req.session as any).userId = user.id;
//         (req.session as any).userName = user.first_name;

//         // Configuração do cookie
//         res.cookie("token", token, {
//             httpOnly: true,
//             secure: process.env.NODE_ENV === "production",
//             maxAge: 24 * 60 * 60 * 1000 // 1 dia
//         });

//         // Resposta com sucesso
//         res.json({
//             message: "Login realizado com sucesso",
//             token,
//             user: {
//                 id: user.id,
//                 name: user.first_name,
//                 role: user.role
//             }
//         });
//     } catch (error: any) {
//         // Caso o erro seja gerado pelo createError, passa para o next
//         if (error.status) {
//             return next(error);
//         }

//         // Caso seja um erro inesperado, retorna erro genérico 500
//         console.error(error); // Log do erro para depuração
//         return next(createError(500, "Erro interno ao fazer login"));
//     }
// });


// Logout
router.get("/logout", (req: Request, res: Response) => {
    req.session.destroy((err) => {
        if (err) return res.status(500).json({ error: "Erro ao fazer logout" });
        res.clearCookie("token");
        res.json({ message: "Logout realizado com sucesso" });
    });
});

// Buscar todos os eventos retorna tudo sem filtro
// router.get("/eventos", (req: Request, res: Response) => {
//     db.query("SELECT * FROM events", (err: QueryError | null, rows: any[]) => {
//         if (err) return res.status(500).json({ error: "Erro ao buscar eventos" });

//         const total = rows.length;
//         res.json({ events: rows, total });
//     });
// });

//api de busca
router.get("/search", (req: Request, res: Response, next: NextFunction) => {
    const term = (req.query.term as string) || "";
    const tags = (req.query.tags as string) || "";
    const date = (req.query.date as string) || "";

    const filters: string[] = [];
    const values: any[] = [];

    // Filtro por termo (título ou descrição)
    if (term) {
        filters.push("(e.title LIKE ? OR e.description LIKE ?)");
        values.push(`%${term}%`, `%${term}%`);
    }

    // Filtro por tags
    if (tags) {
        const tagList = tags.split(",").map(tag => tag.trim());
        const tagPlaceholders = tagList.map(() => "?").join(",");
        filters.push(`t.name IN (${tagPlaceholders})`);
        values.push(...tagList);
    }

    // Filtro por data
    if (date) {
        filters.push("DATE(e.eventstart_datetime) = ?");
        values.push(date);
    }

    // Base query
    const query = `
        SELECT DISTINCT 
            e.id, 
            e.title, 
            e.description,
            e.highlight_image, 
            e.eventstart_datetime, 
            e.eventend_datetime, 
            e.opening_datetime, 
            e.closing_datetime, 
            e.location_name, 
            e.address, 
            e.address_number, 
            e.address_neighborhood, 
            e.city, 
            e.state, 
            e.country
        FROM events e
        LEFT JOIN events_tags et ON e.id = et.event_id
        LEFT JOIN tags t ON et.tag_id = t.id
        WHERE e.status = 'publicado'
        AND e.visibility = 'publico'
        ${filters.length ? "AND " + filters.join(" AND ") : ""}
        ORDER BY e.eventstart_datetime ASC
    `;

    db.query(query, values, (err: QueryError | null, rows: any[]) => {
        if (err) {
            console.error("Erro ao buscar eventos:", err.message);
            return next(createError(500, "Erro ao buscar eventos"));
        }

        if (rows.length === 0) {
            return next(createError(404, "Nenhum evento encontrado"));
        }

        const formatDate = (dateInput: any) => {
            const date = new Date(dateInput);
            if (isNaN(date.getTime())) return "Data inválida";
            const day = String(date.getDate()).padStart(2, "0");
            const month = String(date.getMonth() + 1).padStart(2, "0");
            const year = date.getFullYear();
            return `${day}/${month}/${year}`;
        };

        const formattedEvents = rows.map((event: any) => ({
            id: event.id,
            title: event.title,
            description: event.description,
            highlight_image: event.highlight_image,
            start_date: formatDate(event.eventstart_datetime),
            end_date: formatDate(event.eventend_datetime),
            opening_datetime: formatDate(event.opening_datetime),
            closing_datetime: formatDate(event.closing_datetime),
            location: {
                name: event.location_name,
                address: {
                    street: event.address,
                    number: event.address_number,
                    neighborhood: event.address_neighborhood,
                    city: event.city,
                    state: event.state,
                    country: event.country
                }
            }
        }));

        res.json({ events: formattedEvents, total: formattedEvents.length });
    });
});




//api de todos os eventos so retorna essencial
router.get("/eventos", (req: Request, res: Response) => {
    // Query otimizada, selecionando apenas os campos necessários, incluindo os campos datetime
    const query = `
        SELECT 
            id, 
            title, 
            highlight_image, 
            eventstart_datetime, 
            eventend_datetime, 
            opening_datetime, 
            closing_datetime, 
            location_name, 
            address, 
            address_number, 
            address_neighborhood, 
            city, 
            state, 
            country
        FROM events
        WHERE status = 'publicado' AND visibility = 'publico'
    `;
    
    db.query(query, (err: QueryError | null, rows: any[]) => {
        if (err) return res.status(500).json({ error: "Erro ao buscar eventos" });

        if (rows.length === 0) {
            return res.status(404).json({ error: "Nenhum evento encontrado" });
        }

        // Formatando as datas dos eventos retornados
        const formattedEvents = rows.map((event) => ({
            id: event.id,
            title: event.title,
            highlight_image: event.highlight_image,
            start_date: formatDate(event.eventstart_datetime),
            end_date: formatDate(event.eventend_datetime),
            opening_datetime: formatDate(event.opening_datetime),
            closing_datetime: formatDate(event.closing_datetime),
            location: {
                name: event.location_name,
                address: {
                    street: event.address,
                    number: event.address_number,
                    neighborhood: event.address_neighborhood,
                    city: event.city,
                    state: event.state,
                    country: event.country
                }
            }
        }));

        const total = formattedEvents.length;
        res.json({ events: formattedEvents, total });
    });
});

//retorno eventos futuros
router.get("/eventos/futuros", (req: Request, res: Response, next: NextFunction) => {
    const query = `
        SELECT 
            id, 
            title, 
            highlight_image, 
            eventstart_datetime, 
            eventend_datetime, 
            opening_datetime, 
            closing_datetime, 
            location_name, 
            address, 
            address_number, 
            address_neighborhood, 
            city, 
            state, 
            country
        FROM events
        WHERE status = 'publicado' 
            AND visibility = 'publico'
            AND eventstart_datetime > NOW()
    `;
    
    db.query(query, (err: QueryError | null, rows: any[]) => {
        if (err) return next(createError(500, "Erro ao buscar eventos futuros"));

        if (rows.length === 0) {
            return next(createError(404, "Nenhum evento futuro encontrado"));
        }

        // Formatando as datas dos eventos retornados
        const formattedEvents = rows.map((event) => ({
            id: event.id,
            title: event.title,
            highlight_image: event.highlight_image,
            start_date: formatDate(event.eventstart_datetime),
            end_date: formatDate(event.eventend_datetime),
            opening_datetime: formatDate(event.opening_datetime),
            closing_datetime: formatDate(event.closing_datetime),
            location: {
                name: event.location_name,
                address: {
                    street: event.address,
                    number: event.address_number,
                    neighborhood: event.address_neighborhood,
                    city: event.city,
                    state: event.state,
                    country: event.country
                }
            }
        }));

        const total = formattedEvents.length;
        res.json({ events: formattedEvents, total });
    });
});

router.get("/eventos/passados", (req: Request, res: Response, next: NextFunction) => {
    const query = `
        SELECT 
            id, 
            title, 
            highlight_image, 
            eventstart_datetime, 
            eventend_datetime, 
            opening_datetime, 
            closing_datetime, 
            location_name, 
            address, 
            address_number, 
            address_neighborhood, 
            city, 
            state, 
            country
        FROM events
        WHERE status = 'publicado' 
            AND visibility = 'publico'
            AND eventend_datetime < NOW()
    `;
    
    db.query(query, (err: QueryError | null, rows: any[]) => {
        if (err) return next(createError(500, "Erro ao buscar eventos passados"));

        if (rows.length === 0) {
            return next(createError(404, "Nenhum evento passado encontrado"));
        }

        // Formatando as datas dos eventos retornados
        const formattedEvents = rows.map((event) => ({
            id: event.id,
            title: event.title,
            highlight_image: event.highlight_image,
            start_date: formatDate(event.eventstart_datetime),
            end_date: formatDate(event.eventend_datetime),
            opening_datetime: formatDate(event.opening_datetime),
            closing_datetime: formatDate(event.closing_datetime),
            location: {
                name: event.location_name,
                address: {
                    street: event.address,
                    number: event.address_number,
                    neighborhood: event.address_neighborhood,
                    city: event.city,
                    state: event.state,
                    country: event.country
                }
            }
        }));

        const total = formattedEvents.length;
        res.json({ events: formattedEvents, total });
    });
});

//retornar todos os dados de um evento
router.get("/evento/:id", (req: Request, res: Response, next: Function) => {
    const { id } = req.params; // Pega o ID do evento pela URL

    // Query para pegar os dados do evento específico
    db.query(`
        SELECT 
            id, 
            title, 
            eventstart_datetime, 
            eventend_datetime, 
            opening_datetime, 
            closing_datetime, 
            highlight_image, 
            location_name, 
            address, 
            address_number, 
            address_neighborhood, 
            city, 
            state, 
            country
        FROM events
        WHERE id = ?`, 
        [id], 
        (err: QueryError | null, rows: any[]) => {
            if (err) return next(createError(500, "Erro interno ao buscar evento"));

            // Se o evento não for encontrado
            if (rows.length === 0) {
                return next(createError(404, "Evento não encontrado"));
            }

            const event = rows[0];

            // Formatando os dados do evento com as datas e endereço detalhado
            const formattedEvent = {
                id: event.id,
                title: event.title,
                start_date: formatDate(event.eventstart_datetime),
                end_date: formatDate(event.eventend_datetime),
                opening_datetime: formatDate(event.opening_datetime),
                closing_datetime: formatDate(event.closing_datetime),
                highlight_image: event.highlight_image,
                location: {
                    name: event.location_name,
                    address: {
                        street: event.address,
                        number: event.address_number,
                        neighborhood: event.address_neighborhood,
                        city: event.city,
                        state: event.state,
                        country: event.country
                    }
                }
            };

            // Retornar o evento formatado
            res.json({ event: formattedEvent });
        });
});


//novo evento
router.post(
    "/novoevento",
    checkAuth,
    checkRole(["admin", "events_owner"]),
    async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      const {
        title,
        description,
        highlight_image,
        eventstart_datetime,
        eventend_datetime,
        opening_datetime,
        closing_datetime,
        location_name,
        address,
        address_number,
        address_neighborhood,
        city,
        state,
        country,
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
        variations,
        tags,
        maximum_capacity // <- novo campo
      } = req.body;
  
      console.log("Dados recebidos:", req.body);
  
      if (!title || !eventstart_datetime || !eventend_datetime || !variations || variations.length === 0) {
        return next(createError(400, "Preencha os campos obrigatórios: título, datas e ao menos uma variacao do evento."));
      }
  
      const userId = (req as any).user.id;
  
      const eventQuery = `
        INSERT INTO events (
          title, description, highlight_image,
          eventstart_datetime, eventend_datetime, 
          opening_datetime, closing_datetime,
          location_name,
          address, address_number, address_neighborhood,
          city, state, country,
          organizer_name, organizer_site, organizer_phone,
          general_info, official_photos, rules,
          general_notice, important_notice,
          hide_price, status, visibility,
          sponsors, ads, results,
          maximum_capacity,
          owner_event, updated_by,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())
      `;
  
      const eventValues = [
        title,
        description || "",
        highlight_image || null,
        eventstart_datetime,
        eventend_datetime,
        opening_datetime || null,
        closing_datetime || null,
        location_name || "",
        address || "",
        address_number || "",
        address_neighborhood || "",
        city || "",
        state || "",
        country || "",
        organizer_name || "",
        organizer_site || "",
        organizer_phone || "",
        general_info || "",
        JSON.stringify(official_photos || []),
        rules || "",
        general_notice || "",
        important_notice || "",
        hide_price ? 1 : 0,
        status || "rascunho",
        visibility || "publico",
        JSON.stringify(sponsors || []),
        JSON.stringify(ads || {}),
        JSON.stringify(results || {}),
        maximum_capacity || null, // <- novo valor
        userId,
        userId
      ];
  
      try {
        db.query(eventQuery, eventValues, (err: QueryError | null, result: any) => {
          if (err) {
            console.error("Erro ao inserir evento:", err.message);
            return next(createError(500, "Erro ao inserir evento: " + err.message));
          }
  
          const eventId = result.insertId;
          console.log("Evento inserido com ID:", eventId);
  
          // Inserção de variações
          if (variations.length > 0) {
            variations.forEach((variation: any, index: number) => {
              const { title, price, route_description, official_photo, tickets_available } = variation;
              const modQuery = `
                INSERT INTO variations (event_id, title, price, route_description, official_photo, tickets_available)
                VALUES (?, ?, ?, ?, ?, ?)
              `;
              const modValues = [
                eventId,
                title,
                price,
                route_description || "",
                official_photo || "",
                tickets_available || null
              ];
  
              db.query(modQuery, modValues, (err) => {
                if (err) {
                  console.error(`Variação ${index + 1} (${title}) falhou:`, err.message);
                } else {
                  console.log(`Variação ${index + 1} inserida: ${title}`);
                }
              });
            });
          }
  
          // Inserção de tags
          if (tags && tags.length > 0) {
            tags.forEach((tag: string) => {
              db.query(`INSERT IGNORE INTO tags (name) VALUES (?)`, [tag], (err, tagResult: any) => {
                if (err) {
                  console.error(`Erro ao criar tag "${tag}":`, err.message);
                } else {
                  const tagId = tagResult.insertId;
                  if (tagId) {
                    db.query(`INSERT INTO events_tags (event_id, tag_id) VALUES (?, ?)`, [eventId, tagId]);
                  } else {
                    db.query(`SELECT id FROM tags WHERE name = ?`, [tag], (err, rows: any[]) => {
                      if (!err && rows.length > 0) {
                        const existingTagId = rows[0].id;
                        db.query(`INSERT INTO events_tags (event_id, tag_id) VALUES (?, ?)`, [eventId, existingTagId]);
                      }
                    });
                  }
                }
              });
            });
          }
  
          res.status(201).json({ message: "Evento cadastrado com sucesso", eventId, userId });
        });
  
      } catch (error: any) {
        console.error("Erro inesperado:", error.message);
        return next(createError(500, "Erro inesperado ao cadastrar evento"));
      }
    }
  );
  




//editar evento
// Editar evento
router.put("/evento/:id", checkAuth, checkRole(["admin", "events_owner"]), async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const { id } = req.params;
    const requester = (req as any).user;
    const requesterRole = requester.role;
    const requesterId = requester.id;
  
    const roleHierarchy: { [key: string]: number } = {
      "admin": 2,
      "events_owner": 1,
      "user": 0
    };
  
    if (roleHierarchy[requesterRole] < 1) {
      return next(createError(403, "Você não tem permissão para editar eventos."));
    }
  
    if (requesterRole === "events_owner") {
      try {
        const ownerId = await getEventOwnerId(id);
        if (ownerId != requesterId) {
          return next(createError(403, "Você só pode editar seus próprios eventos."));
        }
      } catch (err) {
        return next(createError(500, "Erro ao verificar o proprietário do evento."));
      }
    }
  
    editEvent();
  
    async function getEventOwnerId(eventId: string): Promise<string> {
      return new Promise((resolve, reject) => {
        db.query("SELECT owner_event FROM events WHERE id = ?", [eventId], (err, results: any[]) => {
          if (err) return reject(err);
          if (results.length === 0) return reject(new Error("Evento não encontrado"));
          resolve(results[0].owner_event);
        });
      });
    }
  
    function editEvent() {
      const convertToDatabaseFormat = (date: string): string => {
        const dateObj = new Date(date);
        if (isNaN(dateObj.getTime())) throw new Error("Data inválida");
        return dateObj.toISOString().slice(0, 19).replace('T', ' ');
      };
  
      const {
        title, description, highlight_image,
        eventstart_datetime, eventend_datetime,
        opening_datetime, closing_datetime,
        location_name, address, address_number, address_neighborhood,
        city, state, country,
        organizer_name, organizer_site, organizer_phone,
        general_info, official_photos, rules,
        general_notice, important_notice,
        hide_price, status, visibility,
        sponsors, ads, results,
        maximum_capacity // <- campo novo
      } = req.body;
  
      const restrictedFields = ["owner_event", "create_at", "update_at"];
      const updateFields: any = {
        title, description, highlight_image,
        eventstart_datetime: eventstart_datetime ? convertToDatabaseFormat(eventstart_datetime) : undefined,
        eventend_datetime: eventend_datetime ? convertToDatabaseFormat(eventend_datetime) : undefined,
        opening_datetime: opening_datetime ? convertToDatabaseFormat(opening_datetime) : undefined,
        closing_datetime: closing_datetime ? convertToDatabaseFormat(closing_datetime) : undefined,
        location_name, address, address_number, address_neighborhood,
        city, state, country,
        organizer_name, organizer_site, organizer_phone,
        general_info, official_photos: JSON.stringify(official_photos || []),
        rules, general_notice, important_notice,
        hide_price: hide_price ? 1 : 0,
        status, visibility,
        sponsors: JSON.stringify(sponsors || []),
        ads: JSON.stringify(ads || {}),
        results: JSON.stringify(results || {}),
        maximum_capacity: maximum_capacity || null, // <- novo campo aqui
        updated_by: requesterId
      };
  
      for (const key of restrictedFields) delete updateFields[key];
  
      const validFields = Object.entries(updateFields).filter(([_, value]) => value !== undefined && value !== null);
      if (validFields.length === 0) {
        return next(createError(400, "Nenhum campo válido fornecido para atualização."));
      }
  
      const setValues = validFields.map(([key]) => `${key} = ?`);
      const eventValues = validFields.map(([_, value]) => value);
      eventValues.push(id);
  
      const updateQuery = `
        UPDATE events SET 
        ${setValues.join(", ")}
        WHERE id = ?
      `;
  
      db.query(updateQuery, eventValues, (err, result: any) => {
        if (err) {
          console.error("Erro ao atualizar evento:", err?.message || err);
          return next(createError(500, "Erro ao atualizar evento"));
        }
  
        if (result.affectedRows === 0) {
          return next(createError(404, "Evento não encontrado"));
        }
  
        console.log("Evento atualizado com ID:", id);
        res.status(200).json({ message: "Evento atualizado com sucesso", eventId: id, userId: requesterId });
      });
    }
  });

  
// Editar variações do evento
router.put("/evento/:id/variations", checkAuth, checkRole(["admin", "events_owner"]), async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const { id } = req.params;  // id do evento
    const requester = (req as any).user;
    const requesterRole = requester.role;
    const requesterId = requester.id;
  
    const roleHierarchy: { [key: string]: number } = {
      "admin": 2,
      "events_owner": 1,
      "user": 0
    };
  
    if (roleHierarchy[requesterRole] < 1) {
      return next(createError(403, "Você não tem permissão para editar variações de eventos."));
    }
  
    if (requesterRole === "events_owner") {
      try {
        const ownerId = await getEventOwnerId(id);
        if (ownerId !== requesterId) {
          return next(createError(403, "Você só pode editar as variações de seus próprios eventos."));
        }
      } catch (err) {
        return next(createError(500, "Erro ao verificar o proprietário do evento."));
      }
    }
  
    // Função para editar variações
    editEventVariations();
  
    async function getEventOwnerId(eventId: string): Promise<string> {
      return new Promise((resolve, reject) => {
        db.query("SELECT owner_event FROM events WHERE id = ?", [eventId], (err, results: any[]) => {
          if (err) return reject(err);
          if (results.length === 0) return reject(new Error("Evento não encontrado"));
          resolve(results[0].owner_event);
        });
      });
    }
  
    // Função de atualização de variações
    async function editEventVariations() {
      const { variations } = req.body;  // Variáveis de variação enviadas no corpo da requisição
  
      if (!variations || variations.length === 0) {
        return next(createError(400, "Nenhuma variação fornecida para atualização."));
      }
  
      const updatePromises = variations.map((variation: any) => {
        const { id: variationId, title, price, route_description, official_photo, tickets_available } = variation;
  
        if (!variationId) {
          return next(createError(400, "O ID da variação é necessário."));
        }
  
        // Verifica se a variação existe no banco de dados
        return new Promise((resolve, reject) => {
          const variationQuery = 'SELECT id FROM variations WHERE id = ? AND event_id = ?';
          db.query(variationQuery, [variationId, id], (err, results: any[]) => {
            if (err) return reject(err);
            if (results.length === 0) {
              return reject(createError(404, `Variação com ID ${variationId} não encontrada para o evento.`));
            }
  
            // Se a variação existir, realiza a atualização
            const updateVariationQuery = `
              UPDATE variations
              SET 
                title = ?, 
                price = ?, 
                route_description = ?, 
                official_photo = ?, 
                tickets_available = ?,
                updated_at = CURRENT_TIMESTAMP,  -- Atualiza a data de modificação
                updated_by = ?                  -- Atualiza o ID do usuário que fez a alteração
              WHERE id = ? AND event_id = ?
            `;
            const values = [
              title,
              price,
              route_description || "",
              official_photo || "",
              tickets_available || null,
              requesterId,   // ID do usuário que está fazendo a alteração
              variationId,
              id
            ];
  
            db.query(updateVariationQuery, values, (err, result: any) => {
              if (err) return reject(err);
              if (result.affectedRows === 0) {
                return reject(createError(404, "Variação não encontrada ou não foi modificada"));
              }
              resolve(result);
            });
          });
        });
      });
  
      try {
        await Promise.all(updatePromises);  // Espera todas as atualizações serem feitas
        res.status(200).json({ message: "Variações atualizadas com sucesso!" });
      } catch (err) {
        next(err);
      }
    }
});

  
  
  
// Editar tags do evento
router.put("/evento/:id/tags", checkAuth, checkRole(["admin", "events_owner"]), async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const { id } = req.params;  // id do evento
    const requester = (req as any).user;
    const requesterRole = requester.role;
    const requesterId = requester.id;
  
    const roleHierarchy: { [key: string]: number } = {
      "admin": 2,
      "events_owner": 1,
      "user": 0
    };
  
    if (roleHierarchy[requesterRole] < 1) {
      return next(createError(403, "Você não tem permissão para editar tags de eventos."));
    }
  
    if (requesterRole === "events_owner") {
      try {
        const ownerId = await getEventOwnerId(id);
        if (ownerId !== requesterId) {
          return next(createError(403, "Você só pode editar as tags de seus próprios eventos."));
        }
      } catch (err) {
        return next(createError(500, "Erro ao verificar o proprietário do evento."));
      }
    }
  
    // Função para editar tags
    editEventTags();
  
    async function getEventOwnerId(eventId: string): Promise<string> {
      return new Promise((resolve, reject) => {
        db.query("SELECT owner_event FROM events WHERE id = ?", [eventId], (err, results: any[]) => {
          if (err) return reject(err);
          if (results.length === 0) return reject(new Error("Evento não encontrado"));
          resolve(results[0].owner_event);
        });
      });
    }
  
    // Função para editar as tags
    async function editEventTags() {
      const { tags } = req.body;  // Tags enviadas no corpo da requisição
  
      if (!tags || tags.length === 0) {
        return next(createError(400, "Nenhuma tag fornecida para atualização."));
      }
  
      const updatePromises = tags.map((tag: any) => {
        const { tagId, newName } = tag;
  
        if (!tagId || !newName) {
          return next(createError(400, "O ID e o novo nome da tag são necessários."));
        }
  
        // Verifica se a tag existe
        return new Promise((resolve, reject) => {
          const tagQuery = 'SELECT id FROM tags WHERE id = ?';
          db.query(tagQuery, [tagId], (err, results: any[]) => {
            if (err) return reject(err);
            if (results.length === 0) {
              return reject(createError(404, `Tag com ID ${tagId} não encontrada.`));
            }
  
            // Se a tag existir, realiza a atualização
            const updateTagQuery = `
              UPDATE tags
              SET 
                name = ?, 
                updated_at = CURRENT_TIMESTAMP,  -- Atualiza a data de modificação
                updated_by = ?                   -- Atualiza o ID do usuário que fez a alteração
              WHERE id = ?
            `;
            db.query(updateTagQuery, [newName, requesterId, tagId], (err, result: any) => {
              if (err) return reject(err);
              if (result.affectedRows === 0) {
                return reject(createError(404, "Tag não encontrada ou não foi modificada"));
              }
              resolve(result);
            });
          });
        });
      });
  
      try {
        await Promise.all(updatePromises);  // Espera todas as atualizações serem feitas
        res.status(200).json({ message: "Tags atualizadas com sucesso!" });
      } catch (err) {
        next(err);
      }
    }
});

  





//deletar evento
router.delete("/delevento/:id", checkAuth, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const eventId = req.params.id;
    const requester = (req as any).user;
    const requesterRole = requester.role;
    const requesterId = requester.id;

    if (!eventId || isNaN(Number(eventId))) {
        return next(createError(400, "ID do evento inválido."));
    }

    const roleHierarchy: { [key: string]: number } = {
        "admin": 2,
        "events_owner": 1,
        "user": 0
    };

    if (roleHierarchy[requesterRole] < 1) {
        return next(createError(403, "Você não tem permissão para deletar eventos."));
    }

    try {
        const ownerId = await new Promise<string | null>((resolve, reject) => {
            db.query("SELECT owner_event FROM events WHERE id = ?", [eventId], (err, results: any[]) => {
                if (err) return reject(err);
                if (results.length === 0) return resolve(null);
                resolve(results[0].owner_event);
            });
        });

        if (!ownerId) {
            return next(createError(404, "Evento não encontrado."));
        }

        if (requesterRole === "events_owner" && ownerId !== requesterId) {
            return next(createError(403, "Você só pode deletar eventos que você criou."));
        }

        // Deletar relacionamentos com tags
        await new Promise<void>((resolve, reject) => {
            db.query("DELETE FROM events_tags WHERE event_id = ?", [eventId], (err) => {
                if (err) return reject(err);
                resolve();
            });
        });

        // Deletar variações
        await new Promise<void>((resolve, reject) => {
            db.query("DELETE FROM variations WHERE event_id = ?", [eventId], (err) => {
                if (err) return reject(err);
                resolve();
            });
        });

        // Deletar evento principal
        await new Promise<void>((resolve, reject) => {
            db.query("DELETE FROM events WHERE id = ?", [eventId], (err) => {
                if (err) return reject(err);
                resolve();
            });
        });

        // Limpar tags órfãs
        await new Promise<void>((resolve, reject) => {
            db.query(`
                DELETE FROM tags
                WHERE id NOT IN (SELECT DISTINCT tag_id FROM events_tags)
            `, (err) => {
                if (err) return reject(err);
                resolve();
            });
        });

        res.status(200).json({
            message: "Evento e dados relacionados deletados com sucesso.",
            eventId,
            deletedBy: requesterId
        });

    } catch (error: any) {
        console.error("Erro ao deletar evento:", error.message);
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


export default router;
