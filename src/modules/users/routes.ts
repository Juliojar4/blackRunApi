import express from 'express';
import { login } from './controller';
import { loginLimiter, loginValidation } from './validations';

const router = express.Router();

router.post('/login', loginLimiter, loginValidation, login);

export default router;
