import path from 'node:path';
import dotenv from 'dotenv';
import { REPO_ROOT } from './config.js';
import { createDb, initSchema } from './db.js';
import { DEMO_EMAIL, DEMO_PASSWORD, seedDemoData } from './seed.js';

dotenv.config({ path: path.join(REPO_ROOT, '.env') });

async function main(): Promise<void> {
  const force = process.argv.includes('--force');
  const db = createDb(
    process.env.DATABASE_URL?.trim() || 'file:./data/inknote.db',
    process.env.DATABASE_AUTH_TOKEN?.trim() || undefined,
  );
  await initSchema(db);
  const result = await seedDemoData(db, { force });
  if (result.seeded) {
    console.log(`[seed] 已写入演示账号 ${DEMO_EMAIL} / ${DEMO_PASSWORD}，示例笔记 ${result.noteCount} 条`);
  } else {
    console.log('[seed] 演示账号已存在，跳过（如需重建请运行 npm run seed -- --force）');
  }
  db.close();
}

main().catch((error) => {
  console.error('[seed] 失败:', error);
  process.exit(1);
});
