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
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/csv', // Added CSV support
  'application/octet-stream' // Adicionado para lidar com CSVs com tipos MIME genéricos
] as const;

// Configuração do Multer
const storage = multer.diskStorage({
  destination: (req: Request, file: Express.Multer.File, cb: (error: Error | null, destination: string) => void) => {
    const now = new Date();
    const year = now.getFullYear().toString();
    const month = (now.getMonth() + 1).toString().padStart(2, '0');
    const uploadDir = path.join('uploads', year, month);

    try {
      if (!fs.existsSync(uploadDir)) {
        fs.mkdirSync(uploadDir, { recursive: true });
      }
      cb(null, uploadDir);
    } catch (err) {
      console.error('Erro ao criar diretório de upload:', {
        message: (err as Error).message,
        stack: (err as Error).stack
      });
      cb(new Error('Erro ao criar diretório de upload'), '');
    }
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
  // Verificar tipo MIME e extensão do arquivo
  const ext = path.extname(file.originalname).toLowerCase();
  const isCsv = ext === '.csv' || file.mimetype === 'text/csv' || file.mimetype === 'application/octet-stream';
  if (isCsv || allowedFileTypes.includes(file.mimetype as typeof allowedFileTypes[number])) {
    console.log(`Arquivo aceito: ${file.originalname}, MIME: ${file.mimetype}, Extensão: ${ext}`);
    cb(null, true);
  } else {
    console.warn(`Arquivo rejeitado: ${file.originalname}, MIME: ${file.mimetype}, Extensão: ${ext}`);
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
  next: NextFunction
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
  next: NextFunction
) => {
  console.error('Erro no upload:', {
    message: err instanceof Error ? err.message : 'Unknown error',
    stack: err instanceof Error ? err.stack : undefined,
    code: err instanceof MulterError ? err.code : undefined,
    field: err instanceof MulterError ? err.field : undefined
  });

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