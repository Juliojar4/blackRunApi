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
import eventseditRoute from './eventsEdit';
import eventsvariationsRoute from './eventsVariations';
import eventsAddonsRoute from './eventsAddons';
import eventsTagsRoute from './eventsTags';
import deleteEventRoute from './deleteEvent';
import searchRoute from './search';
import eventsRoute from './events';
import eventsfutureRoute from './eventsFuture';
import eventspastRoute from './eventsPast';
import eventRoute from './event';
import contactRoute from './contact';
import addeventresultRoute from './addEventResult';

import sponsorsRoute from './sponsors';
import adsRoute from './ads';
import resetpasswordRoute from './resetPassword';
import userinformationsRoute from './userInformations';


import newCouponRoute from './newCoupon';
import editCouponRoute from './editCoupon';
import deleteCouponRoute from './deleteCoupon';

import ordersRoute from './orders';
import orderRoute from './order';

import cartRoute from './cart';

import newOrder from './newOrder';
import editOrderRoute from './editOrder';
import deleteOrderRoute from './deleteOrder';

import deleteNotesRoute from './deleteNotes';

import teamsRoute from './teams';

import uploadRoute from './upload';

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
router.use('/', eventseditRoute);
router.use('/', eventsvariationsRoute);
router.use('/', eventsAddonsRoute);

router.use('/', eventsTagsRoute);
router.use('/', deleteEventRoute);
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


router.use('/', newCouponRoute);
router.use('/', editCouponRoute);
router.use('/', deleteCouponRoute);

router.use('/', cartRoute);

router.use('/', newOrder);
router.use('/', editOrderRoute);
router.use('/', deleteOrderRoute);

router.use('/', ordersRoute);
router.use('/', orderRoute);

router.use('/', deleteNotesRoute);

router.use('/', teamsRoute);

router.use('/', uploadRoute);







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
