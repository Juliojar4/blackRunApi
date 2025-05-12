import multer, { FileFilterCallback, MulterError } from 'multer';
import path from 'path';
import fs from 'fs';
import { Request, Response, NextFunction } from 'express';
import createError from 'http-errors';

// Tipos para o arquivo de upload
export interface UploadedFile {
  originalname: string;
  filename: string;
  path: string;
  size: number;
  mimetype: string;
}

// Tipos de arquivo permitidos
const allowedFileTypes = [
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
  'application/pdf',
  'text/plain',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
] as const;

// Configuração do Multer
const storage = multer.diskStorage({
  destination: (req: Request, file: Express.Multer.File, cb: (error: Error | null, destination: string) => void) => {
    const now = new Date();
    const year = now.getFullYear().toString();
    const month = (now.getMonth() + 1).toString().padStart(2, '0');
    const uploadDir = path.join('uploads', year, month);

    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }

    cb(null, uploadDir);
  },
  filename: (req: Request, file: Express.Multer.File, cb: (error: Error | null, filename: string) => void) => {
    const now = new Date();
    const datePart = now.toISOString().replace(/[:.]/g, '-').split('T')[0];
    const timePart = now.toTimeString().split(' ')[0].replace(/:/g, '-');
    
    const originalName = path.parse(file.originalname).name;
    const extension = path.extname(file.originalname);
    
    const uniqueName = `${originalName}-${datePart}-${timePart}${extension}`;
    cb(null, uniqueName);
  }
});

const fileFilter = (
  req: Request,
  file: Express.Multer.File,
  cb: FileFilterCallback
) => {
  if (allowedFileTypes.includes(file.mimetype as typeof allowedFileTypes[number])) {
    cb(null, true);
  } else {
    cb(new Error(`Tipo de arquivo não suportado: ${file.mimetype}. Tipos permitidos: ${allowedFileTypes.join(', ')}`));
  }
};

export const upload = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: 20 * 1024 * 1024, // 20MB
    files: 1
  }
});

// Middleware para verificar content-type
export const checkContentType = (
  req: Request,
  res: Response,
  next: Function
) => {
  if (!req.headers['content-type']?.includes('multipart/form-data')) {
    return next(createError(400, 'Requisição deve ser do tipo multipart/form-data'));
  }
  next();
};

// Middleware de tratamento de erros
export const uploadErrorHandler = (
  err: unknown,
  req: Request,
  res: Response,
  next: Function
) => {
  if (err instanceof MulterError) {
    return next(createError(400, {
      message: `Erro no upload: ${err.message}`,
      code: err.code,
      field: err.field
    }));
  }
  if (err instanceof Error) {
    return next(createError(500, {
      message: 'Erro interno no servidor durante upload',
      error: err.message
    }));
  }
  return next(createError(500, {
    message: 'Erro desconhecido durante upload'
  }));
};