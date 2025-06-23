import express, { Request, Response, NextFunction } from 'express';
import createError from 'http-errors';
import db from '../database/db';
import { checkAuth } from '../middlewares/checkAuth';
import { body } from 'express-validator';
import { v4 as uuidv4 } from 'uuid';

const router = express.Router();

// Função para consulta assíncrona ao banco de dados
function queryAsync(sql: string, params: any[] = []): Promise<any> {
  return new Promise((resolve, reject) => {
    db.query(sql, params, (err, results) => {
      if (err) reject(err);
      else resolve(results);
    });
  });
}

const sanitizeOrderData = [
  body('eventId').isInt().toInt(),
  body('variationId').isInt().toInt(),
  body('quantity').isInt().toInt(),
  body('addonIds')
    .optional()
    .isArray()
    .custom((value) => {
      if (value.some((id: any) => !Number.isInteger(id))) {
        throw new Error('Todos os addonIds devem ser inteiros.');
      }
      return true;
    }),
  body('coupon').optional().isString()
];

// Função de simulação de pagamento (substitua com lógica real)
async function processPayment(cartHash: string): Promise<boolean> {
  // Simulação para ambiente de teste: pagamento sempre aprovado
  return true;
}

// Função para atualizar o estoque após remoção de um carrinho
async function updateStock(variationId: number, addonIds: number[], quantity: number) {
  await queryAsync('UPDATE variations SET tickets_available = tickets_available + ? WHERE id = ?', [quantity, variationId]);
  for (const addonId of addonIds) {
    await queryAsync('UPDATE addons SET quantity_available = quantity_available + 1 WHERE id = ?', [addonId]);
  }
}

// Função para aplicar um cupom, se houver
async function applyCoupon(code: string) {
  const result = await queryAsync('SELECT * FROM coupons WHERE code = ?', [code]);
  if (result.length === 0) throw createError(400, 'Cupom inválido.');
  return result[0].discount_value;
}

