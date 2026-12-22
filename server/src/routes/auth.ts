import { randomUUID } from 'node:crypto';
import { Router, type Response } from 'express';
import type { Db } from '../db.js';
import type { AppConfig } from '../config.js';
import { COOKIE_NAME, TOKEN_TTL_SECONDS, signToken } from '../auth/jwt.js';
import { hashPassword, verifyPassword } from '../auth/password.js';
import { toPublicUser } from '../models.js';
import { loginSchema, registerSchema } from '../schemas.js';
import { HttpError, parseInput } from '../middleware/http.js';
import { createRequireAuth } from '../middleware/auth.js';

function setAuthCookie(res: Response, token: string, config: AppConfig): void {
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.nodeEnv === 'production',
    maxAge: TOKEN_TTL_SECONDS * 1000,
    path: '/',
  });
}

export function createAuthRouter(db: Db, config: AppConfig): Router {
  const router = Router();
  const requireAuth = createRequireAuth(db, config.jwtSecret);

  router.post('/register', async (req, res) => {
    const input = parseInput(registerSchema, req.body);
    const existing = await db.execute({ sql: 'SELECT id FROM users WHERE email = ?', args: [input.email] });
    if (existing.rows.length > 0) {
      throw new HttpError(409, 'EMAIL_TAKEN', '该邮箱已注册，请直接登录');
    }
    const user = {
      id: randomUUID(),
      email: input.email,
      name: input.name,
      passwordHash: hashPassword(input.password),
      createdAt: new Date().toISOString(),
    };
    try {
      await db.execute({
        sql: 'INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)',
        args: [user.id, user.email, user.name, user.passwordHash, user.createdAt],
      });
    } catch (error) {
      if (error instanceof Error && /UNIQUE/i.test(error.message)) {
        throw new HttpError(409, 'EMAIL_TAKEN', '该邮箱已注册，请直接登录');
      }
      throw error;
    }
    setAuthCookie(res, signToken(user.id, config.jwtSecret), config);
    res.status(201).json({
      user: { id: user.id, email: user.email, name: user.name, createdAt: user.createdAt },
    });
  });

  router.post('/login', async (req, res) => {
    const input = parseInput(loginSchema, req.body);
    const result = await db.execute({
      sql: 'SELECT id, email, name, password_hash, created_at FROM users WHERE email = ?',
      args: [input.email],
    });
    const row = result.rows[0];
    if (!row || !verifyPassword(input.password, String(row.password_hash))) {
      throw new HttpError(401, 'INVALID_CREDENTIALS', '邮箱或密码错误');
    }
    setAuthCookie(res, signToken(String(row.id), config.jwtSecret), config);
    res.json({ user: toPublicUser(row) });
  });

  router.post('/logout', (_req, res) => {
    res.clearCookie(COOKIE_NAME, {
      httpOnly: true,
      sameSite: 'lax',
      secure: config.nodeEnv === 'production',
      path: '/',
    });
    res.status(204).end();
  });

  router.get('/me', requireAuth, (req, res) => {
    res.json({ user: req.user });
  });

  return router;
}
