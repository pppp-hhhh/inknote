import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { Express } from 'express';
import request from 'supertest';
import { createDb, initSchema, type Db } from '../src/db.js';
import { createApp } from '../src/app.js';
import type { AppConfig } from '../src/config.js';
import type { AiProvider } from '../src/services/ai.js';

export const TEST_JWT_SECRET = 'test-secret-0123456789abcdef';

export interface TestContext {
  app: Express;
  db: Db;
  dbPath: string;
  config: AppConfig;
  cleanup: () => void;
}

export async function createTestContext(
  overrides: { aiProvider?: AiProvider | null; aiTimeoutMs?: number } = {},
): Promise<TestContext> {
  const dbPath = path.join(os.tmpdir(), `inknote-test-${randomUUID()}.db`);
  const db = createDb(`file:${dbPath}`);
  await initSchema(db);
  const config: AppConfig = {
    nodeEnv: 'test',
    port: 0,
    databaseUrl: `file:${dbPath}`,
    jwtSecret: TEST_JWT_SECRET,
    autoSeed: false,
    aiBaseUrl: 'https://example.invalid/v1',
    aiModel: 'test-model',
    aiTimeoutMs: overrides.aiTimeoutMs ?? 8000,
    version: 'test',
  };
  const app = createApp({
    db,
    config,
    aiProvider: overrides.aiProvider ?? null,
    logRequests: false,
  });
  const cleanup = () => {
    try {
      db.close();
    } catch {
      // 数据库可能已在单个测试中主动关闭
    }
    for (const suffix of ['', '-shm', '-wal']) {
      try {
        fs.rmSync(`${dbPath}${suffix}`);
      } catch {
        // ignore
      }
    }
  };
  return { app, db, dbPath, config, cleanup };
}

export interface TestUser {
  agent: ReturnType<typeof request.agent>;
  user: { id: string; email: string; name: string; createdAt: string };
}

export async function registerUser(
  app: Express,
  email = 'alice@example.com',
  password = 'Password123',
  name = 'Alice',
): Promise<TestUser> {
  const agent = request.agent(app);
  const response = await agent.post('/api/auth/register').send({ email, password, name });
  if (response.status !== 201) {
    throw new Error(`registerUser failed: ${response.status} ${JSON.stringify(response.body)}`);
  }
  return { agent, user: response.body.user };
}