router.post('/newcart/', checkAuth, sanitizeOrderData, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { eventId, variationId, quantity, addonIds = [], coupon, contactId } = req.body;
    const userId = (req as any).user.id;
    const cartHash = uuidv4();

    // Verificar se o usuário já tem um carrinho ativo
    const existingCart = await queryAsync('SELECT * FROM carts WHERE user_id = ? AND status = 1', [userId]);
    if (existingCart.length > 0) {
      throw createError(400, 'Você já tem um carrinho ativo. Não é possível criar outro.');
    }

    // Verificar variação
    const variationResult = await queryAsync('SELECT * FROM variations WHERE id = ? AND event_id = ?', [variationId, eventId]);
    if (variationResult.length === 0) throw createError(404, 'Variação não encontrada.');
    if (variationResult[0].tickets_available < quantity) throw createError(400, 'Ingressos insuficientes.');

    // Verificar addons
    let totalAddonPrice = 0;
    let validAddons: number[] = [];
    if (addonIds.length > 0) {
      for (const addonId of addonIds) {
        const addon = await queryAsync('SELECT * FROM addons WHERE id = ?', [addonId]);
        if (!addon.length || addon[0].quantity_available < 1) throw createError(400, 'Addon inválido ou esgotado.');
        totalAddonPrice += parseFloat(addon[0].price);
        validAddons.push(addon[0].id);
      }
    }

    // Obter dados do usuário
    const userResult = await queryAsync('SELECT * FROM users WHERE id = ?', [userId]);
    if (!userResult.length) throw createError(404, 'Usuário não encontrado.');
    const user = userResult[0];

    // Calcular o desconto
    let discountsApplied: any = {
      code: 'NÃO APLICADO',
      discount: '0',
      type: 'percentage',
      description: 'Nenhum desconto aplicado.'
    };
    let discountValue = 0;
    let discountInReais = 0;

    // Lógica de cálculo de desconto
    const getAge = (birthDate: Date) => {
      const today = new Date();
      let age = today.getFullYear() - birthDate.getFullYear();
      const hasBirthdayPassed = (today.getMonth() > birthDate.getMonth()) || 
                                (today.getMonth() === birthDate.getMonth() && today.getDate() >= birthDate.getDate());
      if (!hasBirthdayPassed) {
        age--;
      }
      return age;
    };

    let isIdoso = false;

    if (contactId) {
      // Se contactId for fornecido, buscar o contato
      const contactResult = await queryAsync('SELECT * FROM contacts WHERE id = ? AND user_id = ?', [contactId, userId]);
      if (!contactResult.length) throw createError(400, 'Contato inválido.');
      
      const contact = contactResult[0];
      if (contact.birth_date) {
        const age = getAge(new Date(contact.birth_date));
        if (age >= 60) {
          isIdoso = true;
          discountsApplied = {
            code: '60MAIS',
            discount: '50',
            type: 'percentage',
            description: 'Desconto aplicado automaticamente para maiores de 60 anos (contato).'
          };
          discountValue = 0.5; // 50% de desconto
        }
      }
    } else {
      // Caso contrário, verificar o próprio usuário
      if (user.birth_date) {
        const age = getAge(new Date(user.birth_date));
        if (age >= 60) {
          isIdoso = true;
          discountsApplied = {
            code: '60MAIS',
            discount: '50',
            type: 'percentage',
            description: 'Desconto aplicado automaticamente para maiores de 60 anos (usuário).'
          };
          discountValue = 0.5; // 50% de desconto
        }
      }
    }

    // Calcular o valor do ingresso e addons
    const partialValue = parseFloat(variationResult[0].price) * quantity;
    const totalValue = partialValue + totalAddonPrice;
    let discountAmountIdoso = isIdoso ? partialValue * discountValue : 0;

    // Verificar se o usuário aplicou um cupom
    if (coupon) {
      const couponResult = await queryAsync('SELECT * FROM coupons WHERE code = ?', [coupon]);
      if (couponResult.length === 0) throw createError(400, 'Cupom inválido.');
      
      const couponData = couponResult[0];
      let couponDiscountAmount = 0;
      
      // Calcular o valor do desconto do cupom
      if (couponData.discount_type === 'percentage') {
        couponDiscountAmount = (partialValue * (couponData.discount_value / 100)); // Desconto percentual
      } else if (couponData.discount_type === 'fixed') {
        couponDiscountAmount = couponData.discount_value; // Desconto fixo em reais
      }

      // Garantir que os valores sejam numéricos
      couponDiscountAmount = parseFloat(couponDiscountAmount.toString());
      discountAmountIdoso = parseFloat(discountAmountIdoso.toString());

      // Comparar os descontos
      if (couponDiscountAmount > discountAmountIdoso) {
        discountsApplied = {
          code: couponData.code,
          discount: couponData.discount_value.toString(),
          type: couponData.discount_type,
          description: 'Desconto aplicado através de cupom.'
        };
        discountInReais = couponDiscountAmount;
      } else {
        discountInReais = discountAmountIdoso;
      }
    } else {
      discountInReais = discountAmountIdoso; // Caso não tenha cupom, aplicar o desconto de idoso
    }

    // Garantir que discountInReais seja numérico e formatação para 2 casas decimais
    discountInReais = parseFloat(discountInReais.toString());

    // Calcular o valor final
    const finalValue = totalValue - discountInReais;

    // Atualizar estoque
    await queryAsync('UPDATE variations SET tickets_available = tickets_available - ? WHERE id = ?', [quantity, variationId]);
    for (const addonId of addonIds) {
      await queryAsync('UPDATE addons SET quantity_available = quantity_available - 1 WHERE id = ?', [addonId]);
    }

    // Inserir no carrinho
    await queryAsync(
      'INSERT INTO carts (user_id, cart_hash, event_id, variation_id, quantity, addon_ids, discount_value, status, partial_value, total_value, final_value, discounts_applied) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [
        userId,
        cartHash,
        eventId,
        variationId,
        quantity,
        JSON.stringify(validAddons),
        discountInReais.toFixed(2), // Garantir que discountInReais seja tratado corretamente como número
        1,
        partialValue.toFixed(2),
        totalValue.toFixed(2),
        finalValue.toFixed(2),
        JSON.stringify(discountsApplied)
      ]
    );

    res.status(201).json({
      message: 'Carrinho criado com sucesso!',
      cartHash,
      discountApplied: discountsApplied,
      discountAmount: discountInReais.toFixed(2), // Garantir que discountInReais seja tratado corretamente como número
      finalValue: finalValue.toFixed(2)
    });
  } catch (err) {
    next(err);
  }
});

