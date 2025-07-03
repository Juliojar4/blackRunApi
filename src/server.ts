import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import https from 'https';

dotenv.config();

const JWT_SECRET = process.env.JWT_SECRET || 'blackrun';

import { errorHandler } from './middlewares/errorHandler';
import apiRoutes from './routes/@init';

const server = express();

server.use(cookieParser());

// server.use(
//   cors({
//     origin: process.env.FRONTEND_URL,
//     credentials: true,
//   })
// );

server.use(cors({
  origin: true, 
  credentials: true,
}));


server.use(express.static('public'));
server.use(express.urlencoded({ extended: true }));
server.use(express.json());

server.use('/api', apiRoutes);
server.use(errorHandler);

// 🔐 Lê os certificados da pasta ssl/
const sslOptions = {
  key: fs.readFileSync(path.resolve(__dirname, 'ssl/private.key')),
  cert: fs.readFileSync(path.resolve(__dirname, 'ssl/origin.pem')),
};

// 🚀 Sobe o servidor HTTPS na porta 443
https.createServer(sslOptions, server).listen(8443, '0.0.0.0', () => {
  console.log('API rodando em https://api.blackrunning.com.br:8443');
});


//codico de exibir a ram que api consome
// setInterval(() => {
//   const memoryUsage = process.memoryUsage();
//   const ramMB = (memoryUsage.rss / 1024 / 1024).toFixed(2);
//   console.log([USO DE RAM]: ${ramMB} MB);
// }, 10000);