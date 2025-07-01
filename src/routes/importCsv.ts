import express, { Request, Response, NextFunction } from 'express';
import db from '../database/db';
import { checkAuth } from '../middlewares/checkAuth';
import csvParser from 'csv-parser';
import fs from 'fs';
import createError from 'http-errors';
import { upload, checkContentType } from '../middlewares/uploadMiddleware';
import { convertDateCsv } from '../helpers/dateUtils';

const router = express.Router();

interface CustomRequest extends Request {
  user?: { id: string; name: string; role: string; type: string };
  file?: Express.Multer.File;
}

// Mapeamento de colunas do CSV para os campos da tabela (case insensitive)
const CSV_FIELD_MAPPING: Record<string, string> = {
  'numero': 'registration_number',
  'nome completo': 'full_name',
  'data de nascimento': 'birth_date',
  'sexo': 'gender',
  'modalidade': 'modality',
  'cpf': 'cpf',
  'celular': 'phone',
  'camisetas': 'tshirt_size',
  'equipe': 'team_name',
  'brinde': 'has_gift',
  'email': 'email'
};

// Função para sanitizar valores do CSV, preservando acentos
const sanitizeValue = (value: any): string | null => {
  if (value === null || value === undefined || value === '') return null;
  // Preservar caracteres UTF-8 válidos, removendo apenas caracteres de controle inválidos
  return String(value).replace(/[\x00-\x1F\x7F-\x9F]/g, '').trim();
};

// Função para sanitizar queries SQL
const sanitizeSQL = (sql: string): string => {
  return sql
    .replace(/^\uFEFF/, '') // Remove BOM se existir
    .replace(/[^\x00-\x7F]/g, '') // Remove caracteres não-ASCII
    .trim();
};

