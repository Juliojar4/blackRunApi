import express, { Request, Response, NextFunction } from 'express';
import nunjucks from 'nunjucks';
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

nunjucks.configure('src/views', {
  express: server,
  noCache: true,
});

server.use('/api', apiRoutes);

server.use(errorHandler);

server.listen(3000, () => {
  console.log(`JWT_SECRET está usando: ${JWT_SECRET}`);
  console.log('Servidor rodando em http://127.0.0.1:3000');
});

//codico de exibir a ram que api consome
// setInterval(() => {
//   const memoryUsage = process.memoryUsage();
//   const ramMB = (memoryUsage.rss / 1024 / 1024).toFixed(2);
//   console.log(`[USO DE RAM]: ${ramMB} MB`);
// }, 10000);
