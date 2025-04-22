import express, { Request, Response, NextFunction } from 'express';
import createError from 'http-errors';
import db from '../database/db';
import { QueryError } from 'mysql2';
import { checkAuth } from '../middlewares/checkAuth';
import { body } from 'express-validator';



const router = express.Router();

const sanitizeOrderData = [
  // Sanitização do ID do evento
  body('eventId')
    .optional()
    .isInt()
    .withMessage('ID do evento deve ser um número inteiro.')
    .toInt(),  // Sanitiza transformando em número inteiro

  // Sanitização do ID da variação
  body('variationId')
    .optional()
    .isInt()
    .withMessage('ID da variação deve ser um número inteiro.')
    .toInt(),  // Sanitiza transformando em número inteiro

  // Sanitização do ID do addon
  body('addonId')
    .optional()
    .isInt()
    .withMessage('ID do addon deve ser um número inteiro.')
    .toInt(),  // Sanitiza transformando em número inteiro

  // Sanitização das notas (string)
  body('notes')
    .optional()
    .isString()
    .withMessage('Notas devem ser uma string.')
    .trim() // Remove espaços extras antes e depois da string
    .escape(), // Escapa caracteres especiais (como <, >, &, etc.) para prevenir XSS
];


// Definir o tipo para o cupom
interface CouponUsed {
  code: string;
  discount: number;
}

// Rota para inscrição no evento
router.post(
  '/register/',
  checkAuth,
  sanitizeOrderData,
  async (req: Request, res: Response, next: NextFunction) => {
    const { eventId, variationId, addonId, coupon, notes } = req.body;
    const userId = (req as any).user.id;

    db.query(
      'SELECT * FROM events WHERE id = ? AND status = "publicado"',
      [eventId],
      (err: QueryError | null, eventResult: any[]) => {
        if (err) return next(createError(500, 'Erro ao verificar evento.'));
        if (eventResult.length === 0) return next(createError(404, 'Evento não encontrado ou indisponível.'));
        const event = eventResult[0];

        // Verifica se a capacidade máxima já foi atingida
        db.query(
          'SELECT COUNT(*) AS total FROM orders WHERE event_id = ? AND status IN ("on-hold", "pago")',
          [eventId],
          (countErr: QueryError | null, countResult: any[]) => {
            if (countErr) return next(createError(500, 'Erro ao verificar capacidade do evento.'));

            const totalInscricoes = countResult[0].total;
            if (event.maximum_capacity !== null && totalInscricoes >= event.maximum_capacity) {
              return next(createError(400, 'Capacidade máxima do evento atingida.'));
            }

            db.query(
              'SELECT * FROM variations WHERE id = ? AND event_id = ?',
              [variationId, eventId],
              (variationErr: QueryError | null, variationResult: any[]) => {
                if (variationErr) return next(createError(500, 'Erro ao verificar variação.'));
                if (variationResult.length === 0) return next(createError(404, 'Variação não encontrada.'));
                const variation = variationResult[0];

                // Verificar disponibilidade de ingressos
                if (variation.tickets_available !== null && variation.tickets_available <= 0) {
                  return next(createError(400, 'Ingressos esgotados para esta variação.'));
                }

                db.query(
                  'SELECT * FROM addons WHERE id = ? AND variation_id = ?',
                  [addonId, variationId],
                  (addonErr: QueryError | null, addonResult: any[]) => {
                    if (addonErr) return next(createError(500, 'Erro ao verificar addon.'));
                    if (addonResult.length === 0) return next(createError(400, 'Addon inválido para esta variação.'));
                    const addon = addonResult[0];

                    // Verificar disponibilidade do addon
                    if (addon.quantity_available !== null && addon.quantity_available <= 0) {
                      return next(createError(400, 'Addon esgotado.'));
                    }

                    const variationPrice = parseFloat(variation.price);
                    const addonPrice = parseFloat(addon.price);
                    const totalValue = (variationPrice + addonPrice).toFixed(2);

                    db.query(
                      'SELECT first_name, last_name, cpf, birth_date FROM users WHERE id = ?',
                      [userId],
                      (userErr: QueryError | null, userResult: any[]) => {
                        if (userErr) return next(createError(500, 'Erro ao recuperar usuário.'));
                        const user = userResult[0];
                        const userData = {
                          first_name: user.first_name,
                          last_name: user.last_name,
                          cpf: user.cpf,
                          birth_date: user.birth_date,
                        };

                        let discount = 0;
                        let couponUsed: CouponUsed | null = null;

                        const handleInsert = (finalTotal: string, discountAmount: string) => {
                          const reservationExpiry = new Date();
                          reservationExpiry.setMinutes(reservationExpiry.getMinutes() + 15);

                          db.query(
                            'INSERT INTO orders (user_id, event_id, variation_id, partial_value, total_value, final_value, discount, addons, coupons_used, notes, user_data, status, reservation_expiry) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                            [
                              userId,
                              eventId,
                              variationId,
                              variationPrice,
                              totalValue,
                              finalTotal,
                              discountAmount,
                              JSON.stringify([addonId]),
                              JSON.stringify(couponUsed ? [couponUsed] : []),
                              notes,
                              JSON.stringify(userData),
                              'on-hold',
                              reservationExpiry.toISOString().slice(0, 19).replace('T', ' ')
                            ],
                            (insertErr: QueryError | null, insertResult: any) => {
                              if (insertErr) return next(createError(500, 'Erro ao registrar inscrição.'));

                              // // Atualizar estoques desativado so atualizamos estoque quando pedido e aprovado
                              // db.query('UPDATE variations SET tickets_available = tickets_available - 1 WHERE id = ?', [variationId]);
                              // db.query('UPDATE addons SET quantity_available = quantity_available - 1 WHERE id = ?', [addonId]);

                              res.status(201).json({
                                message: 'Inscrição realizada com sucesso!',
                                orderId: insertResult.insertId,
                                variation,
                                addon,
                                user: userData,
                                coupon: couponUsed || null,
                                notes: notes || null,
                                totalValue,
                                discount: discountAmount,
                                finalValue: finalTotal,
                              });
                            }
                          );
                        };

                        if (coupon) {
                          db.query(
                            'SELECT * FROM coupons WHERE code = ? AND status = "ativo"',
                            [coupon],
                            (couponErr: QueryError | null, couponResult: any[]) => {
                              if (couponErr) return next(createError(500, 'Erro ao verificar cupom.'));
                              if (couponResult.length === 0) return next(createError(400, 'Cupom inválido ou indisponível.'));
                              const validCoupon = couponResult[0];
                              discount = validCoupon.discount_percentage;
                              couponUsed = {
                                code: validCoupon.code,
                                discount: validCoupon.discount_percentage,
                              };
                              const discountAmount = (Number(totalValue) * (discount / 100)).toFixed(2);
                              const finalTotal = (Number(totalValue) - Number(discountAmount)).toFixed(2);
                              handleInsert(finalTotal, discountAmount);
                            }
                          );
                        } else {
                          handleInsert(totalValue, '0.00');
                        }
                      }
                    );
                  }
                );
              }
            );
          }
        );
      }
    );
  }
);



