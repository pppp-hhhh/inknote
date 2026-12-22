import fs from 'node:fs';
import path from 'node:path';
import { createClient, type Client } from '@libsql/client';
import { REPO_ROOT } from './config.js';

export type Db = Client;

/** 将 `file:./data/inknote.db` 之类的相对路径解析到仓库根目录，并确保父目录存在。 */
export function resolveDatabaseUrl(url: string): string {
  if (!url.startsWith('file:')) return url;
  const raw = url.slice('file:'.length);
  if (raw.startsWith('//') || path.isAbsolute(raw)) return url;
  const abs = path.resolve(REPO_ROOT, raw);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  return `file:${abs}`;
}

export function createDb(url: string, authToken?: string): Db {
  return createClient({ url: resolveDatabaseUrl(url), authToken: authToken || undefined });
}

const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS notes (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    content TEXT NOT NULL DEFAULT '',
    tags TEXT NOT NULL DEFAULT '[]',
    pinned INTEGER NOT NULL DEFAULT 0,
    is_public INTEGER NOT NULL DEFAULT 0,
    share_id TEXT UNIQUE,
    ai_summary TEXT,
    ai_summary_provider TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_notes_user_updated ON notes(user_id, updated_at DESC)`,
];

export async function initSchema(db: Db): Promise<void> {
  for (const sql of SCHEMA_STATEMENTS) {
    await db.execute(sql);
  }
}