router.post('/checkin', checkAuth, checkContentType, upload.single('csv'), async (req: CustomRequest, res: Response, next: NextFunction) => {
  let tempFilePath: string | null = null;
  let results = { success: 0, duplicates: 0, errors: 0, withGift: 0 };
  let checkinId: number | null = null;

  try {
    const { eventId } = req.body;
    const userId = req.user?.id;

    if (!userId) return next(createError(403, 'Usuário não autenticado'));
    if (!eventId) return next(createError(400, 'ID do evento é obrigatório'));
    if (!req.file) return next(createError(400, 'Arquivo CSV é obrigatório'));

    const parsedEventId = parseInt(eventId as string);
    if (isNaN(parsedEventId)) return next(createError(400, 'ID do evento inválido'));

    const [existingCheckin]: any = await db.promise().query('SELECT id FROM event_checkins WHERE event_id = ?', [parsedEventId]);
    if (existingCheckin.length > 0) {
      return next(createError(400, 'Já existe um check-in criado para este evento'));
    }

    tempFilePath = req.file.path;

    // Verificar permissões do evento
    const [event]: any = await db.promise().query('SELECT owner_event, maximum_capacity FROM events WHERE id = ?', [parsedEventId]);
    if (event.length === 0) return next(createError(404, 'Evento não encontrado'));
    if (req.user?.role !== 'admin' && event[0].owner_event !== userId) {
      return next(createError(403, 'Sem permissão para este evento'));
    }

    // Processar o arquivo CSV com tratamento para BOM
 // Processar o arquivo CSV com tratamento para BOM
const fileStream = fs.createReadStream(tempFilePath, { encoding: 'utf8' });
const rows: any[] = [];
let bomRemoved = false; // Variável para controlar o BOM

await new Promise((resolve, reject) => {
  fileStream
    .on('data', (chunk) => {
      // Remove BOM apenas na primeira chunk
      if (!bomRemoved) {
        chunk = chunk.toString().replace(/^\uFEFF/, '');
        bomRemoved = true;
      }
      return chunk;
    })
    .pipe(csvParser({ 
      separator: ',', 
      mapValues: ({ value }) => sanitizeValue(value),
      skipLines: 0
    }))
    .on('data', (row: any) => {
      if (Object.values(row).some(value => value !== null && value !== '')) {
        rows.push(row);
      } else {
        console.log('Linha vazia ignorada:', row);
      }
    })
    .on('end', resolve)
    .on('error', reject);
});

    // Criar registro principal de check-in
    const [checkinResult]: any = await db.promise().query(
      `INSERT INTO event_checkins (event_id, created_by) VALUES (?, ?)`,
      [parsedEventId, userId]
    );
    checkinId = checkinResult.insertId;

    // Processar cada linha do CSV
const isValidRegistrationNumber = (value: any): boolean => {
  if (value === null || value === undefined) return false;
  const strValue = String(value).trim();
  return !isNaN(Number(strValue)) && strValue !== '';
};

// 2. Modifique o loop de processamento das linhas
for (const row of rows) {
  try {
    // Pular linha se for cabeçalho
    if (row['NUMERO'] === 'NUMERO' || row['numero'] === 'numero') {
      console.log('Linha de cabeçalho ignorada:', row);
      continue;
    }

    const mappedData: any = {};
    const extraData: any = {};

    // Mapeamento dos campos
    for (const csvField in row) {
      const value = row[csvField];
      const normalizedField = csvField.toLowerCase().trim();

      if (normalizedField === 'brinde') {
        // Modificação para tratar valor do brinde
        mappedData.has_gift = (value && String(value).trim().toUpperCase() === 'BRINDE') ? 1 : 0;
        console.log('Processamento de brinde:', {
          linha: row['numero'] || row['NUMERO'] || 'N/A',
          valorOriginal: value,
          valorSalvo: mappedData.has_gift
        });
      } else if (CSV_FIELD_MAPPING[normalizedField]) {
        mappedData[CSV_FIELD_MAPPING[normalizedField]] = value;
      } else if (value && value.trim() !== '') {
        extraData[csvField] = value;
      }
    }


        // Converter data de nascimento para o formato do MySQL (YYYY-MM-DD)
        if (mappedData.birth_date) {
          try {
            mappedData.birth_date = convertDateCsv(mappedData.birth_date);
          } catch (error) {
            console.error('Erro ao converter data:', mappedData.birth_date, error);
            results.errors++;
            continue;
          }
        }

        if (mappedData.cpf) {
          mappedData.cpf = mappedData.cpf.replace(/\D/g, '');
        }

        if (!mappedData.registration_number) {
          console.log('Linha sem número de inscrição ignorada:', row);
          results.errors++;
          continue;
        }

        // Verificar duplicatas
        const [existingRecord]: any = await db.promise().query(
          'SELECT id FROM event_checkin_records WHERE event_id = ? AND registration_number = ?',
          [parsedEventId, mappedData.registration_number]
        );

        if (existingRecord.length > 0) {
          console.log('Linha duplicada ignorada:', mappedData.registration_number);
          results.duplicates++;
          continue;
        }

        // Incrementar contador de brindes
        if (mappedData.has_gift) {
          results.withGift++;
        }

        // Montar a query
        const query = `INSERT INTO event_checkin_records (
            checkin_id, event_id, registration_number, full_name, cpf, birth_date,
            gender, modality, phone, tshirt_size, team_name, has_gift, email,
            extra_data, checked_in
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;

        const values = [
          checkinId,
          parsedEventId,
          mappedData.registration_number || null,
          mappedData.full_name || null,
          mappedData.cpf || null,
          mappedData.birth_date || null,
          mappedData.gender || null,
          mappedData.modality || null,
          mappedData.phone || null,
          mappedData.tshirt_size || null,
          mappedData.team_name || null,
          mappedData.has_gift || 0,
          mappedData.email || null,
          Object.keys(extraData).length > 0 ? JSON.stringify(extraData) : null,
          false
        ];

        // Sanitizar a query SQL
        const cleanQuery = sanitizeSQL(query);
        console.log('Query sanitizada:', cleanQuery);

        // Executar a query com tratamento de erro aprimorado
        try {
          await db.promise().query(cleanQuery, values);
          results.success++;
        } catch (error) {
          // Tentativa alternativa com conexão dedicada
          const tempConnection = await db.promise().getConnection();
          try {
            await tempConnection.query(cleanQuery, values);
            results.success++;
          } catch (fallbackError) {
            results.errors++;
            console.error('Erro ao processar linha do CSV (tentativa alternativa):', fallbackError, 'Linha:', row);
          } finally {
            tempConnection.release();
          }
        }
      } catch (error) {
        results.errors++;
        console.error('Erro geral ao processar linha do CSV:', error, 'Linha:', row);
      }
    }

    if (results.success === 0) {
      return next(createError(400, 'Nenhum registro válido encontrado no CSV'));
    }

    // Atualizar event_checkins com o total de brindes calculado
    await db.promise().query(
      `UPDATE event_checkins SET gifts_quantity = ? WHERE id = ?`,
      [results.withGift, checkinId]
    );

    res.status(200).json({
      message: 'Check-in criado com sucesso',
      checkinId,
      results,
    });
  } catch (err: any) {
    console.error('Erro ao criar check-in:', err);
    return next(createError(500, 'Erro interno ao processar o arquivo CSV'));
  } finally {
    if (tempFilePath) {
      try {
        fs.unlinkSync(tempFilePath);
      } catch (unlinkError) {
        console.error('Erro ao remover arquivo temporário:', unlinkError);
      }
    }
  }
});

export default router;