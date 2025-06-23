import express, { Request, Response, NextFunction } from 'express';
import db from '../database/db';
import { checkAuth } from '../middlewares/checkAuth';
import { json2csv } from 'json-2-csv';
import createError from 'http-errors';

const router = express.Router();

// Definindo tipos para os resultados da query
interface OrderRow {
  order_id: number;
  user_id: number;
  contact_id: number | null;
  event_id: number;
  variation_id: number;
  order_created_at: Date;
  order_status: string;
  partial_value: number;
  total_value: number;
  discount: number;
  final_value: number;
  team_name: string | null;
  first_name: string;
  last_name: string;
  cpf: string;
  birth_date: Date;
  gender: string;
  phone: string;
  email: string;
  emergency_contact_name: string;
  emergency_contact_phone: string;
}

// Rota para exportar pedidos confirmados em CSV
router.get('/export-orders', 
  // checkAuth, // comentei para testar se estava baixando o csv no navegador
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { eventId, variationId, all } = req.query;
      const userId = req.user?.id;

      // // Verificar se o usuário tem acesso
      // if (!userId) {
      //   throw createError(403, 'Usuário não autenticado');
      // }

      // // Verificar se é admin ou dono do evento
      // if (req.user?.role !== 'admin') {
      //   if (!eventId) {
      //     throw createError(400, 'ID do evento é obrigatório para verificação de permissão');
      //   }

      //   // Verificar se é dono do evento
      //   const [eventRows]: any = await db.promise().query(
      //     'SELECT owner_event FROM events WHERE id = ?',
      //     [eventId]
      //   );

      //   if (eventRows.length === 0) {
      //     throw createError(404, 'Evento não encontrado');
      //   }

      //   const event = eventRows[0];
      //   if (event.owner_event !== userId) {
      //     throw createError(403, 'Acesso negado. Você não é administrador nem dono deste evento');
      //   }
      // }

      let query = `
        SELECT 
          o.id AS order_id,
          o.user_id,
          o.contact_id,
          o.event_id,
          o.variation_id,
          o.created_at AS order_created_at,
          o.status AS order_status,
          o.partial_value,
          o.total_value,
          o.discount,
          o.final_value,
          o.team_name,
          om.first_name,
          om.last_name,
          om.cpf,
          om.birth_date,
          om.gender,
          om.phone,
          om.email,
          om.emergency_contact_name,
          om.emergency_contact_phone
        FROM orders o
        LEFT JOIN order_meta om ON o.id = om.order_id
        WHERE o.status = 'paid'
      `;

      const params: (string | number)[] = [];

      if (!all) {
        if (!eventId) {
          throw createError(400, 'ID do evento é obrigatório quando "all" não está definido.');
        }
        
        query += ' AND o.event_id = ?';
        params.push(eventId as string);

        if (variationId) {
          query += ' AND o.variation_id = ?';
          params.push(variationId as string);
        }
      }

      // Função auxiliar para executar a query com tipagem correta
      const executeQuery = async (): Promise<OrderRow[]> => {
        return new Promise((resolve, reject) => {
          db.query(query, params, (err, results: any) => {
            if (err) return reject(err);
            resolve(results as OrderRow[]);
          });
        });
      };

      const orders = await executeQuery();

      if (orders.length === 0) {
        throw createError(404, 'Nenhum pedido encontrado com os critérios especificados.');
      }

      // Mapear os dados para o formato desejado
      const csvData = orders.map(order => ({
        'ID Pedido': order.order_id,
        'ID Cliente': order.user_id,
        'ID Contato': order.contact_id ?? '',
        'ID Evento': order.event_id,
        'ID Variação': order.variation_id,
        'Data Criação Pedido': order.order_created_at ? new Date(order.order_created_at).toLocaleDateString('pt-BR') : '',
        'Status do Pedido': order.order_status,
        'Valor Parcial': order.partial_value,
        'Valor Total': order.total_value,
        'Desconto': order.discount,
        'Valor Final': order.final_value,
        'Nome da Equipe': order.team_name ?? '',
        'Nome': order.first_name ?? '',
        'Sobrenome': order.last_name ?? '',
        'CPF': order.cpf ?? '',
        'Data Nascimento': order.birth_date ? new Date(order.birth_date).toLocaleDateString('pt-BR') : '',
        'Sexo': order.gender ?? '',
        'Telefone': order.phone ?? '',
        'Email': order.email ?? '',
        'Contato Emergência': order.emergency_contact_name ?? '',
        'Telefone Contato Emergência': order.emergency_contact_phone ?? ''
      }));

      const csvOptions = {
        fields: [
          { field: 'ID Pedido', title: 'ID Pedido' },
          { field: 'ID Cliente', title: 'ID Cliente' },
          { field: 'ID Contato', title: 'ID Contato' },
          { field: 'ID Evento', title: 'ID Evento' },
          { field: 'ID Variação', title: 'ID Variação' },
          { field: 'Data Criação Pedido', title: 'Data Criação Pedido' },
          { field: 'Status do Pedido', title: 'Status do Pedido' },
          { field: 'Valor Parcial', title: 'Valor Parcial' },
          { field: 'Valor Total', title: 'Valor Total' },
          { field: 'Desconto', title: 'Desconto' },
          { field: 'Valor Final', title: 'Valor Final' },
          { field: 'Nome da Equipe', title: 'Nome da Equipe' },
          { field: 'Nome', title: 'Nome' },
          { field: 'Sobrenome', title: 'Sobrenome' },
          { field: 'CPF', title: 'CPF' },
          { field: 'Data Nascimento', title: 'Data Nascimento' },
          { field: 'Sexo', title: 'Sexo' },
          { field: 'Telefone', title: 'Telefone' },
          { field: 'Email', title: 'Email' },
          { field: 'Contato Emergência', title: 'Contato Emergência' },
          { field: 'Telefone Contato Emergência', title: 'Telefone Contato Emergência' }
        ],
        delimiter: {
          field: ',', // Delimitador de campos
          wrap: '"', // Envolve valores em aspas
          eol: '\n' // Fim de linha
        },
        emptyFieldValue: '', // Substitui null/undefined por string vazia
        excelBOM: true, // Adiciona BOM para compatibilidade com Excel
        preventCsvInjection: true, // Previne injeção de CSV
        useLocaleFormat: true, // Usa formato local para valores (ex.: datas)
        prependHeader: true, // Inclui cabeçalho no CSV
        trimFieldValues: false, // Não remove espaços dos valores
        trimHeaderFields: false // Não remove espaços dos cabeçalhos
      };

      // Converter JSON para CSV
      const csv = await json2csv(csvData, csvOptions);

      const now = new Date();

      const pad = (n: number) => n.toString().padStart(2, '0');
      
      const filename = `pedidos-${pad(now.getDate())}-${pad(now.getMonth() + 1)}-${now.getFullYear()}-${pad(now.getHours())}-${pad(now.getMinutes())}.csv`;
      
      // Configurar cabeçalhos para download
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      
      // Enviar o CSV
      res.status(200).send(csv);
      

    } catch (err) {
      next(err);
    }
  }
);

export default router;