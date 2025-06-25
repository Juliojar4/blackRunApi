import express, { Request, Response, NextFunction } from 'express';
import db from '../database/db';
import { checkAuth } from '../middlewares/checkAuth';
import csvParser from 'csv-parser';
import fs from 'fs';
import createError from 'http-errors';
import { upload, checkContentType } from '../middlewares/uploadMiddleware';
import { convertDateCsv } from '../helpers/dateUtils';

const router = express.Router();

// Interface for custom request
interface CustomRequest extends Request {
  user?: { id: string; name: string; role: string; type: string };
  file?: Express.Multer.File;
}

router.post(
    '/checkin',
    checkAuth,
    checkContentType,
    upload.single('csv'),
    async (req: CustomRequest, res: Response, next: NextFunction) => {
      let tempFilePath: string | null = null;
      let results = { success: 0, duplicates: 0, exclusives: 0, errors: 0, withGift: 0 };
      let checkinId: number | null = null;
  
      try {
        
        console.log('Request Body:', req.body);
        console.log('Request File:', req.file);
  
        const { eventId, giftsQuantity } = req.body;
        const userId = req.user?.id;
  
        // Basic validations
        if (!userId) return next(createError(403, 'Usuário não autenticado'));
        if (!eventId) return next(createError(400, 'ID do evento é obrigatório'));
        if (!req.file) return next(createError(400, 'Arquivo CSV é obrigatório'));
  
        // Parse eventId
        const parsedEventId = parseInt(eventId as string);
        if (isNaN(parsedEventId)) return next(createError(400, 'ID do evento inválido'));
  
        // Check if check-in already exists for this event
        const [existingCheckin]: any = await db.promise().query(
          'SELECT id FROM event_checkins WHERE event_id = ?',
          [parsedEventId]
        );
        
        if (existingCheckin.length > 0) {
          return next(createError(400, 'Já existe um check-in criado para este evento'));
        }
  
        const csvFile = req.file;
        tempFilePath = csvFile.path;
        console.log(`Arquivo CSV salvo em: ${tempFilePath}`);
  
        // Rest of the code remains the same...
        // Check event permissions
        const [event]: any = await db.promise().query(
          'SELECT owner_event, maximum_capacity FROM events WHERE id = ?',
          [parsedEventId]
        );
  
        if (event.length === 0) return next(createError(404, 'Evento não encontrado'));
        if (req.user?.role !== 'admin' && event[0].owner_event !== userId) {
          return next(createError(403, 'Sem permissão para este evento'));
        }
  
        // Validate gifts quantity
        let parsedGiftsQty: number | null = null;
        if (giftsQuantity) {
          parsedGiftsQty = parseInt(giftsQuantity as string);
          if (isNaN(parsedGiftsQty)) return next(createError(400, 'Quantidade de brindes inválida'));
          if (event[0].maximum_capacity !== null && parsedGiftsQty > event[0].maximum_capacity) {
            return next(createError(400, `Quantidade de brindes não pode exceder ${event[0].maximum_capacity}`));
          }
        }
      // Create main check-in
      console.log('Tentando criar registro em event_checkins...');
      const [checkinResult]: any = await db.promise().query(
        `INSERT INTO event_checkins (
          event_id, created_by, gifts_quantity
        ) VALUES (?, ?, ?)`,
        [parsedEventId, userId, parsedGiftsQty]
      );
      console.log('Registro criado em event_checkins com ID:', checkinResult.insertId);

      checkinId = checkinResult.insertId;

      // Process CSV file
      const fileStream = fs.createReadStream(tempFilePath);

      await new Promise((resolve, reject) => {
        const rows: any[] = [];
      
        fileStream
          .pipe(csvParser({ separator: ',' }))
          .on('data', (row: any) => {
            rows.push(row);
          })
          .on('end', async () => {
            try {
              for (const rawRow of rows) {
                try {
                  const normalizedRow: any = {};
                  for (const key in rawRow) {
                    const cleanKey = key.replace(/^\uFEFF/, '');
                    normalizedRow[cleanKey] = rawRow[key];
                  }
              
                  const statusMap: Record<string, string> = {
                    'pendente': 'on-hold',
                    'pago': 'paid',
                    'cancelado': 'cancelled',
                    'reembolsado': 'refund'
                  };
              
                  const orderStatusRaw = (normalizedRow['Status do Pedido'] || '').toLowerCase().trim();
                  const orderStatus = statusMap[orderStatusRaw] ?? 'on-hold';
              
                  if (!Object.values(statusMap).includes(orderStatus)) {
                    console.warn(`Status do pedido inválido (${orderStatusRaw}), usando 'on-hold' como padrão`);
                  }
      
                  const orderDate = convertDateCsv(normalizedRow['Data Criação Pedido']);
                  const birthDate = convertDateCsv(normalizedRow['Data Nascimento']);
                  const cpf = normalizedRow['CPF']?.replace(/\D/g, '') || null;
                  const csvUserId = parseInt(normalizedRow['ID Cliente']?.replace(/[\.,]/g, ''));
                  const orderId = parseInt(normalizedRow['ID Pedido']?.replace(/[\.,]/g, ''));
      
                  if (!csvUserId || isNaN(csvUserId)) {
                    results.errors++;
                    continue;
                  }
      
                  if (!orderId || isNaN(orderId)) {
                    results.errors++;
                    continue;
                  }
      
                  const [userExists]: any = await db.promise().query(
                    'SELECT id FROM users WHERE id = ?',
                    [csvUserId]
                  );
                  if (userExists.length === 0) {
                    results.errors++;
                    continue;
                  }
      
                  const [orderExists]: any = await db.promise().query(
                    'SELECT id FROM orders WHERE id = ?',
                    [orderId]
                  );
                  if (orderExists.length === 0) {
                    results.errors++;
                    continue;
                  }
      
                  const hasGift = parsedGiftsQty && results.success < parsedGiftsQty;
      
                  await db.promise().query(
                    `INSERT INTO event_checkin_records (
                      checkin_id, event_id, order_id, user_id, order_created_at, order_status,
                      discount, final_value, team_name, first_name, last_name,
                      cpf, birth_date, gender, phone, email,
                      emergency_contact_name, emergency_contact_phone, has_gift, checked_in
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                    [
                      checkinId,
                      parsedEventId,
                      orderId,
                      csvUserId,
                      orderDate,
                      orderStatus,
                      parseFloat(normalizedRow['Desconto']) || 0,
                      parseFloat(normalizedRow['Valor Pago']) || 0,
                      normalizedRow['Nome da Equipe'] || null,
                      normalizedRow['Nome'] || null,
                      normalizedRow['Sobrenome'] || null,
                      cpf,
                      birthDate,
                      normalizedRow['Sexo'] || null,
                      normalizedRow['Telefone'] || null,
                      normalizedRow['Email'] || null,
                      normalizedRow['Contato Emergência'] || null,
                      normalizedRow['Telefone Contato Emergência'] || null,
                      hasGift,
                      false
                    ]
                  );
      
                  results.success++;
                  if (hasGift) results.withGift++;
                } catch (error) {
                  results.errors++;
                  console.error('Erro ao processar linha do CSV:', error);
                }
              }
      
              if (results.success === 0 && results.errors > 0) {
                reject(createError(400, 'Nenhum registro válido encontrado no CSV'));
              } else {
                resolve(results);
              }
            } catch (error) {
              reject(error);
            }
          })
          .on('error', (error) => reject(error));
      });

      res.status(200).json({
        message: 'Check-in criado com sucesso',
        checkinId,
        results
      });
    } catch (err: any) {
      console.error('Erro ao criar check-in:', {
        message: err.message,
        stack: err.stack,
        sqlMessage: err.sqlMessage,
        sqlState: err.sqlState,
        code: err.code
      });

      // Se já é um erro HTTP, repassa diretamente
      if (err.status) {
        return next(err);
      }

      // Para outros tipos de erro, cria um erro 500
      return next(createError(500, 'Erro interno ao processar o arquivo CSV'));
    } finally {
        // Este bloco será executado sempre, independentemente de sucesso ou erro
        if (tempFilePath) {
          try {
            fs.unlinkSync(tempFilePath);
            console.log(`Arquivo temporário ${tempFilePath} removido com sucesso`);
          } catch (unlinkError) {
            console.error(`Erro ao remover arquivo temporário ${tempFilePath}:`, unlinkError);
          }
        }
    }
  },

);

export default router;