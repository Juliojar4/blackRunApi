import { Request, Response, NextFunction } from 'express';

export function errorHandler(err: any, req: Request, res: Response, next: NextFunction): void {
    // Logar o código de erro e a mensagem sem o stack trace
    if (err.status || err.statusCode) {
        console.error(`Erro ${err.status || err.statusCode}: ${err.message}`);
    } else {
        console.error('Erro desconhecido');
    }

    // Verifique se err tem a propriedade `status`
    const statusCode = err.statusCode || err.status || 500;  // Tenta usar `statusCode` ou `status`, ou 500 se não houver nenhum

    // Se o erro for uma instância de Error (gerado por http-errors, por exemplo)
    if (err instanceof Error) {
        res.status(statusCode).json({
            errorCode: statusCode,  // Número do erro (código HTTP)
            errorMessage: err.message,  // Mensagem de erro
        });
    } else {
        // Caso o erro não seja uma instância de Error (erro genérico)
        res.status(500).json({
            errorCode: 500,  // Número do erro (código HTTP 500 - erro interno do servidor)
            errorMessage: 'Erro inesperado no servidor.',  // Mensagem de erro genérica
        });
    }
}
