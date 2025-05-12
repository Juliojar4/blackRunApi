import express, { Request, Response, NextFunction } from 'express';
import path from 'path';
import fs from 'fs';
import { checkAuth } from '../middlewares/checkAuth'; // Importando seu middleware
import { 
  upload, 
  checkContentType, 
  uploadErrorHandler, 
  UploadedFile 
} from '../middlewares/uploadMiddleware';
import createError from 'http-errors';

const router = express.Router();

// Interface para a resposta de upload
interface UploadSuccessResponse {
  success: true;
  message: string;
  data: {
    originalName: string;
    fileName: string;
    filePath: string;
    fileUrl: string;
    size: number;
    mimeType: string;
    uploadDate: Date;
    uploadedBy: {
      userId: string;
      userType?: string;
    };
  };
}

// Rota de upload protegida
router.post(
  '/upload',
  checkAuth, // Usando SEU middleware de autenticação
  checkContentType,
  upload.single('file'),
  (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!req.file) {
        throw createError(400, 'Nenhum arquivo foi enviado');
      }

      const file = req.file as UploadedFile;
      const relativePath = path.relative('uploads', file.path);
      const fileUrl = `${process.env.BASE_URL || 'http://127.0.0.1:3000'}/api/uploads/${relativePath.replace(/\\/g, '/')}`;

      // Obtém informações do usuário do middleware checkAuth
      const user = (req as any).user;

      const response: UploadSuccessResponse = {
        success: true,
        message: 'Arquivo enviado com sucesso',
        data: {
          originalName: file.originalname,
          fileName: file.filename,
          filePath: relativePath,
          fileUrl,
          size: file.size,
          mimeType: file.mimetype,
          uploadDate: new Date(),
          uploadedBy: {
            userId: user.id,
            userType: user.type // web_login ou mobile_login
          }
        }
      };

      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  },
  uploadErrorHandler
);


// DELETE /api/upload
router.delete('/upload', checkAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { filePath } = req.body;

    if (!filePath) {
      throw createError(400, 'Caminho do arquivo não fornecido');
    }

    const fullPath = path.join('uploads', filePath);

    if (!fs.existsSync(fullPath)) {
      throw createError(404, 'Arquivo não encontrado');
    }

    fs.unlink(fullPath, (err) => {
      if (err) {
        return next(createError(500, 'Erro ao deletar o arquivo'));
      }

      return res.status(200).json({
        success: true,
        message: 'Arquivo deletado com sucesso',
      });
    });
  } catch (err) {
    next(err);
  }
});



// Rota para servir arquivos (protegida opcionalmente)
router.get('/uploads/:year/:month/:filename',
  // checkAuth, // Você pode optar por proteger ou não o acesso aos arquivos
  (req: Request, res: Response, next: NextFunction) => {
    const { year, month, filename } = req.params;
    const filePath = path.join('uploads', year, month, filename);
    
    fs.access(filePath, fs.constants.F_OK, (err) => {
      if (err) {
        return next(createError(404, 'Arquivo não encontrado'));
      }
      res.sendFile(path.resolve(filePath));
    });
  }
);

export default router;