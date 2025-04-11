import express, { Request, Response, NextFunction } from "express";
import createError from 'http-errors';
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import db from "../database/db";
import { QueryError } from "mysql2";
import dotenv from 'dotenv';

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

router.put("/usuario/:id", checkAuth, checkRole(["master", "admin", "donoevento", "user"]), async (req: Request, res: Response, next: NextFunction): Promise<void> => {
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
            return next(createError(403, "Usuário comum só pode editar a própria conta."));
        }

        if (userId != id && requesterRole === "donoevento") {
            return next(createError(403, "Donoevento só pode editar a própria conta."));
        }

        if (requesterRole === "admin" && ["admin", "master"].includes(targetRole)) {
            return next(createError(403, "Admin não pode editar outro admin ou master."));
        }

        // Master pode tudo – sem bloqueio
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


router.put("/usuario/role/:id", async (req: Request, res: Response, next: NextFunction): Promise<void> => {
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
        return next(createError(401, "Voce precisa estar logado"));
    }

    let decoded: any;
    try {
        decoded = jwt.verify(token, JWT_SECRET);
    } catch (err) {
        return next(createError(403, "Voce precisa estar logado"));
    }

    // 🔐 2. Verificar se o role do usuário autenticado permite editar o role do outro usuário
    const allowedRoles = ["master", "admin", "donoevento"];

    const roleHierarchy: { [key: string]: number } = {
        "master": 3,
        "admin": 2,
        "donoevento": 1
    };

    // Validar se o role do usuário autenticado está no sistema
    if (!roleHierarchy[decoded.role]) {
        return next(createError(403, "Permissão insuficiente para editar role."));
    }

    const { id } = req.params;  // ID do usuário a ter o `role` alterado
    const { role } = req.body;  // Novo role

    // Validar se o novo `role` é permitido
    const allowedNewRoles = ["admin", "donoevento"];
    if (!allowedNewRoles.includes(role)) {
        return next(createError(400, "Role inválido. Somente 'admin' e 'donoevento' são permitidos."));
    }

    // Verificar se o usuário autenticado tem permissão para editar o usuário
    // O usuário pode editar somente se o role do usuário a ser editado for igual ou inferior ao seu
    const userToEditQuery = `SELECT role FROM users WHERE id = ?`;

    db.query(userToEditQuery, [id], (err: QueryError | null, result: any) => {
        if (err) {
            console.error("❌ Erro ao consultar usuário para editar role:", err?.message || err);
            return next(createError(500, "Erro ao consultar usuário para editar role"));
        }

        if (result.length === 0) {
            return next(createError(404, "Usuário não encontrado"));
        }

        const userToEditRole = result[0].role;

        // Verificar se o usuário autenticado pode editar o role do outro usuário
        if (roleHierarchy[decoded.role] < roleHierarchy[userToEditRole]) {
            return next(createError(403, "Você não tem permissão para editar este usuário."));
        }

        // Atualizar o `role` do usuário
        const updateQuery = `
            UPDATE users SET 
            role = ?, 
            updated_by = ?
            WHERE id = ?
        `;

        try {
            db.query(updateQuery, [role, decoded.id, id], (err: QueryError | null, result: any) => {
                if (err) {
                    console.error("❌ Erro ao atualizar role do usuário:", err?.message || err);
                    return next(createError(500, "Erro ao atualizar role do usuário"));
                }

                // Verifica se o usuário foi encontrado e o role atualizado
                if (result.affectedRows === 0) {
                    return next(createError(404, "Usuário não encontrado"));
                }

                console.log("Role do usuário atualizado com ID:", id);

                res.status(200).json({ message: "Role do usuário atualizado com sucesso", userId: id });
            });

        } catch (error: any) {
            console.error("Erro inesperado:", error.message);
            return next(createError(500, "Erro inesperado ao atualizar role do usuário"));
        }
    });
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
                name: user.first_name,
                role: user.role
            },
            JWT_SECRET,  // Utilizando a variável do .env
            { expiresIn: "1d" }
        );

        // Configuração da sessão
        (req.session as any).userId = user.id;
        (req.session as any).userName = user.first_name;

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
    const q = (req.query.q as string) || "";

    // Caso o parâmetro q não seja fornecido, retornar um erro
    if (!q) {
        return next(createError(400, "Preencha o campo obrigatórios"));
    }

    // Query para buscar eventos pelo título ou pelas tags, usando DISTINCT para evitar duplicação
    const query = `
        SELECT DISTINCT 
            e.id, 
            e.title, 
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
        LEFT JOIN event_tags et ON e.id = et.event_id
        LEFT JOIN tags t ON et.tag_id = t.id
        WHERE (e.title LIKE ? OR t.name LIKE ?)
        AND e.status = 'publicado'
        AND e.visibility = 'publico'
        ORDER BY e.eventstart_datetime ASC
    `;

    // Executar a query
    db.query(query, [`%${q}%`, `%${q}%`], (err: QueryError | null, rows: any[]) => {
        if (err) {
            console.error("Erro ao buscar eventos:", err.message);
            return next(createError(500, "Erro ao buscar eventos"));
        }

        if (rows.length === 0) {
            return next(createError(404, "Nenhum evento encontrado"));
        }

        // Função para formatar datas
        const formatDate = (dateInput: any) => {
            const date = new Date(dateInput);
            if (isNaN(date.getTime())) return "Data inválida";
            const day = String(date.getDate()).padStart(2, "0");
            const month = String(date.getMonth() + 1).padStart(2, "0");
            const year = date.getFullYear();
            return `${day}/${month}/${year}`;
        };

        // Formatando os eventos encontrados
        const formattedEvents = rows.map((event: any) => ({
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
router.post("/novoevento", async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const authHeader = req.headers["authorization"];
    const cookieToken = req.cookies?.token;

    let token: string | undefined;
    if (authHeader && authHeader.startsWith("Bearer ")) {
        token = authHeader.split(" ")[1];
    } else if (cookieToken) {
        token = cookieToken;
    }

    if (!token) {
        return next(createError(401, "Você precisa estar logado"));
    }

    let decoded: any;
    try {
        decoded = jwt.verify(token, JWT_SECRET);
    } catch (err) {
        return next(createError(403, "Você precisa estar logado"));
    }

    if (!["master", "admin", "donoevento"].includes(decoded.role)) {
        return next(createError(403, "Permissão insuficiente para criar eventos."));
    }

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
        tags
    } = req.body;

    console.log("Dados recebidos:", req.body);

    if (!title || !eventstart_datetime || !eventend_datetime || !variations || variations.length === 0) {
        return next(createError(400, "Preencha os campos obrigatórios: título, datas e ao menos uma variacao do evento."));
    }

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
        owner_event, updated_by,
        created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())
`;

const userId = decoded.id;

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
    userId,        // owner_event
    userId         // updated_by
];


    try {
        db.query(eventQuery, eventValues, (err: QueryError | null, result: any) => {
            if (err) {
                console.error("Erro ao inserir evento:", err.message);
                console.error("Query:", eventQuery);
                console.error("Valores:", eventValues);
                return next(createError(500, "Erro ao inserir evento: " + err.message));
            }

            const eventId = result.insertId;
            console.log("Evento inserido com ID:", eventId);

            // Inserir variações (modalidades)
            if (variations.length > 0) {
                variations.forEach((variation: any, index: number) => {
                    const { title, price, route_description, official_photo } = variation;

                    const modQuery = `
                        INSERT INTO variations (event_id, title, price, route_description, official_photo)
                        VALUES (?, ?, ?, ?, ?)
                    `;
                    const modValues = [eventId, title, price, route_description, official_photo];

                    db.query(modQuery, modValues, (err) => {
                        if (err) {
                            console.error(`Variations ${index + 1} (${title}) falhou:`, err.message);
                        } else {
                            console.log(`Variations ${index + 1} inserida: ${title}`);
                        }
                    });
                });
            }

            // Inserir tags
            if (tags && tags.length > 0) {
                tags.forEach((tag: string) => {
                    db.query(`INSERT IGNORE INTO tags (name) VALUES (?)`, [tag], (err, tagResult: any) => {
                        if (err) {
                            console.error(`Erro ao criar tag "${tag}":`, err.message);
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

            res.status(201).json({ message: "Evento cadastrado com sucesso", eventId, userId });
        });

    } catch (error: any) {
        console.error("Erro inesperado:", error.message);
        console.log('Query:', eventQuery);
console.log('Values:', eventValues);

        return next(createError(500, "Erro inesperado ao cadastrar evento"));
    }
});




//editar evento
router.put("/evento/:id", async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const authHeader = req.headers["authorization"];
    const cookieToken = req.cookies?.token;

    let token: string | undefined;

    if (authHeader && authHeader.startsWith("Bearer ")) {
        token = authHeader.split(" ")[1];
    } else if (cookieToken) {
        token = cookieToken;
    }

    if (!token) {
        return next(createError(401, "Você precisa estar logado"));
    }

    let decoded: any;
    try {
        decoded = jwt.verify(token, JWT_SECRET);
    } catch (err) {
        return next(createError(403, "Você precisa estar logado"));
    }

    // Verifica se o usuário tem permissão para editar
    const { id } = req.params;

    // Verifica se o usuário tem o papel correto para editar o evento
    if (!["master", "admin", "donoevento"].includes(decoded.role)) {
        return next(createError(403, "Permissão insuficiente para editar eventos."));
    }

    // Se o usuário for donoevento, verifica se ele é o dono do evento
    if (decoded.role === "donoevento") {
        try {
            const ownerId = await getEventOwnerId(id);
            if (ownerId !== decoded.id) {
                return next(createError(403, "Você não tem permissão para editar este evento."));
            }
            editarEvento();
        } catch (err) {
            return next(createError(500, "Erro ao verificar o proprietário do evento"));
        }
    } else {
        editarEvento();
    }

    async function getEventOwnerId(eventId: string): Promise<string> {
        return new Promise((resolve, reject) => {
            const query = "SELECT owner_event FROM events WHERE id = ?";
            db.query(query, [eventId], (err, results: any[]) => {
                if (err) {
                    return reject(err);
                }
                if (results.length === 0) {
                    return reject(new Error("Evento não encontrado"));
                }
                resolve(results[0].owner_event);
            });
        });
    }

    function editarEvento() {
        // Função para converter a data no formato correto para o MySQL
        const convertToDatabaseFormat = (date: string): string => {
            const dateObj = new Date(date);
            if (isNaN(dateObj.getTime())) {
                throw new Error("Data inválida");
            }
            return dateObj.toISOString().slice(0, 19).replace('T', ' ');
        };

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
            tags
        } = req.body;

        console.log("Dados recebidos:", req.body);

        // Campos proibidos de edição
        const restrictedFields = ["owner_event", "create_at", "update_at"];

        const updateFields: any = {
            title,
            description,
            highlight_image,
            eventstart_datetime: eventstart_datetime ? convertToDatabaseFormat(eventstart_datetime) : undefined,
            eventend_datetime: eventend_datetime ? convertToDatabaseFormat(eventend_datetime) : undefined,
            opening_datetime: opening_datetime ? convertToDatabaseFormat(opening_datetime) : undefined,
            closing_datetime: closing_datetime ? convertToDatabaseFormat(closing_datetime) : undefined,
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
            official_photos: JSON.stringify(official_photos || []),
            rules,
            general_notice,
            important_notice,
            hide_price: hide_price ? 1 : 0,
            status,
            visibility,
            sponsors: JSON.stringify(sponsors || []),
            ads: JSON.stringify(ads || {}),
            results: JSON.stringify(results || {}),
            updated_by: decoded.id, // Atualiza o campo updated_by automaticamente com o ID do usuário
        };

        // Remove campos que não devem ser atualizados diretamente
        for (const key of restrictedFields) {
            delete updateFields[key];
        }

        // Verificar se há pelo menos um campo válido para atualizar
        const validFields = Object.entries(updateFields)
            .filter(([key, value]) => value !== undefined && value !== null);

        if (validFields.length === 0) {
            return next(createError(400, "Nenhum campo válido fornecido para atualização."));
        }

        // Formar query dinâmica para atualização
        const setValues = validFields.map(([key]) => `${key} = ?`);
        
        const eventValues = validFields.map(([key, value]) => value);
        eventValues.push(id); // Adiciona o ID para a cláusula WHERE

        const updateQuery = `
            UPDATE events SET 
            ${setValues.join(", ")}
            WHERE id = ?
        `;

        try {
            db.query(updateQuery, eventValues, (err, result: any) => {
                if (err) {
                    console.error("Erro ao atualizar evento:", err?.message || err);
                    return next(createError(500, "Erro ao atualizar evento"));
                }

                if (result.affectedRows === 0) {
                    return next(createError(404, "Evento não encontrado"));
                }

                console.log("Evento atualizado com ID:", id);

                // Atualizar Variations
                if (variations && variations.length > 0) {
                    variations.forEach((variation: any, index: number) => {
                        const { title, price, route_description, official_photo } = variations;

                        const modQuery = `
                            INSERT INTO variations (event_id, title, price, route_description, official_photo)
                            VALUES (?, ?, ?, ?, ?)
                            ON DUPLICATE KEY UPDATE title = ?, price = ?, route_description = ?, official_photo = ?
                        `;
                        const modValues = [id, title, price, route_description, official_photo, title, price, route_description, official_photo];

                        db.query(modQuery, modValues, (err) => {
                            if (err) {
                                console.error(`Variations ${index + 1} (${title}) falhou:`, err.message);
                            } else {
                                console.log(`Variations ${index + 1} atualizada: ${title}`);
                            }
                        });
                    });
                }

                // Atualizar tags
                if (tags && tags.length > 0) {
                    tags.forEach((tag: string) => {
                        db.query(`INSERT IGNORE INTO tags (name) VALUES (?)`, [tag], (err, tagResult: any) => {
                            if (err) {
                                console.error(`Erro ao criar tag "${tag}":`, err.message);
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

                res.status(200).json({ message: "Evento e usuário atualizados com sucesso", eventId: id, userId: decoded.id });

            });
        } catch (error: any) {
            console.error("Erro inesperado:", error.message);
            return next(createError(500, "Erro inesperado ao atualizar evento"));
        }
    }
});





//deletar evento
router.delete("/delevento/:id", async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const eventId = req.params.id;

    if (!eventId || isNaN(Number(eventId))) {
        return next(createError(400, "ID do evento inválido."));
    }

    const authHeader = req.headers["authorization"];
    const cookieToken = req.cookies?.token;
    let token: string | undefined;

    if (authHeader && authHeader.startsWith("Bearer ")) {
        token = authHeader.split(" ")[1];
    } else if (cookieToken) {
        token = cookieToken;
    }

    if (!token) {
        return next(createError(401, "Você precisa estar logado"));
    }

    let decoded: any;
    try {
        decoded = jwt.verify(token, JWT_SECRET);
    } catch (err) {
        return next(createError(403, "Você precisa estar logado"));
    }

    if (!["master", "admin", "donoevento"].includes(decoded.role)) {
        return next(createError(403, "Permissão insuficiente para deletar evento."));
    }

    try {
        // 🔍 Verifica se o evento existe e obtém o owner
        const ownerId = await new Promise<string | null>((resolve, reject) => {
            db.query("SELECT owner_event FROM events WHERE id = ?", [eventId], (err, results: any[]) => {
                if (err) return reject(err);
                if (results.length === 0) return resolve(null); // evento não existe
                resolve(results[0].owner_event);
            });
        });
        

        if (!ownerId) {
            return next(createError(404, "Evento não encontrado."));
        }

        if (decoded.role === "donoevento" && ownerId !== decoded.id) {
            return next(createError(403, "Você não tem permissão para deletar este evento."));
        }

        // Apaga os relacionamentos com tags
        await new Promise<void>((resolve, reject) => {
            db.query("DELETE FROM event_tags WHERE event_id = ?", [eventId], (err) => {
                if (err) return reject(err);
                resolve();
            });
        });

        // Apaga Variations
        await new Promise<void>((resolve, reject) => {
            db.query("DELETE FROM variations WHERE event_id = ?", [eventId], (err) => {
                if (err) return reject(err);
                resolve();
            });
        });

        // Apaga o evento principal
        await new Promise<void>((resolve, reject) => {
            db.query("DELETE FROM events WHERE id = ?", [eventId], (err) => {
                if (err) return reject(err);
                resolve();
            });
        });

        // Limpa tags órfãs
        await new Promise<void>((resolve, reject) => {
            db.query(`
                DELETE FROM tags
                WHERE id NOT IN (SELECT DISTINCT tag_id FROM event_tags)
            `, (err) => {
                if (err) return reject(err);
                resolve();
            });
        });

        res.status(200).json({
            message: "Evento e dados relacionados deletados com sucesso.",
            eventId: eventId,
            deletedBy: decoded.id
        });

    } catch (error: any) {
        console.error("❌ Erro ao deletar evento:", error.message);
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
