import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { findByEmail } from './repository';

const JWT_SECRET = process.env.JWT_SECRET || 'blackrun';

export async function loginUser(email: string, password: string, deviceType?: string) {
  const user = await findByEmail(email);
  if (!user || !user.password) {
    throw new Error('Verifique seus dados');
  }

  const match = await bcrypt.compare(password, user.password);
  if (!match) {
    throw new Error('Senha incorreta');
  }

  const tokenType = deviceType === 'mobile_login' ? 'mobile_login' : 'web_login';
  const expiresIn = tokenType === 'mobile_login' ? '365d' : '90d';

  const token = jwt.sign(
    { id: user.id, name: user.first_name, role: user.role, type: tokenType },
    JWT_SECRET,
    { expiresIn, algorithm: 'HS256' }
  );

  return { token, user, tokenType };
}
