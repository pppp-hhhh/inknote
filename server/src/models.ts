import type { Row } from '@libsql/client';

export interface PublicUser {
  id: string;
  email: string;
  name: string;
  createdAt: string;
}

export interface Note {
  id: string;
  title: string;
  content: string;
  tags: string[];
  pinned: boolean;
  isPublic: boolean;
  shareId: string | null;
  aiSummary: string | null;
  aiSummaryProvider: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PublicNote {
  title: string;
  content: string;
  tags: string[];
  authorName: string;
  updatedAt: string;
}

export function toPublicUser(row: Row): PublicUser {
  return {
    id: String(row.id),
    email: String(row.email),
    name: String(row.name),
    createdAt: String(row.created_at),
  };
}

function parseTags(raw: unknown): string[] {
  try {
    const parsed: unknown = JSON.parse(String(raw ?? '[]'));
    if (Array.isArray(parsed)) return parsed.filter((t): t is string => typeof t === 'string');
  } catch {
    // 数据损坏时退化为空标签，不让列表接口整体报错
  }
  return [];
}

export function toNote(row: Row): Note {
  return {
    id: String(row.id),
    title: String(row.title),
    content: String(row.content ?? ''),
    tags: parseTags(row.tags),
    pinned: Number(row.pinned) === 1,
    isPublic: Number(row.is_public) === 1,
    shareId: row.share_id === null || row.share_id === undefined ? null : String(row.share_id),
    aiSummary: row.ai_summary === null || row.ai_summary === undefined ? null : String(row.ai_summary),
    aiSummaryProvider:
      row.ai_summary_provider === null || row.ai_summary_provider === undefined
        ? null
        : String(row.ai_summary_provider),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}
