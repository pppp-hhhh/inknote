import { Router } from 'express';
import type { Db } from '../db.js';
import { toNote } from '../models.js';
import { HttpError } from '../middleware/http.js';

export function createPublicRouter(db: Db): Router {
  const router = Router();

  router.get('/notes/:shareId', async (req, res) => {
    const result = await db.execute({
      sql: `SELECT n.id, n.user_id, n.title, n.content, n.tags, n.pinned, n.is_public, n.share_id,
                   n.ai_summary, n.ai_summary_provider, n.created_at, n.updated_at, u.name AS author_name
            FROM notes n JOIN users u ON u.id = n.user_id
            WHERE n.share_id = ? AND n.is_public = 1`,
      args: [req.params.shareId],
    });
    const row = result.rows[0];
    if (!row) {
      throw new HttpError(404, 'SHARE_NOT_FOUND', '分享链接不存在或已取消分享');
    }
    const note = toNote(row);
    res.json({
      note: {
        title: note.title,
        content: note.content,
        tags: note.tags,
        authorName: String(row.author_name),
        updatedAt: note.updatedAt,
        aiSummary: note.aiSummary,
      },
    });
  });

  return router;
}
