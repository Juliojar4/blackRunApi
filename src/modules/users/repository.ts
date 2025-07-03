import db from '../../config/database';

export async function findByEmail(email: string) {
  const [rows]: any[] = await db.promise().query('SELECT * FROM users WHERE email = ?', [email]);
  return rows[0];
}
