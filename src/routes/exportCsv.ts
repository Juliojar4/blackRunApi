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
  order_created_at: Date;
  order_status: string;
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
  variation_title: string;
  addons: string;
  addons_names: string | null;
}

// Rota para exportar pedidos confirmados em CSV
router.get(
  '/export-orders',
  checkAuth, // Reativado o middleware de autenticação
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { eventId, variationId, all, giftsQuantity } = req.query;
      const userId = req.user?.id;
      const userRole = req.user?.role;

      // Verificar se o usuário está autenticado
      if (!userId) {
        throw createError(403, 'Usuário não autenticado');
      }

      if (!eventId) {
        throw createError(400, 'ID do evento é obrigatório');
      }

      // Verificar se o usuário é admin ou dono do evento
      if (userRole !== 'admin') {
        const [eventRows]: any = await db.promise().query(
          'SELECT owner_event FROM events WHERE id = ?',
          [eventId]
        );

        if (eventRows.length === 0) {
          throw createError(404, 'Evento não encontrado');
        }

        const event = eventRows[0];
        if (event.owner_event !== userId) {
          throw createError(
            403,
            'Usuario Sem Permissão. '
          );
        }
      }

let query = `
  SELECT 
    o.id AS order_id,
    o.user_id,
    o.created_at AS order_created_at,
    o.status AS order_status,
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
    om.emergency_contact_phone,
    v.title AS variation_title,
    o.addons,
    (
      SELECT GROUP_CONCAT(a.name SEPARATOR ', ')
      FROM addons a
      WHERE a.id IN (
        SELECT JSON_UNQUOTE(JSON_EXTRACT(o.addons, CONCAT('$[', idx, ']')))
        FROM (
          SELECT 0 AS idx UNION SELECT 1 UNION SELECT 2 UNION SELECT 3 UNION SELECT 4
          UNION SELECT 5 UNION SELECT 6 UNION SELECT 7 UNION SELECT 8 UNION SELECT 9
        ) AS indexes
        WHERE idx < JSON_LENGTH(o.addons)
      )
    ) AS addons_names
  FROM orders o
  LEFT JOIN order_meta om ON o.id = om.order_id
  LEFT JOIN variations v ON o.variation_id = v.id
  WHERE o.event_id = ?
`;

const params: (string | number)[] = [eventId as string];

// Filtro por status - removida a condição que forçava 'paid' quando giftsQuantity existe
if (all !== 'true') {
  query += " AND o.status = 'paid'";
}

if (variationId) {
  query += ' AND o.variation_id = ?';
  params.push(variationId as string);
}

// Ordenação sempre por order_id (não mais por created_at)
query += " ORDER BY o.id ASC";

// Função auxiliar para executar a query com tipagem correta
const executeQuery = async (): Promise<OrderRow[]> => {
  return new Promise((resolve, reject) => {
    db.query(query, params, (err, results: any) => {
      if (err) return reject(err);
      resolve(results as OrderRow[]);
    });
  });
};

let orders = await executeQuery();

if (orders.length === 0) {
  throw createError(
    404,
    all === 'true' 
      ? 'Nenhum pedido encontrado com os critérios especificados.'
      : 'Nenhum pedido pago encontrado com os critérios especificados.'
  );
}

// Adicionar informação de brindes se giftsQuantity foi fornecido
const giftsQty = giftsQuantity ? parseInt(giftsQuantity as string) : 0;
if (giftsQty > 0) {
  // Filtrar apenas pedidos pagos para os brindes
  const paidOrders = orders.filter(order => order.order_status === 'paid');
  const paidOrdersWithGifts = paidOrders.slice(0, giftsQty).map(order => ({
    ...order,
    hasGift: 'Sim'
  }));

  // Juntar com os demais pedidos
  orders = orders.map(order => {
    const giftOrder = paidOrdersWithGifts.find(o => o.order_id === order.order_id);
    return giftOrder ? giftOrder : {...order, hasGift: ''};
  });
}

      // Mapear os dados para o formato desejado
      const csvData = orders.map((order) => {
        // Processamento seguro dos addons
        let addonsText = 'Nenhum';
        try {
          if (order.addons) {
            const parsedAddons = JSON.parse(order.addons);
            if (Array.isArray(parsedAddons)) {
              addonsText = parsedAddons
                .map((addon: any) => addon.name)
                .filter(name => name) // Remove valores vazios
                .join(', ');
            }
          }
        } catch (e) {
          console.error('Erro ao processar addons:', e);
          addonsText = 'Formato inválido';
        }

const csvItem: any = {
  'ID DO PEDIDO': order.order_id,
  'NOME COMPLETO': `${order.first_name ?? ''} ${order.last_name ?? ''}`.trim(),
  'DATA DE NASCIMENTO': order.birth_date
    ? new Date(order.birth_date).toLocaleDateString('pt-BR')
    : '',
  'SEXO': order.gender ?? '',
  'MODALIDADE': order.variation_title ?? '',
  'CPF': order.cpf ? `\u200B${order.cpf.padStart(11, '0')}` : '',
  'CELULAR': order.phone ?? '',
  'CAMISETAS': order.addons_names ?? 'Nenhum',
  'EQUIPE': order.team_name ?? '',
  'ID DO CLIENTE': order.user_id,
  'DATA CRIAÇÃO PEDIDO': order.order_created_at
    ? new Date(order.order_created_at).toLocaleDateString('pt-BR')
    : '',
  'STATUS DO PEDIDO':
    order.order_status === 'on-hold'
      ? 'Pendente'
      : order.order_status === 'paid'
      ? 'Pago'
      : order.order_status === 'cancelled'
      ? 'Cancelado'
      : order.order_status === 'refund'
      ? 'Reembolsado'
      : order.order_status,
  'DESCONTO': order.discount,
  'VALOR PAGO': order.final_value,
  'EMAIL': order.email ?? '',
  'CONTATO EMERGÊNCIA': order.emergency_contact_name ?? '',
  'TELEFONE CONTATO EMERGÊNCIA': order.emergency_contact_phone ?? '',
};

// Adicionar coluna de brindes se necessário
if (giftsQuantity) {
  csvItem['BRINDE'] = (order as any).hasGift || '';
}

return csvItem;
});

const fields = [
  { field: 'ID DO PEDIDO', title: 'ID DO PEDIDO' },
  { field: 'NOME COMPLETO', title: 'NOME COMPLETO' },
  { field: 'DATA DE NASCIMENTO', title: 'DATA DE NASCIMENTO' },
  { field: 'SEXO', title: 'SEXO' },
  { field: 'MODALIDADE', title: 'MODALIDADE' },
  { field: 'CPF', title: 'CPF' },
  { field: 'CELULAR', title: 'CELULAR' },
  { field: 'CAMISETAS', title: 'CAMISETAS' },
  { field: 'EQUIPE', title: 'EQUIPE' },
  ...(giftsQuantity ? [{ field: 'BRINDE', title: 'BRINDE' }] : []),
  { field: 'ID DO CLIENTE', title: 'ID DO CLIENTE' },
  { field: 'DATA CRIAÇÃO PEDIDO', title: 'DATA CRIAÇÃO PEDIDO' },
  { field: 'STATUS DO PEDIDO', title: 'STATUS DO PEDIDO' },
  { field: 'DESCONTO', title: 'DESCONTO' },
  { field: 'VALOR PAGO', title: 'VALOR PAGO' },
  { field: 'EMAIL', title: 'EMAIL' },
  { field: 'CONTATO EMERGÊNCIA', title: 'CONTATO EMERGÊNCIA' },
  { field: 'TELEFONE CONTATO EMERGÊNCIA', title: 'TELEFONE CONTATO EMERGÊNCIA' },
];

      // Adicionar campo de brindes se necessário
      if (giftsQuantity) {
        fields.push({ field: 'Brinde', title: 'Brinde' });
      }

      const csvOptions = {
        fields,
        delimiter: {
          field: ',',
          wrap: '"',
          eol: '\n',
        },
        emptyFieldValue: '',
        excelBOM: true,
        preventCsvInjection: true,
        useLocaleFormat: true,
        prependHeader: true,
        trimFieldValues: false,
        trimHeaderFields: false,
      };

      // Converter JSON para CSV
      const csv = await json2csv(csvData, csvOptions);

      const now = new Date();
      const pad = (n: number) => n.toString().padStart(2, '0');
      const filename = `Pedidos-${pad(now.getDate())}-${pad(now.getMonth() + 1)}-${now.getFullYear()}-${pad(
        now.getHours()
      )}-${pad(now.getMinutes())}${all === 'true' ? '-todos' : ''}${giftsQuantity ? '-brindes' : ''}.csv`;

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