import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, ApiError } from '../api';
import { BrandMark } from '../App';
import type { PublicNote } from '../types';
import { formatDate, renderMarkdown } from '../markdown';

export default function PublicNotePage() {
  const { shareId } = useParams<{ shareId: string }>();
  const [note, setNote] = useState<PublicNote | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!shareId) {
      setError('分享链接无效');
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError('');
    api
      .getPublicNote(shareId)
      .then((res) => {
        if (!cancelled) setNote(res.note);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof ApiError ? err.message : '加载失败');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [shareId]);

  const html = useMemo(() => renderMarkdown(note?.content ?? ''), [note?.content]);

  return (
    <div className="public-page">
      <header className="public-topbar">
        <Link to="/" className="brand-link" aria-label="墨记 InkNote 首页">
          <BrandMark />
        </Link>
        <Link to="/register" className="btn btn-outline btn-sm">
          我也要用墨记写作
        </Link>
      </header>

      <main className="public-main">
        {loading && <div className="public-state">正在打开分享的笔记…</div>}
        {!loading && error && (
          <div className="public-state public-error">
            <div className="empty-seal">失</div>
            <h1>无法访问这篇笔记</h1>
            <p>{error}</p>
            <Link to="/" className="btn btn-primary">
              返回首页
            </Link>
          </div>
        )}
        {!loading && note && (
          <article className="public-article">
            <div className="public-meta-top">
              <span className="public-badge">只读分享</span>
              <span>
                作者：{note.authorName} · 更新于 {formatDate(note.updatedAt)}
              </span>
            </div>
            <h1 className="public-title">{note.title}</h1>
            {note.tags.length > 0 && (
              <div className="public-tags">
                {note.tags.map((tag) => (
                  <span key={tag}>#{tag}</span>
                ))}
              </div>
            )}
            {note.aiSummary && (
              <div className="public-ai">
                <strong>✦ AI 摘要</strong>
                <p>{note.aiSummary}</p>
              </div>
            )}
            <div className="markdown-body public-body" dangerouslySetInnerHTML={{ __html: html }} />
          </article>
        )}
      </main>

      <footer className="public-footer">
        <span>由</span>
        <Link to="/">墨记 InkNote</Link>
        <span>驱动的 Markdown 笔记库</span>
      </footer>
    </div>
  );
}
