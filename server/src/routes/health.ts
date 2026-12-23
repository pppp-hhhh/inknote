import type { RequestHandler } from 'express';
import type { Db } from '../db.js';
import type { AppConfig } from '../config.js';

export function createHealthHandler(db: Db, config: AppConfig, startedAt = Date.now()): RequestHandler {
  return async (_req, res) => {
    try {
      await db.execute('SELECT 1');
      res.json({
        status: 'ok',
        db: 'ok',
        uptime: Math.round((Date.now() - startedAt) / 1000),
        version: config.version,
        ...(config.commit ? { commit: config.commit } : {}),
        time: new Date().toISOString(),
      });
    } catch (error) {
      if (config.nodeEnv !== 'test') console.error('[health] database check failed', error);
      res.status(503).json({
        status: 'error',
        db: 'error',
        version: config.version,
        ...(config.commit ? { commit: config.commit } : {}),
        time: new Date().toISOString(),
      });
    }
  };
}
