import { randomBytes, randomUUID } from 'node:crypto';
import { Router } from 'express';
import type { Db } from '../db.js';
import type { AppConfig } from '../config.js';
import { toNote, type Note } from '../models.js';
import { createNoteSchema, shareSchema, updateNoteSchema } from '../schemas.js';
import { HttpError, parseInput } from '../middleware/http.js';
import { createRequireAuth } from '../middleware/auth.js';
import { summarizeWithFallback, type AiProvider } from '../services/ai.js';

const NOTE_COLUMNS =
  'id, user_id, title, content, tags, pinned, is_public, share_id, ai_summary, ai_summary_provider, created_at, updated_at';

async function findOwnedNote(db: Db, userId: string, noteId: string): Promise<Note> {
  const result = await db.execute({
    sql: `SELECT ${NOTE_COLUMNS} FROM notes WHERE id = ? AND user_id = ?`,
    args: [noteId, userId],
  });
  const row = result.rows[0];
  if (!row) {
    throw new HttpError(404, 'NOTE_NOT_FOUND', '笔记不存在或无权访问');
  }
  return toNote(row);
}

function sanitizeFileName(title: string): string {
  return title.replace(/[\\/:*?"<>|\r\n]+/g, '_').slice(0, 80) || 'note';
}

export function createNotesRouter(db: Db, config: AppConfig, aiProvider: AiProvider | null): Router {
  const router = Router();
  router.use(createRequireAuth(db, config.jwtSecret));

  // 列表：支持关键词 q、标签 tag、置顶 pinned=1 组合筛选；置顶优先，其次按更新时间倒序
  router.get('/', async (req, res) => {
    const userId = req.user!.id;
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const tag = typeof req.query.tag === 'string' ? req.query.tag.trim().replace(/^#+/, '').toLowerCase() : '';
    const pinnedOnly = req.query.pinned === '1' || req.query.pinned === 'true';

    const result = await db.execute({
      sql: `SELECT ${NOTE_COLUMNS} FROM notes WHERE user_id = ?`,
      args: [userId],
    });
    let notes = result.rows.map(toNote);
    if (q) {
      notes = notes.filter(
        (note) => note.title.toLowerCase().includes(q) || note.content.toLowerCase().includes(q),
      );
    }
    if (tag) {
      notes = notes.filter((note) => note.tags.some((t) => t.toLowerCase() === tag));
    }
    if (pinnedOnly) {
      notes = notes.filter((note) => note.pinned);
    }
    notes.sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return b.updatedAt.localeCompare(a.updatedAt);
    });
    res.json({ notes });
  });

  // 标签统计（需定义在 /:id 之前）
  router.get('/tags', async (req, res) => {
    const result = await db.execute({
      sql: 'SELECT tags FROM notes WHERE user_id = ?',
      args: [req.user!.id],
    });
    const counts = new Map<string, { name: string; count: number }>();
    for (const row of result.rows) {
      const note = toNote(row);
      for (const tag of note.tags) {
        const key = tag.toLowerCase();
        const entry = counts.get(key);
        if (entry) entry.count += 1;
        else counts.set(key, { name: tag, count: 1 });
      }
    }
    // 同数量时按字符码点排序，避免不同操作系统/ICU 的 localeCompare 排序结果不一致
    const tags = [...counts.values()].sort(
      (a, b) => b.count - a.count || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0),
    );
    res.json({ tags });
  });

  router.post('/', async (req, res) => {
    const input = parseInput(createNoteSchema, req.body);
    const now = new Date().toISOString();
    const id = randomUUID();
    await db.execute({
      sql: `INSERT INTO notes (id, user_id, title, content, tags, pinned, is_public, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, 0, 0, ?, ?)`,
      args: [id, req.user!.id, input.title, input.content ?? '', JSON.stringify(input.tags ?? []), now, now],
    });
    const note = await findOwnedNote(db, req.user!.id, id);
    res.status(201).json({ note });
  });

  router.get('/:id', async (req, res) => {
    const note = await findOwnedNote(db, req.user!.id, req.params.id);
    res.json({ note });
  });

  router.put('/:id', async (req, res) => {
    const input = parseInput(updateNoteSchema, req.body);
    const current = await findOwnedNote(db, req.user!.id, req.params.id);
    const next = {
      title: input.title ?? current.title,
      content: input.content ?? current.content,
      tags: input.tags ?? current.tags,
      pinned: input.pinned ?? current.pinned,
    };
    await db.execute({
      sql: `UPDATE notes SET title = ?, content = ?, tags = ?, pinned = ?, updated_at = ?
            WHERE id = ? AND user_id = ?`,
      args: [
        next.title,
        next.content,
        JSON.stringify(next.tags),
        next.pinned ? 1 : 0,
        new Date().toISOString(),
        req.params.id,
        req.user!.id,
      ],
    });
    const note = await findOwnedNote(db, req.user!.id, req.params.id);
    res.json({ note });
  });

  router.delete('/:id', async (req, res) => {
    const result = await db.execute({
      sql: 'DELETE FROM notes WHERE id = ? AND user_id = ?',
      args: [req.params.id, req.user!.id],
    });
    if (result.rowsAffected === 0) {
      throw new HttpError(404, 'NOTE_NOT_FOUND', '笔记不存在或无权访问');
    }
    res.status(204).end();
  });

  router.post('/:id/share', async (req, res) => {
    const input = parseInput(shareSchema, req.body);
    const current = await findOwnedNote(db, req.user!.id, req.params.id);
    const shareId = current.shareId ?? randomBytes(9).toString('base64url');
    await db.execute({
      sql: 'UPDATE notes SET is_public = ?, share_id = ? WHERE id = ? AND user_id = ?',
      args: [input.public ? 1 : 0, shareId, req.params.id, req.user!.id],
    });
    const note = await findOwnedNote(db, req.user!.id, req.params.id);
    res.json({ note });
  });

  router.get('/:id/export', async (req, res) => {
    const note = await findOwnedNote(db, req.user!.id, req.params.id);
    const fileName = `${sanitizeFileName(note.title)}.md`;
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="note.md"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
    );
    res.send(`# ${note.title}\n\n${note.content}\n`);
  });

  router.post('/:id/ai/summarize', async (req, res) => {
    const note = await findOwnedNote(db, req.user!.id, req.params.id);
    const result = await summarizeWithFallback(
      { title: note.title, content: note.content, tags: note.tags },
      { provider: aiProvider, timeoutMs: config.aiTimeoutMs },
    );
    await db.execute({
      sql: 'UPDATE notes SET ai_summary = ?, ai_summary_provider = ? WHERE id = ? AND user_id = ?',
      args: [result.summary, result.provider, note.id, req.user!.id],
    });
    res.json(result);
  });

  return router;
}
