require('dotenv').config({ path: require('path').resolve(__dirname, '../../.env') });
const mysql = require('mysql2/promise');

async function main() {
  const db = await mysql.createConnection({
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
  });

  // Busca carrinhos com status = 1 ativo e criados há mais de 15 minutos (sem considerar segundos)
  const [carts] = await db.execute(`
    SELECT id, variation_id, quantity, addon_ids, created_at, cart_hash
    FROM carts
    WHERE status = 1
      AND created_at <= DATE_SUB(NOW(), INTERVAL 15 MINUTE)
  `);

  if (carts.length === 0) {
    console.log('Nenhum carrinho inativo com mais de 15 minuto encontrado.');
    await db.end();
    return;
  }

  for (const cart of carts) {
    console.log(`Revertendo estoque do carrinho ID ${cart.id}...`);

    // Reverte estoque da variação
    await db.execute(`
      UPDATE variations 
      SET tickets_available = tickets_available + ? 
      WHERE id = ?
    `, [cart.quantity, cart.variation_id]);

    // Reverte addons, se existirem
    const addonIds = JSON.parse(cart.addon_ids || '[]');
    for (const addonId of addonIds) {
      await db.execute(`
        UPDATE addons 
        SET quantity_available = quantity_available + 1 
        WHERE id = ?
      `, [addonId]);
    }

    // Deleta o carrinho após a criação do pedido usando cart_hash
    await db.execute('DELETE FROM carts WHERE cart_hash = ?', [cart.cart_hash]);

    console.log(`Carrinho ${cart.id}: estoque revertido e carrinho deletado.`);
  }

  await db.end();
}

main().catch(err => {
  console.error('Erro ao reverter estoque de carrinhos:', err);
});