// Rota para atualizar um carrinho com cartHash na URL
router.put('/updatecart/:cartHash', checkAuth, sanitizeOrderData, async (req: Request, res: Response, next: NextFunction) => {
  const { cartHash } = req.params;
  const { variationId, quantity, addonIds = [], coupon, contactId } = req.body;
  const userId = (req as any).user.id;

  try {
    // Verificar se o carrinho existe
    const cartResult = await queryAsync(
      'SELECT * FROM carts WHERE user_id = ? AND cart_hash = ?',
      [userId, cartHash]
    );

    if (!cartResult.length) {
      return next(createError(404, 'Carrinho não encontrado.'));
    }

    const oldCart = cartResult[0];

    // Reverter estoque anterior
    await updateStock(oldCart.variation_id, JSON.parse(oldCart.addon_ids || '[]'), oldCart.quantity);

    // Validar nova variação e addons
    const variationResult = await queryAsync('SELECT * FROM variations WHERE id = ?', [variationId]);
    if (!variationResult.length || variationResult[0].tickets_available < quantity) {
      throw createError(400, 'Variação inválida ou sem estoque.');
    }

    for (const addonId of addonIds) {
      const addon = await queryAsync('SELECT * FROM addons WHERE id = ?', [addonId]);
      if (!addon.length || addon[0].quantity_available < 1) throw createError(400, 'Addon inválido.');
    }

    // Lógica de desconto (idoso ou cupom)
    let discountsApplied = {
      code: 'NÃO APLICADO',
      discount: '0',
      type: 'percentage',
      description: 'Nenhum desconto aplicado.'
    };
    let discountValue = 0;
    let discountInReais = 0;

    let birthDateToCheck: Date | null = null;

    if (contactId) {
      const contactResult = await queryAsync('SELECT * FROM contacts WHERE id = ? AND user_id = ?', [contactId, userId]);
      if (!contactResult.length) throw createError(403, 'Contato inválido ou não pertence ao usuário.');
      if (contactResult[0].birth_date) {
        birthDateToCheck = new Date(contactResult[0].birth_date);
      }
    } else {
      const userResult = await queryAsync('SELECT * FROM users WHERE id = ?', [userId]);
      if (!userResult.length) throw createError(404, 'Usuário não encontrado.');
      if (userResult[0].birth_date) {
        birthDateToCheck = new Date(userResult[0].birth_date);
      }
    }

    if (birthDateToCheck) {
      const today = new Date();
      let age = today.getFullYear() - birthDateToCheck.getFullYear();
      const hasBirthdayPassed = (today.getMonth() > birthDateToCheck.getMonth()) || 
                                (today.getMonth() === birthDateToCheck.getMonth() && today.getDate() >= birthDateToCheck.getDate());
      if (!hasBirthdayPassed) age--;

      if (age >= 60) {
        discountsApplied = {
          code: '60MAIS',
          discount: '50',
          type: 'percentage',
          description: 'Desconto automático para maiores de 60 anos.'
        };
        discountValue = 0.5;
      }
    }

    const partialValue = parseFloat(variationResult[0].price) * quantity;
    const totalAddonPrice = await addonIds.reduce(
      async (accPromise: Promise<number>, addonId: number) => {
        const acc = await accPromise;
        const addon = await queryAsync('SELECT price FROM addons WHERE id = ?', [addonId]);
        return acc + parseFloat(addon[0].price);
      },
      Promise.resolve(0)
    );
    

    const totalValue = partialValue + totalAddonPrice;
    let discountAmountIdoso = discountValue > 0 ? partialValue * discountValue : 0;

    // Aplicar cupom, se existir, e comparar com desconto de idoso
    if (coupon) {
      const couponResult = await queryAsync('SELECT * FROM coupons WHERE code = ?', [coupon]);
      if (!couponResult.length) throw createError(400, 'Cupom inválido.');
    
      const couponData = couponResult[0];
      let couponDiscountAmount = 0;
    
      if (couponData.discount_type === 'percentage') {
        couponDiscountAmount = partialValue * (couponData.discount_value / 100);
      } else if (couponData.discount_type === 'fixed') {
        couponDiscountAmount = couponData.discount_value;
      }
    
      if (couponDiscountAmount > discountAmountIdoso) {
        discountsApplied = {
          code: couponData.code,
          discount: couponData.discount_value.toString(),
          type: couponData.discount_type,
          description: 'Desconto aplicado através de cupom.'
        };
        discountInReais = couponDiscountAmount;
        discountValue = couponData.discount_type === 'percentage'
          ? couponData.discount_value / 100
          : 0; // em caso de valor fixo, usar 0 para percentual
      } else {
        // Aplica o de idoso (mantém o discountsApplied de antes)
        discountInReais = discountAmountIdoso;
        discountValue = 0.5; // ou o valor que tiver definido para idosos
      }
    } else {
      discountInReais = discountAmountIdoso;
    }
    

    discountInReais = parseFloat(discountInReais.toString());
    const finalValue = totalValue - discountInReais;

    // Atualizar o estoque com nova variação e addons
    await queryAsync('UPDATE variations SET tickets_available = tickets_available - ? WHERE id = ?', [quantity, variationId]);
    for (const addonId of addonIds) {
      await queryAsync('UPDATE addons SET quantity_available = quantity_available - 1 WHERE id = ?', [addonId]);
    }

    // Atualizar carrinho
    await queryAsync(
      'UPDATE carts SET variation_id = ?, quantity = ?, addon_ids = ?, discount_value = ?, partial_value = ?, total_value = ?, final_value = ?, discounts_applied = ? WHERE id = ?',
      [
        variationId,
        quantity,
        JSON.stringify(addonIds),
        discountInReais.toFixed(2),
        partialValue.toFixed(2),
        totalValue.toFixed(2),
        finalValue.toFixed(2),
        JSON.stringify(discountsApplied),
        oldCart.id
      ]
    );

    res.json({
      message: 'Carrinho atualizado com sucesso!',
      discountApplied: discountsApplied,
      discountAmount: discountInReais.toFixed(2),
      finalValue: finalValue.toFixed(2)
    });
  } catch (err) {
    next(err);
  }
});



