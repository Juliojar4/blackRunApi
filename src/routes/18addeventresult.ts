import express, { Request, Response, NextFunction } from "express";
import createError from 'http-errors';
import db from "../database/db";
import dotenv from 'dotenv';
import { body, header, cookie, validationResult } from 'express-validator';


//middlewares
import { checkAuth } from '../middlewares/checkAuth'; 
import { checkRole } from '../middlewares/checkRole'; 



dotenv.config();
const router = express.Router();


// Middleware de validação e sanitização
const addEventResultValidation = [
    body('event_id')
      .trim()
      .isInt({ min: 1 }).withMessage('O event_id deve ser um número válido.'),
  
    body('result_title')
      .trim()
      .isLength({ min: 1 }).withMessage('O título do resultado é obrigatório.'),
  
    body('pdf_link')
      .trim()
      .isURL().withMessage('O link do PDF não é válido.'),

  ];
  
  // Rota para adicionar resultados de evento
  router.post("/addeventresult", checkAuth, checkRole(["admin", "events_owner"]), addEventResultValidation, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return next(createError(400, { errors: errors.array() }));
    }
  
    const { event_id, result_title, pdf_link } = req.body;
  
    const userId = (req as any).user.id;  // ID do usuário logado
    const requesterRole = (req as any).user.role;  // Papel do usuário logado
  
    // Verifica se o evento existe
    const checkEventQuery = `SELECT id, owner_event, results FROM events WHERE id = ?`;
    db.query(checkEventQuery, [event_id], (err, rows: any[]) => {
      if (err) {
        console.error("Erro ao verificar evento:", err.message);
        return next(createError(500, "Erro ao verificar evento"));
      }
  
      if (rows.length === 0) {
        return next(createError(404, "Evento não encontrado"));
      }
  
      const event = rows[0];
  
      // Verificação para garantir que 'events_owner' só pode adicionar resultados aos eventos que ele criou
      if (requesterRole === "events_owner" && event.owner_event !== userId) {
        return next(createError(403, "Você não tem permissão para adicionar resultados a este evento"));
      }
  
      // Verificar se já existem resultados
      let newResults = [
        { title: result_title, pdf: pdf_link }
      ];
  
      // Se já houver resultados, substituímos todos os valores atuais por um novo conjunto
      if (event.results && event.results.length > 0) {
        newResults = [
          { title: result_title, pdf: pdf_link }  // Substituímos o valor atual
        ];
      }
  
      // Atualiza o campo "results" com o novo valor ou substitui os existentes
      const updateResultsQuery = `
        UPDATE events
        SET results = ?
        WHERE id = ?
      `;
      const updateResultsValues = [JSON.stringify(newResults), event_id];
  
      db.query(updateResultsQuery, updateResultsValues, (err, result: any) => {
        if (err) {
          console.error("Erro ao atualizar resultados:", err.message);
          return next(createError(500, "Erro ao atualizar resultados do evento"));
        }
  
        console.log(`Resultado do evento ${event_id} atualizado com sucesso.`);
        res.status(200).json({ message: "Resultado do evento atualizado com sucesso", event_id });
      });
    });
  });


// Exporta o router para que possa ser importado em outros arquivos
export default router;