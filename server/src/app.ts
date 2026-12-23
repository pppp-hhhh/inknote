import fs from 'node:fs';
import path from 'node:path';
import express, { type Express } from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import type { Db } from './db.js';
import type { AppConfig } from './config.js';
import type { AiProvider } from './services/ai.js';
import { createAuthRouter } from './routes/auth.js';
import { createNotesRouter } from './routes/notes.js';
import { createPublicRouter } from './routes/public.js';
import { createHealthHandler } from './routes/health.js';
import { errorHandler, notFoundHandler, requestLogger } from './middleware/http.js';

export interface CreateAppOptions {
  db: Db;
  config: AppConfig;
  aiProvider?: AiProvider | null;
  /** 前端构建产物目录；传入后由后端同源托管静态文件与 SPA 路由回退 */
  staticDir?: string;
  logRequests?: boolean;
}

export function createApp(options: CreateAppOptions): Express {
  const { db, config, aiProvider = null, staticDir, logRequests = config.nodeEnv !== 'test' } = options;
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
    }),
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  if (logRequests) app.use(requestLogger);

  app.get('/health', createHealthHandler(db, config));
  app.get('/api/health', createHealthHandler(db, config));
  app.use('/api/auth', createAuthRouter(db, config));
  app.use('/api/notes', createNotesRouter(db, config, aiProvider));
  app.use('/api/public', createPublicRouter(db));

  if (staticDir && fs.existsSync(staticDir)) {
    app.use(express.static(staticDir, { index: false, maxAge: '1h' }));
    app.get(/^(?!\/api(?:\/|$)|\/health(?:\/|$)).*/, (_req, res) => {
      res.sendFile(path.join(staticDir, 'index.html'));
    });
  }

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