// Rota para deletar um carrinho
router.delete(
  '/cart/:cartHash',
  checkAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    const { cartHash } = req.params;
    const userId = (req as any).user.id;

    try {
      const cartResult = await queryAsync(
        'SELECT * FROM carts WHERE user_id = ? AND cart_hash = ?',
        [userId, cartHash]
      );

      if (!cartResult.length) {
        return next(createError(404, 'Carrinho não encontrado.'));
      }

      const cart = cartResult[0];

      // Atualiza o estoque com os dados do carrinho
      await updateStock(
        cart.variation_id,
        JSON.parse(cart.addon_ids || '[]'),
        cart.quantity
      );

      await queryAsync('DELETE FROM carts WHERE id = ?', [cart.id]);

      res.status(200).json({ message: 'Carrinho removido com sucesso!' });
    } catch (err) {
      next(err);
    }
  }
);


// Rota para consultar todos os carrinhos de um usuário
router.get('/mycarts', checkAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = (req as any).user.id;
    const carts = await queryAsync('SELECT * FROM carts WHERE user_id = ? ORDER BY created_at DESC', [userId]);
    res.json(carts);
  } catch (err) {
    next(err);
  }
});

// Rota para consultar um carrinho específico
router.get('/cart/:cartHash', checkAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = (req as any).user.id;
    const { cartHash } = req.params;

    const result = await queryAsync('SELECT * FROM carts WHERE user_id = ? AND cart_hash = ?', [userId, cartHash]);
    if (!result.length) throw createError(404, 'Carrinho não encontrado.');

    res.json(result[0]);
  } catch (err) {
    next(err);
  }
});

