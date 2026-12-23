import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export interface AppConfig {
  nodeEnv: string;
  port: number;
  databaseUrl: string;
  databaseAuthToken?: string;
  jwtSecret: string;
  autoSeed: boolean;
  aiApiKey?: string;
  aiBaseUrl: string;
  aiModel: string;
  aiTimeoutMs: number;
  version: string;
  /** 部署版本标识（Vercel 构建时注入的 Git 提交短哈希） */
  commit?: string;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const nodeEnv = env.NODE_ENV ?? 'development';
  const jwtSecret = env.JWT_SECRET?.trim();
  if (!jwtSecret) {
    throw new Error('缺少 JWT_SECRET 环境变量：请复制 .env.example 为 .env 并填写随机密钥');
  }
  if (nodeEnv === 'production' && jwtSecret.length < 16) {
    throw new Error('生产环境的 JWT_SECRET 长度至少为 16 位');
  }
  const timeout = Number(env.AI_TIMEOUT_MS);
  return {
    nodeEnv,
    port: Number(env.PORT) > 0 ? Number(env.PORT) : 3000,
    // 兼容 Vercel Marketplace 的 Turso 集成变量名 TURSO_DATABASE_URL / TURSO_AUTH_TOKEN
    databaseUrl:
      env.DATABASE_URL?.trim() || env.TURSO_DATABASE_URL?.trim() || 'file:./data/inknote.db',
    databaseAuthToken:
      env.DATABASE_AUTH_TOKEN?.trim() || env.TURSO_AUTH_TOKEN?.trim() || undefined,
    jwtSecret,
    autoSeed: env.AUTO_SEED === 'true',
    aiApiKey: env.AI_API_KEY?.trim() || undefined,
    aiBaseUrl: env.AI_BASE_URL?.trim() || 'https://api.deepseek.com/v1',
    aiModel: env.AI_MODEL?.trim() || 'deepseek-chat',
    aiTimeoutMs: Number.isFinite(timeout) && timeout > 0 ? timeout : 8000,
    version: '1.0.0',
    commit: (env.VERCEL_GIT_COMMIT_SHA || env.GITHUB_SHA || '').slice(0, 7) || undefined,
  };
}
