import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { Db } from '../db.js';
import { COOKIE_NAME, verifyToken } from '../auth/jwt.js';
import { toPublicUser } from '../models.js';
import { HttpError } from './http.js';

/** 校验 HttpOnly Cookie 中的 JWT，并把当前用户挂到 req.user；失败统一返回 401。 */
export function createRequireAuth(db: Db, jwtSecret: string): RequestHandler {
  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      const token = req.cookies?.[COOKIE_NAME] as string | undefined;
      const userId = token ? verifyToken(token, jwtSecret) : null;
      if (!userId) {
        throw new HttpError(401, 'UNAUTHORIZED', '请先登录');
      }
      const result = await db.execute({
        sql: 'SELECT id, email, name, created_at FROM users WHERE id = ?',
        args: [userId],
      });
      const row = result.rows[0];
      if (!row) {
        throw new HttpError(401, 'UNAUTHORIZED', '登录状态已失效，请重新登录');
      }
      req.user = toPublicUser(row);
      next();
    } catch (error) {
      next(error);
    }
  };
}
