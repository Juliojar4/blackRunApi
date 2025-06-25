import express, { Request, Response, NextFunction } from 'express';
import dotenv from 'dotenv';

//importar rotas
import loginRoute from './login';
import logoutRoute from './logout';
import newuserRoute from './newUser';
import userRoute from './user';
import editUserRoute from './editUser';
import roleUserRoute from './roleUser';
import deleteUserRoute from './deleteUser';

import newContactRoute from './newContact';
import editContactRoute from './editContact';
import deleteContactRoute from './deleteContact';
import myContactsRoute from './myContacts';

import neweventRoute from './newEvent';
import editEventRoute from './editEvent';

import deleteEventRoute from './deleteEvent';
import searchRoute from './search';
import eventsRoute from './eventsAdmin';
import eventRoute from './event';
import contactRoute from './contact';

import sponsorsRoute from './sponsors';
import adsRoute from './ads';
import resetpasswordRoute from './resetPassword';
import userinformationsRoute from './userInformations';


import newCouponRoute from './newCoupon';
import editCouponRoute from './editCoupon';
import deleteCouponRoute from './deleteCoupon';

import ordersRoute from './orders';
import orderRoute from './order';

import cartsRoute from './carts';
import checkoutManualRoute from './checkoutManual';

import newOrder from './newOrder';
import editOrderRoute from './editOrder';
import deleteOrderRoute from './deleteOrder';

import deleteNotesRoute from './deleteNotes';

import uploadRoute from './upload';

import cepsRoute from './ceps';

import exportCsvRoute from './exportCsv';


import checkInRoute from './checkIn';
import importCsvRoute from './importCsv';
import deleteCheckInRoute from './deleteCheckIn';
import updateCheckInRoute from './updateCheckIn';

import teamsRoute from './teams';

import refreshTokenRoute from './refreshToken';

dotenv.config();
const router = express.Router();
const JWT_SECRET = process.env.JWT_SECRET || 'blackrun';

// Usando as rotas
router.use('/', loginRoute);
router.use('/', logoutRoute);
router.use('/', newuserRoute);
router.use('/', userRoute);
router.use('/', editUserRoute);
router.use('/', roleUserRoute);
router.use('/', deleteUserRoute);

router.use('/', newContactRoute);
router.use('/', editContactRoute);
router.use('/', deleteContactRoute);
router.use('/', myContactsRoute);

router.use('/', neweventRoute);
router.use('/', editEventRoute);

router.use('/', deleteEventRoute);
router.use('/', searchRoute);
router.use('/', eventsRoute);

router.use('/', eventRoute);
router.use('/', contactRoute);

router.use('/', sponsorsRoute);
router.use('/', adsRoute);
router.use('/', resetpasswordRoute);
router.use('/', userinformationsRoute);


router.use('/', newCouponRoute);
router.use('/', editCouponRoute);
router.use('/', deleteCouponRoute);

router.use('/', cartsRoute);
router.use('/', checkoutManualRoute);


router.use('/', newOrder);
router.use('/', editOrderRoute);
router.use('/', deleteOrderRoute);

router.use('/', ordersRoute);
router.use('/', orderRoute);

router.use('/', deleteNotesRoute);

router.use('/', uploadRoute);

router.use('/', cepsRoute);

router.use('/', exportCsvRoute);


router.use('/', checkInRoute);
router.use('/', importCsvRoute);
router.use('/', deleteCheckInRoute);
router.use('/', updateCheckInRoute);


router.use('/', teamsRoute);

router.use('/', refreshTokenRoute );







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
