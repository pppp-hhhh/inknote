import { loadConfig } from '../server/dist/config.js';
import { createDb, initSchema } from '../server/dist/db.js';
import { createApp } from '../server/dist/app.js';
import { createLlmProvider } from '../server/dist/services/ai.js';
import { seedIfEmpty } from '../server/dist/seed.js';

let appPromise = null;

async function buildApp() {
  if (process.env.VERCEL && !process.env.DATABASE_URL && !process.env.TURSO_DATABASE_URL) {
    throw new Error(
      '缺少 DATABASE_URL：Vercel 无服务器部署必须配置 Turso 的 libsql:// 地址与 DATABASE_AUTH_TOKEN（本地文件数据库无法持久化）',
    );
  }
  const baseConfig = loadConfig();
  // 无服务器环境下默认在空库时写入种子数据；显式设置 AUTO_SEED=false 可关闭
  const config = {
    ...baseConfig,
    autoSeed: process.env.AUTO_SEED === undefined ? true : baseConfig.autoSeed,
  };
  const db = createDb(config.databaseUrl, config.databaseAuthToken);
  await initSchema(db);
  if (config.autoSeed) {
    const result = await seedIfEmpty(db);
    if (result.seeded) console.log('[seed] 空数据库已写入演示账号与种子笔记');
  }
  const aiProvider = config.aiApiKey
    ? createLlmProvider({ apiKey: config.aiApiKey, baseUrl: config.aiBaseUrl, model: config.aiModel })
    : null;
  return createApp({ db, config, aiProvider, staticDir: undefined });
}

function getApp() {
  if (!appPromise) {
    appPromise = buildApp().catch((error) => {
      appPromise = null;
      throw error;
    });
  }
  return appPromise;
}

/** Vercel Serverless Function 入口：/api/* 与 /health（经重写）都会进入此函数。 */
export default async function handler(req, res) {
  try {
    const app = await getApp();
    app(req, res);
  } catch (error) {
    console.error('[serverless] 初始化失败', error);
    if (!res.headersSent) {
      const message = error instanceof Error ? error.message : '服务初始化失败';
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ error: { code: 'INIT_FAILED', message } }));
    }
  }
}