router.post('/checkout/', checkAuth, sanitizeOrderData, async (req: Request, res: Response, next: NextFunction): Promise<any> => {
  try {
    const { cartHash, contactId } = req.body;
    const userId = (req as any).user.id;

    // Verifica se o carrinho existe
    const cartResult = await queryAsync(
      'SELECT * FROM carts WHERE user_id = ? AND cart_hash = ?',
      [userId, cartHash]
    );

    if (!cartResult.length) {
      console.error(`[CHECKOUT ERROR] Carrinho não encontrado - User: ${userId}, CartHash: ${cartHash}`);
      throw createError(404, 'Carrinho não encontrado.');
    }
    if (!cartResult[0].status) {
      console.error(`[CHECKOUT ERROR] Carrinho inativo - CartID: ${cartResult[0].id}, Status: ${cartResult[0].status}`);
      throw createError(400, 'Carrinho não está ativo.');
    }

    // Obtém os dados do contato ou do usuário
    let contact: any;
    if (contactId) {
      const contactResult = await queryAsync(
        'SELECT * FROM contacts WHERE user_id = ? AND id = ?',
        [userId, contactId]
      );
      if (!contactResult.length) {
        console.error(`[CHECKOUT ERROR] Contato não encontrado - User: ${userId}, ContactID: ${contactId}`);
        throw createError(400, 'Contato não encontrado ou não pertence ao usuário.');
      }
      contact = contactResult[0];
    } else {
      const userResult = await queryAsync('SELECT * FROM users WHERE id = ?', [userId]);
      if (!userResult.length) {
        console.error(`[CHECKOUT ERROR] Usuário não encontrado - UserID: ${userId}`);
        throw createError(400, 'Usuário não encontrado.');
      }
      contact = userResult[0];
    }

    // Verifica se todos os campos obrigatórios estão preenchidos
    const missingFields = [];
    if (!contact.first_name) missingFields.push('nome');
    if (!contact.last_name) missingFields.push('sobrenome');
    if (!contact.cpf) missingFields.push('cpf');
    if (!contact.birth_date) missingFields.push('data nascimento');
    if (!contact.gender) missingFields.push('sexo');
    if (!contact.phone) missingFields.push('celular');
    if (!contact.email) missingFields.push('email');
    if (!contact.emergency_contact_name) missingFields.push('nome contato emergência');
    if (!contact.emergency_contact_phone) missingFields.push('celular contato emergência');

    if (missingFields.length > 0) {
      console.error(`[CHECKOUT ERROR] Campos obrigatórios faltando - User: ${userId}, Campos: ${missingFields.join(', ')}`);
      throw createError(400, `Os seguintes campos são obrigatórios para criar o pedido: ${missingFields.join(', ')}`);
    }

    // Processa o pagamento
    const paymentApproved = await processPayment(cartHash);
    if (!paymentApproved) {
      console.error(`[CHECKOUT ERROR] Pagamento não aprovado - CartHash: ${cartHash}`);
      return res.status(400).json({ message: 'Pagamento não aprovado. Tente novamente.' });
    }

    // Expira o carrinho
    await queryAsync('UPDATE carts SET status = ? WHERE cart_hash = ?', [0, cartHash]);

    const cartDetails = await queryAsync('SELECT * FROM carts WHERE cart_hash = ?', [cartHash]);
    if (!cartDetails.length) {
      console.error(`[CHECKOUT ERROR] Carrinho não encontrado após pagamento - CartHash: ${cartHash}`);
      throw createError(404, 'Carrinho não encontrado para criar o pedido.');
    }

    const cart = cartDetails[0];
    const {
      event_id,
      variation_id,
      quantity,
      addon_ids,
      discount_value = 0,
      total_value: cartTotalValue,
      discounts_applied
    } = cart;

    let discountsApplied = {};
    if (discounts_applied) {
      try {
        discountsApplied = JSON.parse(discounts_applied);
      } catch (e) {
        console.error(`[CHECKOUT WARNING] Erro ao converter discounts_applied - CartID: ${cart.id}`, e);
      }
    }

    let totalAddonPrice = 0;
    let validAddons: number[] = [];
    if (addon_ids && addon_ids.length > 0) {
      for (const addonId of JSON.parse(addon_ids)) {
        const addonResult = await queryAsync('SELECT * FROM addons WHERE id = ?', [addonId]);
        if (!addonResult.length) {
          console.error(`[CHECKOUT ERROR] Addon inválido - AddonID: ${addonId}, CartID: ${cart.id}`);
          throw createError(400, `Addon ${addonId} inválido.`);
        }
        const addon = addonResult[0];
        totalAddonPrice += parseFloat(addon.price);
        validAddons.push(addon.id);
      }
    }

    const totalValue = parseFloat(cartTotalValue) + totalAddonPrice;
    const finalTotal = totalValue - parseFloat(discount_value);

    // Cria o pedido
    const orderInsertResult = await queryAsync(
      `INSERT INTO orders (
        user_id,
        contact_id,
        event_id,
        variation_id,
        addons,
        partial_value,
        total_value,
        discount,
        final_value,
        discounts_applied,
        status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        cart.user_id,
        contact?.id || null,
        cart.event_id,
        cart.variation_id,
        cart.addon_ids,
        cart.partial_value,
        cart.total_value,
        cart.discount_value,
        cart.final_value,
        cart.discounts_applied,
        'paid'
      ]
    );

    console.log(`[CHECKOUT SUCCESS] Pedido criado - OrderID: ${orderInsertResult.insertId}, UserID: ${userId}, CartID: ${cart.id}`);

    // Nota de sistema
    await queryAsync(
      'INSERT INTO order_notes (order_id, description, type) VALUES (?, ?, ?)',
      [orderInsertResult.insertId, 'Pedido criado e pago com sucesso.', 'system']
    );

    // Insere dados adicionais no order_meta
    await queryAsync(
      `INSERT INTO order_meta (
        order_id, first_name, last_name, cpf, birth_date, gender,
        phone, email, emergency_contact_name, emergency_contact_phone
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        orderInsertResult.insertId,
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

    // Deleta o carrinho após a criação do pedido
    await queryAsync('DELETE FROM carts WHERE cart_hash = ?', [cartHash]);

    return res.json({
      message: 'Pagamento aprovado e pedido criado com sucesso!',
      orderId: orderInsertResult.insertId,
      finalTotal,
      participantData: contact,
      addons: validAddons,
      discountsApplied: discountsApplied || 'Nenhum desconto aplicado'
    });

  } catch (err) {
    console.error('[CHECKOUT ERROR] Erro no processo de checkout:', {
      body: req.body,
      user: (req as any).user
    });
    next(err);
  }
});


export default router;
