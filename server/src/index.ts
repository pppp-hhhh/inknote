import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { REPO_ROOT, loadConfig } from './config.js';
import { createDb, initSchema } from './db.js';
import { createApp } from './app.js';
import { createLlmProvider, type AiProvider } from './services/ai.js';
import { seedIfEmpty } from './seed.js';

dotenv.config({ path: path.join(REPO_ROOT, '.env') });

async function main(): Promise<void> {
  const config = loadConfig();
  const db = createDb(config.databaseUrl, config.databaseAuthToken);
  await initSchema(db);
  if (config.autoSeed) {
    const result = await seedIfEmpty(db);
    if (result.seeded) console.log('[seed] 数据库为空，已自动写入演示账号与种子笔记');
  }

  const aiProvider: AiProvider | null = config.aiApiKey
    ? createLlmProvider({ apiKey: config.aiApiKey, baseUrl: config.aiBaseUrl, model: config.aiModel })
    : null;

  const webDist = path.join(REPO_ROOT, 'web', 'dist');
  const app = createApp({
    db,
    config,
    aiProvider,
    staticDir: fs.existsSync(webDist) ? webDist : undefined,
  });

  const server = app.listen(config.port, () => {
    console.log(`InkNote server listening on http://localhost:${config.port} (env=${config.nodeEnv})`);
    if (!fs.existsSync(webDist)) {
      console.log('[hint] 未找到 web/dist，开发模式请另行运行 npm run dev:web（Vite 已配置 /api 代理）');
    }
  });

  const shutdown = (signal: string) => {
    console.log(`\n[server] 收到 ${signal}，正在优雅退出...`);
    server.close(() => {
      db.close();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 5000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch((error) => {
  console.error('[fatal] 服务启动失败:', error);
  process.exit(1);
});
