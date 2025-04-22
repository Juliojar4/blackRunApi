import express, { Request, Response, NextFunction } from 'express';
import createError from 'http-errors';
import db from '../database/db'; // Aqui você importa o seu banco de dados
import { QueryError } from 'mysql2';

const router = express.Router();

// Rota para criar cupons de desconto
router.post(
  '/create-coupon',
  async (req: Request, res: Response, next: NextFunction) => {
    const { code, description, discount_percentage, expiration_date, status } = req.body; // Dados enviados pelo frontend

    // Verificar se o cupom já existe
    db.query(
      'SELECT * FROM coupons WHERE code = ?',
      [code],
      (err: QueryError | null, result: any[]) => {
        if (err) {
          console.error('Erro ao verificar cupom:', err.message);
          return next(createError(500, 'Erro ao verificar cupom.'));
        }

        if (result.length > 0) {
          // Caso o cupom já exista
          return next(createError(400, 'Cupom já existe.'));
        }

        // Se o status não for fornecido, define como 'ativo' por padrão
        const couponStatus = status || 'ativo';

        // Inserir o novo cupom no banco de dados
        db.query(
          'INSERT INTO coupons (code, description, discount_percentage, expiration_date, status) VALUES (?, ?, ?, ?, ?)',
          [code, description, discount_percentage, expiration_date, couponStatus],
          (insertErr: QueryError | null, insertResult: any) => {
            if (insertErr) {
              console.error('Erro ao criar cupom:', insertErr.message);
              return next(createError(500, 'Erro ao criar cupom.'));
            }

            res.status(201).json({
              message: 'Cupom criado com sucesso!',
              couponId: insertResult.insertId,
              code: code,
              description: description,
              discount_percentage: discount_percentage,
              expiration_date: expiration_date,
              status: couponStatus, // Retorna o status do cupom
            });
          }
        );
      }
    );
  }
);

export default router;
