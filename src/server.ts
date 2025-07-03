import express from 'express';
import https from 'https';
import fs from 'fs';
import path from 'path';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import dotenv from 'dotenv';

dotenv.config();

const JWT_SECRET = process.env.JWT_SECRET || 'blackrun';

import { errorHandler } from './middlewares/errorHandler';
import apiRoutes from './routes/@init';

const server = express();

server.use(cookieParser());
server.use(
  cors({
    origin: process.env.FRONTEND_URL,
    credentials: true,
  })
);
server.use(express.static('public'));
server.use(express.urlencoded({ extended: true }));
server.use(express.json());
server.use('/api', apiRoutes);
server.use(errorHandler);



const sslOptions = {
  key: fs.readFileSync(path.join(__dirname, 'ssl', 'key.pem')),
  cert: fs.readFileSync(path.join(__dirname, 'ssl', 'cert.pem')),
};

// Cria o servidor HTTPS na porta 3000
https.createServer(sslOptions, server).listen(3000, () => {
  console.log(`Servidor HTTPS rodando em https://127.0.0.1`);
  console.log(`JWT_SECRET está usando: ${JWT_SECRET}`);
});