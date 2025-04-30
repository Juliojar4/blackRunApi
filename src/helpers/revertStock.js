require('dotenv').config({ path: require('path').resolve(__dirname, '../../.env') });
console.log('DB_HOST:', process.env.DB_HOST);

const mysql = require('mysql2/promise');

async function main() {
  const db = await mysql.createConnection({
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
  });

  const [orders] = await db.execute(`
    SELECT id, variation_id, addons, reservation_expiry, stock_reverted
    FROM orders
    WHERE status = 'on-hold'
  `);

  if (orders.length === 0) {
    console.log('Não há pedidos para reverter.');
    await db.end();
    return;
  }

  const now = new Date();

  for (const order of orders) {
    const reservationExpiry = new Date(order.reservation_expiry);

    if (reservationExpiry <= now && !order.stock_reverted) {
      console.log(`Revertendo estoque do pedido ID ${order.id}...`);

      await db.execute(`
        UPDATE variations 
        SET tickets_available = tickets_available + 1 
        WHERE id = ?
      `, [order.variation_id]);

      const addons = JSON.parse(order.addons || '[]');
      for (const addonId of addons) {
        await db.execute(`
          UPDATE addons 
          SET quantity_available = quantity_available + 1 
          WHERE id = ?
        `, [addonId]);
      }

      await db.execute(`
        UPDATE orders 
        SET stock_reverted = TRUE 
        WHERE id = ?
      `, [order.id]);

      console.log(`Pedido ${order.id}: estoque revertido com sucesso.`);
    } else if (order.stock_reverted) {
      console.log(`Pedido ${order.id}: estoque já foi revertido anteriormente.`);
    } else {
      console.log(`Pedido ${order.id} ainda está dentro do prazo.`);
    }
  }

  await db.end();
}

main().catch(err => {
  console.error('Erro ao reverter pedidos:', err);
});
