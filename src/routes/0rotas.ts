import express, { Request, Response, NextFunction } from 'express';
import createError from 'http-errors';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import db from '../database/db';
import { QueryError } from 'mysql2';
import dotenv from 'dotenv';
import rateLimit from 'express-rate-limit';

import nodemailer from 'nodemailer';

import { body, header, cookie, validationResult } from 'express-validator';
import sanitizeHtml from 'sanitize-html';

//middlewares
import { checkAuth } from '../middlewares/checkAuth';
import { checkRole } from '../middlewares/checkRole';

//helpers
import { formatDate } from '../helpers/dateUtils';

//importar rotas
import loginRoute from './1login';
import logoutRoute from './2logout';
import newuserRoute from './3newuser';
import usereditRoute from './4useredit';
import userroleRoute from './5userrole';
import userdeleteRoute from './6userdelete';
import neweventRoute from './7newevent';
import eventseditRoute from './8eventsedit';
import eventsvariationsRoute from './9eventsvariations';
import eventstagsRoute from './10eventstags';
import deleteeventRoute from './11deleteevent';
import searchRoute from './12search';
import eventsRoute from './13events';
import eventsfutureRoute from './14eventsfuture';
import eventspastRoute from './15eventspast';
import eventRoute from './16event';
import contactRoute from './17contact';
import addeventresultRoute from './18addeventresult';

import sponsorsRoute from './19sponsors';
import adsRoute from './20ads';
import resetpasswordRoute from './21resetpassword';
import userinformationsRoute from './22userinformations';


dotenv.config();
const router = express.Router();
const JWT_SECRET = process.env.JWT_SECRET || 'blackrun';

// Usando as rotas
router.use('/', loginRoute);
router.use('/', logoutRoute);
router.use('/', newuserRoute);
router.use('/', usereditRoute);
router.use('/', userroleRoute);
router.use('/', userdeleteRoute);
router.use('/', neweventRoute);
router.use('/', eventseditRoute);
router.use('/', eventsvariationsRoute);
router.use('/', eventstagsRoute);
router.use('/', deleteeventRoute);
router.use('/', searchRoute);
router.use('/', eventsRoute);
router.use('/', eventsfutureRoute);
router.use('/', eventspastRoute);
router.use('/', eventRoute);
router.use('/', contactRoute);
router.use('/', addeventresultRoute);

router.use('/', sponsorsRoute);
router.use('/', adsRoute);
router.use('/', resetpasswordRoute);
router.use('/', userinformationsRoute);


// Buscar todos os eventos retorna tudo sem filtro
// router.get("/eventos", (req: Request, res: Response) => {
//     db.query("SELECT * FROM events", (err: QueryError | null, rows: any[]) => {
//         if (err) return res.status(500).json({ error: "Erro ao buscar eventos" });

//         const total = rows.length;
//         res.json({ events: rows, total });
//     });
// });

// Exporta o router para que possa ser importado em outros arquivos
export default router;
