import express from 'express';
import jwt from 'jsonwebtoken';
import createError from 'http-errors';
import db from '../database/db';

const router = express.Router();
const JWT_SECRET = process.env.JWT_SECRET || 'blackrunteste';

router.post('/refreshtoken', async (req, res, next) => {
  console.log('🔄 [API] Rota /refreshtoken chamada');

  try {
    const token = req.cookies.token || req.headers['authorization']?.split(' ')[1];
    console.log('📦 Token recebido:', token);

    if (!token) {
      console.log('❌ Token não fornecido');
      return next(createError(401, 'Token não fornecido'));
    }

    let decoded: any;
    try {
      decoded = jwt.verify(token, JWT_SECRET) as any;
      console.log('✅ Token decodificado:', decoded);
    } catch (err) {
      if (err instanceof jwt.TokenExpiredError) {
        console.log('⚠️ Token expirado');
        return next(createError(401, 'Sessão expirada'));
      }
      console.log('❌ Token inválido');
      return next(createError(403, 'Token inválido'));
    }

    if (!['web_login', 'mobile_login'].includes(decoded.type)) {
      console.log('⚠️ Tipo de token inválido:', decoded.type);
      return next(createError(403, 'Tipo de token inválido'));
    }

    // Busca usuário no banco de dados
    const [rows]: any[] = await db
      .promise()
      .query('SELECT id, first_name, last_name, role FROM users WHERE id = ?', [decoded.id]);

    if (!rows.length) {
      console.log('❌ Usuário não encontrado no banco');
      return next(createError(404, 'Usuário não encontrado'));
    }

    const user = rows[0];
    console.log('🔍 Usuário encontrado no banco:', user);

    // Calcula tempo de expiração — mantém se veio do token ou seta 90 dias
    const expiresIn = decoded.exp && decoded.iat
      ? decoded.exp - decoded.iat
      : 90 * 24 * 60 * 60; // 90 dias em segundos

    // Gera novo token com dados atualizados
    const newToken = jwt.sign(
      {
        id: user.id,
        name: user.first_name,
        role: user.role,
        type: decoded.type,
      },
      JWT_SECRET,
      { expiresIn }
    );

    console.log('🔑 Novo token gerado:', newToken);

    // Se for web, atualiza o cookie
    if (decoded.type === 'web_login') {
      res.cookie('token', newToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'strict',
        maxAge: expiresIn * 1000, // converte para ms
      });
      console.log('🍪 Cookie de token atualizado');
    }

    // Retorna dados
    res.json({
      message: 'Token atualizado com sucesso',
      token: newToken,
      user: {
        id: user.id,
        first_name: user.first_name,
        last_name: user.last_name,
        role: user.role,
      },
    });
  } catch (error) {
    console.error('❌ Erro interno no refresh token:', error);
    return next(createError(500, 'Erro interno no refresh token'));
  }
});

export default router;