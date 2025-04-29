import express, { Request, Response, NextFunction } from 'express';
import createError from 'http-errors';
import db from '../database/db';
import { checkAuth } from '../middlewares/checkAuth';
import { body } from 'express-validator';

const router = express.Router();

const sanitizeOrderData = [
  // Sanitização do ID do evento
  body('eventId')
    .isInt()
    .withMessage('ID do evento deve ser um número inteiro.')
    .toInt(),

  // Sanitização do ID da variação
  body('variationId')
    .isInt()
    .withMessage('ID da variação deve ser um número inteiro.')
    .toInt(),

  // Sanitização do array de IDs dos addons
  body('addonIds')
    .optional()
    .isArray()
    .withMessage('AddonIds devem ser um array.')
    .custom((value) => {
      if (value && value.some((addonId: any) => !Number.isInteger(addonId))) {
        throw new Error('Todos os addonIds devem ser números inteiros.');
      }
      return true;
    }),
];

function queryAsync(sql: string, params: any[] = []): Promise<any> {
  return new Promise((resolve, reject) => {
    db.query(sql, params, (err, results) => {
      if (err) return reject(err);
      resolve(results);
    });
  });
}

router.post('/neworder/', checkAuth, sanitizeOrderData, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { eventId, variationId, addonIds, coupon, contactId } = req.body;
    const userId = (req as any).user.id;

    // // Verifica se o contato é válido
    // const contactResult = await queryAsync('SELECT * FROM contacts WHERE user_id = ? AND id = ? AND first_name IS NOT NULL AND last_name IS NOT NULL AND cpf IS NOT NULL AND birth_date IS NOT NULL AND gender IS NOT NULL AND phone IS NOT NULL AND email IS NOT NULL AND emergency_contact_name IS NOT NULL AND emergency_contact_phone IS NOT NULL', [userId, contactId]);

    // if (contactResult.length === 0) {
    //   throw createError(400, 'Contato não existe ou nao pertence ao usuario atual.');
    // }

    // const contact = contactResult[0];

    let contact: any;
    let missingFields: string[] = [];
    
    if (contactId) {
      const contactResult = await queryAsync(`
        SELECT * FROM contacts
        WHERE user_id = ? AND id = ?
      `, [userId, contactId]);
    
      if (contactResult.length === 0) {
        throw createError(400, 'Contato não existe ou não pertence ao usuário atual.');
      }
    
      contact = contactResult[0];
    
      // Verificando quais campos estão faltando
      if (!contact.first_name) missingFields.push('nome');
      if (!contact.last_name) missingFields.push('sobrenome');
      if (!contact.cpf) missingFields.push('cpf');
      if (!contact.birth_date) missingFields.push('data nascimento');
      if (!contact.gender) missingFields.push('sexo');
      if (!contact.phone) missingFields.push('celular');
      if (!contact.email) missingFields.push('email');
      if (!contact.emergency_contact_name) missingFields.push('nome contato emergencia');
      if (!contact.emergency_contact_phone) missingFields.push('celular contato emergencia');
    
      if (missingFields.length > 0) {
        throw createError(400, `Para fazer a sua inscrição prencha esses dados: ${missingFields.join(', ')}`);
      }
    } else {
      const userResult = await queryAsync(`
        SELECT * FROM users
        WHERE id = ?
      `, [userId]);
    
      if (userResult.length === 0) {
        throw createError(400, 'Dados do contato estão incompletos. prencha dados para continuar.');
      }
    
      const user = userResult[0];
    
      // Emula os campos esperados de um contato
      contact = {
        ...user,
        emergency_contact_name: user.emergency_contact_name || null,
        emergency_contact_phone: user.emergency_contact_phone || null,
      };
    
      // Verificando quais campos estão faltando no usuário
      if (!contact.first_name) missingFields.push('nome');
      if (!contact.last_name) missingFields.push('sobrenome');
      if (!contact.cpf) missingFields.push('cpf');
      if (!contact.birth_date) missingFields.push('data nascimento');
      if (!contact.gender) missingFields.push('sexo');
      if (!contact.phone) missingFields.push('celular');
      if (!contact.email) missingFields.push('email');
      if (!contact.emergency_contact_name) missingFields.push('nome contato emergencia');
      if (!contact.emergency_contact_phone) missingFields.push('celular contato emergencia');
    
      if (missingFields.length > 0) {
        throw createError(400, `Para fazer a sua inscrição prencha esses dados: ${missingFields.join(', ')}`);
      }
    
      // Verificando a obrigatoriedade das informações de contato de emergência
      if (!contact.emergency_contact_name || !contact.emergency_contact_phone) {
        throw createError(400, 'Informações de contato de emergência são obrigatórias.');
      }
    }
    
    

    // Calcular idade
    const birthDate = new Date(contact.birth_date);
    const age = new Date().getFullYear() - birthDate.getFullYear();
    const isSenior = age > 60;

    const eventResult = await queryAsync('SELECT * FROM events WHERE id = ? AND status = "publicado"', [eventId]);
    if (eventResult.length === 0) throw createError(404, 'Evento não encontrado ou indisponível.');
    const event = eventResult[0];

    const countResult = await queryAsync('SELECT COUNT(*) AS total FROM orders WHERE event_id = ? AND status IN ("on-hold", "pago")', [eventId]);
    if (event.maximum_capacity !== null && countResult[0].total >= event.maximum_capacity) {
      throw createError(400, 'Capacidade máxima do evento atingida.');
    }

    const variationResult = await queryAsync('SELECT * FROM variations WHERE id = ? AND event_id = ?', [variationId, eventId]);
    if (variationResult.length === 0) throw createError(404, 'Variação não encontrada.');
    const variation = variationResult[0];

    if (variation.tickets_available !== null && variation.tickets_available <= 0) {
      throw createError(400, 'Ingressos esgotados para esta variação.');
    }

    let totalAddonPrice = 0;
    let validAddons: number[] = [];

    // Processando múltiplos addons
    if (addonIds && addonIds.length > 0) {
      for (const addonId of addonIds) {
        const addonResult = await queryAsync('SELECT * FROM addons WHERE id = ? AND variation_id = ?', [addonId, variationId]);
        if (addonResult.length === 0) throw createError(400, `Addon ${addonId} inválido para esta variação.`);
        const addon = addonResult[0];

        if (addon.quantity_available !== null && addon.quantity_available <= 0) {
          throw createError(400, `Addon ${addonId} esgotado.`);
        }

        totalAddonPrice += parseFloat(addon.price);
        validAddons.push(addon.id);
      }
    }

    let totalValue = (parseFloat(variation.price) + totalAddonPrice).toFixed(2);
    let discountAmount = 0;
    let couponUsed: any = null;

    // Se o participante tem mais de 60 anos, aplicar desconto de 50% na variação
    if (isSenior) {
      discountAmount = parseFloat(variation.price) * 0.50;  // Desconto de 50% na variação
      totalValue = (parseFloat(variation.price) + totalAddonPrice - discountAmount).toFixed(2);  // Atualizar total considerando o desconto
    
      couponUsed = {
        code: '60MAIS',  // Marca que o desconto foi dado por idade
        discount: '50',
        type: 'percentage',
        description: 'Desconto aplicado automaticamente para maiores de 60 anos.',  // Uma descrição opcional
      };
    } else if (coupon) {
      const couponResult = await queryAsync(
        'SELECT * FROM coupons WHERE code = ? AND status = TRUE AND expiration_date >= NOW() AND (usage_limit IS NULL OR usage_count < usage_limit)',
        [coupon]
      );
      if (couponResult.length === 0) throw createError(400, 'Cupom inválido ou indisponível.');
      const validCoupon = couponResult[0];
    
      if (validCoupon.event_id !== event.id) throw createError(400, 'Cupom não é válido para este evento.');
      if (validCoupon.usage_limit !== null && validCoupon.usage_count >= validCoupon.usage_limit) {
        throw createError(400, 'Limite de uso do cupom atingido.');
      }

      // Se o participante tem mais de 60 anos, não pode aplicar outro cupom de 50% ou maior
      if (isSenior && validCoupon.discount_type === 'percentage' && parseFloat(validCoupon.discount_value) >= 50) {
        throw createError(400, 'Você já tem 50% de desconto devido à sua idade. Remova o cupom de desconto para continuar.');
      }

      // Aplicar o cupom somente na variação
      if (validCoupon.discount_type === 'percentage') {
        discountAmount += parseFloat(variation.price) * (parseFloat(validCoupon.discount_value) / 100);
      } else if (validCoupon.discount_type === 'fixed') {
        discountAmount += parseFloat(validCoupon.discount_value);
      }

      discountAmount = Math.min(discountAmount, parseFloat(variation.price)); // Limitar o desconto ao valor da variação
      couponUsed = {
        code: validCoupon.code,
        discount: validCoupon.discount_value,
        type: validCoupon.discount_type,
      };

      await queryAsync('UPDATE coupons SET usage_count = usage_count + 1 WHERE id = ?', [validCoupon.id]);
    }

    const finalTotal = (parseFloat(totalValue) - discountAmount).toFixed(2);
    const reservationExpiry = new Date();

    // Zera segundos e milissegundos antes de adicionar o tempo
    reservationExpiry.setSeconds(0);
    reservationExpiry.setMilliseconds(0);
    
    // Tempo Para Produto Voltar se o pedido nao for marcado como pago Adiciona 15 minutos
    reservationExpiry.setMinutes(reservationExpiry.getMinutes() + 15);
    
    // Ajusta para UTC-3 (atenção: só faça isso se tiver certeza de que o servidor está em UTC)
    reservationExpiry.setHours(reservationExpiry.getHours() - 3);
    
    

    // Inserir o pedido
    const insertResult = await queryAsync(
      'INSERT INTO orders (user_id, event_id, variation_id, partial_value, total_value, final_value, discount, addons, discounts_applied, contact_id, status, reservation_expiry) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [
        userId,
        eventId,
        variationId,
        parseFloat(variation.price),
        totalValue,
        finalTotal,
        discountAmount.toFixed(2),
        JSON.stringify(validAddons),
        JSON.stringify(couponUsed || null),
        contactId,  // Usando o contactId do contato
        'on-hold',
        reservationExpiry.toISOString().slice(0, 19).replace('T', ' ')
      ]
    );

    // Adicionar dados do participante (sendo user ou contact) na tabela order_meta
    const orderMetaInsertResult = await queryAsync(
      'INSERT INTO order_meta (order_id, first_name, last_name, cpf, birth_date, gender, phone, email, emergency_contact_name, emergency_contact_phone) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [
        insertResult.insertId,  // O ID do pedido recém-criado
        contact.first_name,
        contact.last_name,
        contact.cpf,
        contact.birth_date,
        contact.gender,
        contact.phone,
        contact.email,
        contact.emergency_contact_name,
        contact.emergency_contact_phone
      ]
    );

    console.log(`Dados do participante inseridos na tabela order_meta com sucesso. ID do pedido: ${insertResult.insertId}`);


    console.log(`Pedido criado com sucesso! ID: ${insertResult.insertId}, Evento ID: ${eventId}, Variação ID: ${variationId}, Total: ${finalTotal}, Status: on-hold`);

    // Após o pedido ser inserido, adiciona a nota de sistema
    await queryAsync(
      'INSERT INTO order_notes (order_id, description, type) VALUES (?, ?, ?)',
      [insertResult.insertId, 'Pedido criado e aguardando pagamento.', 'system']
    );

    // Reduzir quantidade de variation
    await queryAsync('UPDATE variations SET tickets_available = tickets_available - 1 WHERE id = ?', [variationId]);

    // Reduzir quantidade de addons
    for (const addonId of validAddons) {
      await queryAsync('UPDATE addons SET quantity_available = quantity_available - 1 WHERE id = ?', [addonId]);
    }

    //comentei para usarmos um script js com cron do linux para a cada 1 minuto voltar o estoque dos pedidos que nao foram pagos em 15 minutos desde que foi feito o pedido
    // // Agendar reversão do estoque caso o pedido não seja pago
    // setTimeout(async () => {
    //   const orderResult = await queryAsync('SELECT status, variation_id, addons FROM orders WHERE id = ?', [insertResult.insertId]);

    //   if (orderResult.length > 0) {
    //     const order = orderResult[0];

    //     if (order.status === 'on-hold') {
    //       const variationId = order.variation_id;
    //       const addons = JSON.parse(order.addons);

    //       console.log(`Voltando estoque do pedido ID: ${insertResult.insertId}. O pedido está "on-hold", revertendo o estoque...`);

    //       await queryAsync('UPDATE variations SET tickets_available = tickets_available + 1 WHERE id = ?', [variationId]);

    //       for (const addonId of addons) {
    //         await queryAsync('UPDATE addons SET quantity_available = quantity_available + 1 WHERE id = ?', [addonId]);
    //       }

    //       console.log(`Estoque de variação e addons revertido para o pedido ID: ${insertResult.insertId}`);
    //     } else if (order.status === 'paid') {
    //       console.log(`Pedido ID: ${insertResult.insertId} foi pago. Não é necessário voltar o estoque.`);
    //     } else if (order.status === 'cancelled') {
    //       console.log(`Pedido ID: ${insertResult.insertId} está cancelado. Estoque já deve ter sido revertido anteriormente ou não precisa de ação.`);
    //     } else {
    //       console.warn(`Pedido ID: ${insertResult.insertId} está com status desconhecido: ${order.status}`);
    //     }
    //   }
    // }, reservationExpiry.getTime() - Date.now());    

    res.status(201).json({
      message: 'Inscrição realizada com sucesso!',
      orderId: insertResult.insertId,
      variation,
      addons: validAddons,
      contactId: contact,  // Dados do participante
      coupon: couponUsed,
      totalValue,
      discount: discountAmount.toFixed(2),
      finalValue: finalTotal,
    });
  } catch (err) {
    next(err);
  }
});


export default router;