// 2. Rota para aprovar o pedido (descontar o estoque)
router.post('/approve/:orderId', checkAuth, async (req: Request, res: Response, next: NextFunction) => {
  const orderId = parseInt(req.params.orderId);

  // Verificar o status do pedido e a expiração
  db.query(
    'SELECT * FROM orders WHERE id = ? AND status = "on-hold"',
    [orderId],
    (err: QueryError | null, result: any[]) => {
      if (err) {
        console.error('Erro ao verificar o status do pedido:', err.message);
        return next(createError(500, 'Erro ao verificar status do pedido.'));
      }

      if (result.length === 0) {
        return next(createError(404, 'Pedido não encontrado ou já foi processado.'));
      }

      const order = result[0];
      const reservationExpiry = new Date(order.reservation_expiry);

      // Verificar se a reserva expirou
      if (new Date() > reservationExpiry) {
        // Liberar o estoque se a reserva expirou
        db.query(
          'UPDATE variations SET tickets_available = tickets_available + 1 WHERE id = ?',
          [order.variation_id],
          (updateErr: QueryError | null) => {
            if (updateErr) {
              console.error('Erro ao liberar estoque:', updateErr.message);
              return next(createError(500, 'Erro ao liberar estoque após expiração.'));
            }
          }
        );
        return next(createError(400, 'A reserva expirou. Estoque foi liberado.'));
      }

      // Verificar a capacidade máxima do evento
      db.query(
        'SELECT maximum_capacity FROM events WHERE id = ?',
        [order.event_id],
        (eventErr: QueryError | null, eventResult: any[]) => {
          if (eventErr) {
            console.error('Erro ao verificar capacidade máxima do evento:', eventErr.message);
            return next(createError(500, 'Erro ao verificar capacidade máxima do evento.'));
          }

          if (eventResult.length === 0) {
            return next(createError(404, 'Evento não encontrado.'));
          }

          const maximumCapacity = eventResult[0].maximum_capacity;

          // Verificar o total de pedidos confirmados para o evento
          db.query(
            'SELECT COUNT(*) AS total FROM orders WHERE event_id = ? AND status IN ("on-hold", "paid")',
            [order.event_id],
            (countErr: QueryError | null, countResult: any[]) => {
              if (countErr) {
                console.error('Erro ao contar os pedidos:', countErr.message);
                return next(createError(500, 'Erro ao contar os pedidos do evento.'));
              }

              const totalOrders = countResult[0].total;

              // Verificar se a capacidade máxima foi atingida
              if (maximumCapacity !== null && totalOrders >= maximumCapacity) {
                return next(createError(400, 'Capacidade máxima do evento atingida.'));
              }

              // Agora, verificamos o estoque da variação
              db.query(
                'SELECT tickets_available FROM variations WHERE id = ?',
                [order.variation_id],
                (variationErr: QueryError | null, variationResult: any[]) => {
                  if (variationErr) {
                    console.error('Erro ao verificar estoque da variação:', variationErr.message);
                    return next(createError(500, 'Erro ao verificar estoque da variação.'));
                  }

                  if (variationResult.length === 0 || variationResult[0].tickets_available <= 0) {
                    return next(createError(400, 'Variação sem estoque disponível.'));
                  }

                  // Agora verificamos os addons, se houver
                  const addons = JSON.parse(order.addons || '[]');
                  if (addons.length > 0) {
                    // Criar uma lista de promessas para verificar o estoque de cada addon
                    const addonStockPromises = addons.map((addonId: number) => {
                      return new Promise((resolve, reject) => {
                        db.query(
                          'SELECT quantity_available FROM addons WHERE id = ?',
                          [addonId],
                          (addonStockErr: QueryError | null, addonStockResult: any[]) => {
                            if (addonStockErr) {
                              console.error(`Erro ao verificar estoque do addon ${addonId}:`, addonStockErr.message);
                              reject(`Erro ao verificar estoque do addon ${addonId}`);
                            }
                            if (addonStockResult.length === 0 || addonStockResult[0].quantity_available <= 0) {
                              reject(`Addon ${addonId} esgotado.`);
                            }
                            resolve(addonId); // Resolver quando o estoque for suficiente
                          }
                        );
                      });
                    });

                    // Esperar por todas as promessas de verificação de estoque dos addons
                    Promise.all(addonStockPromises)
                      .then(() => {
                        // Se todos os addons tiverem estoque disponível, prosseguir para a atualização do status do pedido
                        updateOrderStatus(order);
                      })
                      .catch((error) => {
                        // Caso algum addon não tenha estoque, retornar o erro
                        return next(createError(400, error));
                      });
                  } else {
                    // Se não houver addons, podemos prosseguir direto
                    updateOrderStatus(order);
                  }
                }
              );
            }
          );
        }
      );
    }
  );

  function updateOrderStatus(order: any) {
    // Atualizar o pedido para status "paid" (ou "approved", caso tenha modificado o ENUM no banco)
    db.query(
      'UPDATE orders SET status = "paid" WHERE id = ?',
      [order.id],
      (updateErr: QueryError | null) => {
        if (updateErr) {
          console.error('Erro ao atualizar status do pedido:', updateErr.message);
          return next(createError(500, 'Erro ao atualizar status do pedido.'));
        }

        // Agora descontar o estoque da variação
        db.query(
          'UPDATE variations SET tickets_available = tickets_available - 1 WHERE id = ?',
          [order.variation_id],
          (stockErr: QueryError | null) => {
            if (stockErr) {
              console.error('Erro ao descontar estoque da variação:', stockErr.message);
              return next(createError(500, 'Erro ao descontar estoque da variação.'));
            }

            // Agora descontar o estoque dos addons
            const addons = JSON.parse(order.addons || '[]');
            if (addons.length > 0) {
              addons.forEach((addonId: number) => {
                db.query(
                  'UPDATE addons SET quantity_available = quantity_available - 1 WHERE id = ?',
                  [addonId],
                  (addonStockErr: QueryError | null) => {
                    if (addonStockErr) {
                      console.error(`Erro ao descontar estoque do addon ${addonId}:`, addonStockErr.message);
                      return next(createError(500, `Erro ao descontar estoque do addon ${addonId}.`));
                    }
                  }
                );
              });
            }

            // Retornar sucesso
            res.status(200).json({
              message: 'Pedido aprovado com sucesso!',
              orderId: order.id,
              status: 'paid',  // Ou 'approved', caso tenha alterado o ENUM para esse valor
            });
          }
        );
      }
    );
  }
});




export default router;
