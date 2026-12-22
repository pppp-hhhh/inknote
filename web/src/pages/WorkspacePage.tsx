import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, ApiError } from '../api';
import { AppShell, useAuth } from '../App';
import type { Note, SummarizeResult, TagCount } from '../types';
import { formatDate, renderMarkdown, toExcerpt } from '../markdown';

interface Draft {
  title: string;
  content: string;
  tags: string[];
  pinned: boolean;
  isPublic: boolean;
  shareId: string | null;
  aiSummary: string | null;
  aiSummaryProvider: string | null;
  updatedAt: string;
}

interface Toast {
  id: number;
  type: 'ok' | 'err' | 'info';
  text: string;
}

function toDraft(note: Note): Draft {
  return {
    title: note.title,
    content: note.content,
    tags: note.tags,
    pinned: note.pinned,
    isPublic: note.isPublic,
    shareId: note.shareId,
    aiSummary: note.aiSummary,
    aiSummaryProvider: note.aiSummaryProvider,
    updatedAt: note.updatedAt,
  };
}

function useDebouncedValue<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

export default function WorkspacePage() {
  const { user, logout } = useAuth();

  const [notes, setNotes] = useState<Note[]>([]);
  const [tags, setTags] = useState<TagCount[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [query, setQuery] = useState('');
  const debouncedQuery = useDebouncedValue(query, 250);
  const [activeTag, setActiveTag] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selectedIdRef = useRef<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const draftRef = useRef<Draft | null>(null);
  draftRef.current = draft;

  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiResult, setAiResult] = useState<SummarizeResult | null>(null);
  const [tagInput, setTagInput] = useState('');
  const [previewMode, setPreviewMode] = useState<'edit' | 'split' | 'preview'>('split');
  const [toast, setToast] = useState<Toast | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const titleInputRef = useRef<HTMLInputElement>(null);

  const refresh = useCallback(() => setReloadKey((k) => k + 1), []);

  const showToast = useCallback((type: Toast['type'], text: string) => {
    setToast({ id: Date.now(), type, text });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(timer);
  }, [toast]);

  const selectNote = useCallback((note: Note | null) => {
    selectedIdRef.current = note?.id ?? null;
    setSelectedId(note?.id ?? null);
    setDraft(note ? toDraft(note) : null);
    setDirty(false);
    setAiResult(null);
    setTagInput('');
  }, []);

  // 列表与标签随搜索词、标签筛选、刷新计数变化
  useEffect(() => {
    let cancelled = false;
    setListLoading(true);
    api
      .listNotes({ q: debouncedQuery.trim(), tag: activeTag })
      .then((res) => {
        if (cancelled) return;
        setNotes(res.notes);
        if (!selectedIdRef.current && res.notes.length > 0) {
          selectNote(res.notes[0]);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) showToast('err', err instanceof ApiError ? err.message : '加载笔记失败');
      })
      .finally(() => {
        if (!cancelled) setListLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [debouncedQuery, activeTag, reloadKey, selectNote, showToast]);

  useEffect(() => {
    let cancelled = false;
    api
      .listTags()
      .then((res) => {
        if (!cancelled) setTags(res.tags);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const saveCurrent = useCallback(async (options: { silent?: boolean } = {}): Promise<Note | null> => {
    const current = draftRef.current;
    const id = selectedIdRef.current;
    if (!current || !id) return null;
    if (!current.title.trim()) {
      showToast('err', '标题不能为空');
      return null;
    }
    const snapshot = {
      title: current.title.trim(),
      content: current.content,
      tags: current.tags,
      pinned: current.pinned,
    };
    setSaving(true);
    try {
      const res = await api.updateNote(id, snapshot);
      if (selectedIdRef.current === id) {
        const latest = draftRef.current;
        const unchanged =
          latest !== null &&
          latest.title.trim() === snapshot.title &&
          latest.content === snapshot.content &&
          JSON.stringify(latest.tags) === JSON.stringify(snapshot.tags) &&
          latest.pinned === snapshot.pinned;
        setDraft((prev) =>
          prev
            ? {
                ...prev,
                title: unchanged ? res.note.title : prev.title,
                updatedAt: res.note.updatedAt,
                aiSummary: res.note.aiSummary,
                aiSummaryProvider: res.note.aiSummaryProvider,
              }
            : prev,
        );
        setDirty(!unchanged);
      }
      setNotes((prev) =>
        prev.map((n) => (n.id === res.note.id ? res.note : n)),
      );
      if (!options.silent) showToast('ok', '已保存');
      refresh();
      return res.note;
    } catch (err) {
      showToast('err', err instanceof ApiError ? err.message : '保存失败，请重试');
      return null;
    } finally {
      setSaving(false);
    }
  }, [refresh, showToast]);

  // Ctrl/Cmd + S 保存
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        void saveCurrent();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [saveCurrent]);

  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (dirty) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  const previewHtml = useMemo(() => renderMarkdown(draft?.content ?? ''), [draft?.content]);

  function handleSelect(note: Note) {
    if (note.id === selectedId) {
      setSidebarOpen(false);
      return;
    }
    if (dirty && !window.confirm('当前笔记有未保存的修改，切换后将丢失。确定切换吗？')) return;
    selectNote(note);
    setSidebarOpen(false);
  }

  async function handleCreate() {
    if (dirty) {
      const saved = await saveCurrent({ silent: true });
      if (!saved) return;
    }
    try {
      const res = await api.createNote({
        title: '未命名笔记',
        content: '',
        tags: activeTag ? [activeTag] : [],
      });
      selectNote(res.note);
      setNotes((prev) => [res.note, ...prev]);
      setSidebarOpen(false);
      refresh();
      requestAnimationFrame(() => {
        titleInputRef.current?.focus();
        titleInputRef.current?.select();
      });
    } catch (err) {
      showToast('err', err instanceof ApiError ? err.message : '新建失败');
    }
  }

  async function handleDelete() {
    const current = draftRef.current;
    const id = selectedIdRef.current;
    if (!current || !id) return;
    if (!window.confirm(`确定删除《${current.title || '未命名笔记'}》吗？删除后不可恢复。`)) return;
    try {
      await api.deleteNote(id);
      selectNote(null);
      setNotes((prev) => prev.filter((n) => n.id !== id));
      refresh();
      showToast('ok', '笔记已删除');
    } catch (err) {
      showToast('err', err instanceof ApiError ? err.message : '删除失败');
    }
  }

  async function handleTogglePin() {
    const current = draftRef.current;
    const id = selectedIdRef.current;
    if (!current || !id) return;
    try {
      const res = await api.updateNote(id, { pinned: !current.pinned });
      setDraft((prev) => (prev ? { ...prev, pinned: res.note.pinned } : prev));
      setNotes((prev) => prev.map((n) => (n.id === id ? res.note : n)));
      refresh();
      showToast('ok', res.note.pinned ? '已置顶' : '已取消置顶');
    } catch (err) {
      showToast('err', err instanceof ApiError ? err.message : '操作失败');
    }
  }

  async function handleToggleShare() {
    const id = selectedIdRef.current;
    const current = draftRef.current;
    if (!current || !id) return;
    const targetPublic = !current.isPublic;
    if (dirty) {
      const saved = await saveCurrent({ silent: true });
      if (!saved) return;
    }
    try {
      const res = await api.shareNote(id, targetPublic);
      setDraft((prev) =>
        prev ? { ...prev, isPublic: res.note.isPublic, shareId: res.note.shareId } : prev,
      );
      showToast('ok', res.note.isPublic ? '已开启公开分享，可复制链接发给他人' : '已取消公开分享，原链接立即失效');
      refresh();
    } catch (err) {
      showToast('err', err instanceof ApiError ? err.message : '操作失败');
    }
  }

  async function handleSummarize() {
    const id = selectedIdRef.current;
    if (!id || !draftRef.current) return;
    if (dirty) {
      const saved = await saveCurrent({ silent: true });
      if (!saved) return;
    }
    setAiLoading(true);
    try {
      const result = await api.summarizeNote(id);
      setAiResult(result);
      setDraft((prev) =>
        prev ? { ...prev, aiSummary: result.summary, aiSummaryProvider: result.provider } : prev,
      );
      showToast(
        result.provider === 'llm' ? 'ok' : 'info',
        result.provider === 'llm' ? 'AI 摘要已生成' : 'AI 暂不可用，已切换本地兜底摘要',
      );
    } catch (err) {
      showToast('err', err instanceof ApiError ? err.message : '摘要生成失败');
    } finally {
      setAiLoading(false);
    }
  }

  function handleExport() {
    if (!selectedId) return;
    const link = document.createElement('a');
    link.href = api.exportUrl(selectedId);
    link.download = '';
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  async function copyShareLink() {
    const shareId = draftRef.current?.shareId;
    if (!shareId) return;
    const url = `${window.location.origin}/s/${shareId}`;
    try {
      await navigator.clipboard.writeText(url);
      showToast('ok', '分享链接已复制');
    } catch {
      showToast('err', '复制失败，请手动选择链接复制');
    }
  }

  function commitTagInput(raw: string) {
    const current = draftRef.current;
    if (!current) return;
    const candidates = raw
      .split(/[,，\s]+/)
      .map((s) => s.trim().replace(/^#+/, ''))
      .filter(Boolean);
    if (candidates.length === 0) {
      setTagInput('');
      return;
    }
    const next = [...current.tags];
    for (const candidate of candidates) {
      if (candidate.length > 20) {
        showToast('err', '单个标签最多 20 个字符');
        continue;
      }
      if (next.length >= 8) {
        showToast('err', '最多添加 8 个标签');
        break;
      }
      if (!next.some((t) => t.toLowerCase() === candidate.toLowerCase())) {
        next.push(candidate);
      }
    }
    setDraft((prev) => (prev ? { ...prev, tags: next } : prev));
    setTagInput('');
    setDirty(true);
  }

  function removeTag(tag: string) {
    setDraft((prev) => (prev ? { ...prev, tags: prev.tags.filter((t) => t !== tag) } : prev));
    setDirty(true);
  }

  function addSuggestedTag(tag: string) {
    const current = draftRef.current;
    if (!current) return;
    if (current.tags.some((t) => t.toLowerCase() === tag.toLowerCase())) {
      showToast('info', '该标签已在笔记中');
      return;
    }
    if (current.tags.length >= 8) {
      showToast('err', '最多添加 8 个标签');
      return;
    }
    setDraft((prev) => (prev ? { ...prev, tags: [...prev.tags, tag] } : prev));
    setDirty(true);
  }

  function updateDraft(patch: Partial<Draft>) {
    setDraft((prev) => (prev ? { ...prev, ...patch } : prev));
    setDirty(true);
  }

  const shareUrl = draft?.shareId ? `${window.location.origin}/s/${draft.shareId}` : '';
  const hasAiCard = draft !== null && (aiResult !== null || draft.aiSummary !== null);
  const aiProviderLabel = aiResult?.provider ?? draft?.aiSummaryProvider;

  return (
    <AppShell
      right={
        <>
          <span className="user-chip" title={user?.email}>
            <span className="avatar">{user?.name.slice(0, 1).toUpperCase()}</span>
            <span className="user-name">{user?.name}</span>
          </span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => void logout()}>
            退出
          </button>
        </>
      }
    >
      <div className={`workspace ${sidebarOpen ? 'sidebar-open' : ''}`}>
        <aside className="sidebar">
          <button type="button" className="btn btn-primary btn-block create-btn" onClick={() => void handleCreate()}>
            <span aria-hidden="true">＋</span> 新建笔记
          </button>

          <div className="search-box">
            <span aria-hidden="true">⌕</span>
            <input
              type="search"
              placeholder="搜索标题或正文…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="搜索笔记"
            />
            {query && (
              <button type="button" className="clear-btn" onClick={() => setQuery('')} aria-label="清空搜索">
                ×
              </button>
            )}
          </div>

          <div className="tag-filter">
            <button
              type="button"
              className={`tag-pill ${activeTag === '' ? 'active' : ''}`}
              onClick={() => setActiveTag('')}
            >
              全部
            </button>
            {tags.map((tag) => (
              <button
                type="button"
                key={tag.name}
                className={`tag-pill ${activeTag.toLowerCase() === tag.name.toLowerCase() ? 'active' : ''}`}
                onClick={() => setActiveTag(tag.name)}
              >
                #{tag.name}
                <small>{tag.count}</small>
              </button>
            ))}
          </div>

          <div className="note-list-head">
            <span>{activeTag ? `#${activeTag} 的笔记` : '我的笔记'}</span>
            <small>{listLoading ? '加载中…' : `${notes.length} 篇`}</small>
          </div>

          <div className="note-list">
            {!listLoading && notes.length === 0 && (
              <div className="list-empty">
                {query || activeTag ? '没有符合条件的笔记，换个关键词或标签试试。' : '还没有笔记，点击上方「新建笔记」开始写作吧。'}
              </div>
            )}
            {notes.map((note) => (
              <button
                type="button"
                key={note.id}
                className={`note-card ${note.id === selectedId ? 'active' : ''}`}
                onClick={() => handleSelect(note)}
              >
                <div className="note-card-top">
                  <strong>
                    {note.pinned && <span className="pin-mark" title="已置顶">📌 </span>}
                    {note.title}
                  </strong>
                </div>
                <p>{toExcerpt(note.content)}</p>
                <div className="note-card-foot">
                  <div className="mini-tags">
                    {note.tags.slice(0, 3).map((tag) => (
                      <span key={tag}>#{tag}</span>
                    ))}
                  </div>
                  <time>{formatDate(note.updatedAt)}</time>
                </div>
              </button>
            ))}
          </div>
        </aside>

        {sidebarOpen && <div className="sidebar-backdrop" onClick={() => setSidebarOpen(false)} />}

        <main className="editor-area">
          {!draft ? (
            <div className="empty-editor">
              <div className="empty-seal">墨</div>
              <h2>开始记录你的第一篇笔记</h2>
              <p>支持 Markdown 实时预览、标签检索、AI 摘要与只读分享。</p>
              <button type="button" className="btn btn-primary" onClick={() => void handleCreate()}>
                ＋ 新建笔记
              </button>
            </div>
          ) : (
            <>
              <div className="editor-head">
                <button
                  type="button"
                  className="btn btn-ghost btn-sm mobile-list-btn"
                  onClick={() => setSidebarOpen(true)}
                >
                  ☰ 笔记列表
                </button>
                <input
                  ref={titleInputRef}
                  className="title-input"
                  value={draft.title}
                  onChange={(e) => updateDraft({ title: e.target.value })}
                  placeholder="给笔记起个标题…"
                  maxLength={120}
                  aria-label="笔记标题"
                />
                <div className="editor-meta">
                  <span>更新于 {formatDate(draft.updatedAt)}</span>
                  <span className={`save-state ${dirty ? 'dirty' : ''}`}>
                    {saving ? '保存中…' : dirty ? '● 有未保存修改' : '✓ 已保存'}
                  </span>
                </div>
              </div>

              <div className="editor-toolbar">
                <div className="mode-switch" role="tablist" aria-label="编辑模式">
                  {(
                    [
                      ['edit', '编辑'],
                      ['split', '分栏'],
                      ['preview', '预览'],
                    ] as const
                  ).map(([mode, label]) => (
                    <button
                      type="button"
                      key={mode}
                      role="tab"
                      aria-selected={previewMode === mode}
                      className={previewMode === mode ? 'active' : ''}
                      onClick={() => setPreviewMode(mode)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="toolbar-actions">
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => void handleTogglePin()}>
                    {draft.pinned ? '取消置顶' : '置顶'}
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={handleExport}>
                    导出 .md
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm danger" onClick={() => void handleDelete()}>
                    删除
                  </button>
                  <button
                    type="button"
                    className={`btn btn-ai btn-sm ${aiLoading ? 'loading' : ''}`}
                    onClick={() => void handleSummarize()}
                    disabled={aiLoading}
                  >
                    {aiLoading ? 'AI 提炼中…' : '✦ AI 摘要'}
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${draft.isPublic ? 'btn-outline' : 'btn-ghost'}`}
                    onClick={() => void handleToggleShare()}
                  >
                    {draft.isPublic ? '取消分享' : '公开分享'}
                  </button>
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => void saveCurrent()} disabled={saving}>
                    {saving ? '保存中…' : '保存'}
                  </button>
                </div>
              </div>

              {draft.isPublic && (
                <div className="share-bar">
                  <span className="share-badge">🔗 公开只读链接</span>
                  <input readOnly value={shareUrl} onFocus={(e) => e.currentTarget.select()} aria-label="分享链接" />
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => void copyShareLink()}>
                    复制链接
                  </button>
                  <a className="btn btn-ghost btn-sm" href={shareUrl} target="_blank" rel="noreferrer">
                    预览
                  </a>
                </div>
              )}

              <div className="editor-tags">
                {draft.tags.map((tag) => (
                  <span key={tag} className="tag-chip">
                    #{tag}
                    <button type="button" onClick={() => removeTag(tag)} aria-label={`移除标签 ${tag}`}>
                      ×
                    </button>
                  </span>
                ))}
                <input
                  className="tag-input"
                  value={tagInput}
                  onChange={(e) => setTagInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ',' || e.key === '，') {
                      e.preventDefault();
                      commitTagInput(tagInput);
                    } else if (e.key === 'Backspace' && tagInput === '' && draft.tags.length > 0) {
                      removeTag(draft.tags[draft.tags.length - 1]);
                    }
                  }}
                  onBlur={() => tagInput.trim() && commitTagInput(tagInput)}
                  placeholder={draft.tags.length === 0 ? '添加标签，按回车确认（最多 8 个）' : '添加标签…'}
                  maxLength={40}
                  aria-label="添加标签"
                />
              </div>

              {hasAiCard && (
                <div className="ai-card">
                  <div className="ai-card-head">
                    <span className="ai-icon">✦</span>
                    <strong>AI 摘要</strong>
                    <span className={`provider-badge ${aiProviderLabel === 'llm' ? 'llm' : 'fallback'}`}>
                      {aiProviderLabel === 'llm' ? '大模型生成' : '本地兜底'}
                    </span>
                    {aiResult && (
                      <button
                        type="button"
                        className="ai-close"
                        onClick={() => setAiResult(null)}
                        aria-label="收起 AI 建议"
                      >
                        ×
                      </button>
                    )}
                  </div>
                  <p className="ai-summary">{aiResult?.summary ?? draft.aiSummary}</p>
                  {aiResult?.fallbackReason && <p className="ai-reason">降级原因：{aiResult.fallbackReason}</p>}
                  {aiResult && aiResult.suggestedTags.length > 0 && (
                    <div className="ai-tags">
                      <span>建议标签：</span>
                      {aiResult.suggestedTags.map((tag) => (
                        <button type="button" key={tag} className="ai-tag" onClick={() => addSuggestedTag(tag)}>
                          ＋ #{tag}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className={`editor-panes mode-${previewMode}`}>
                {previewMode !== 'preview' && (
                  <section className="pane pane-edit">
                    <textarea
                      value={draft.content}
                      onChange={(e) => updateDraft({ content: e.target.value })}
                      placeholder={'在这里输入 Markdown 正文…\n\n# 一级标题\n**加粗**、*斜体*、`行内代码`\n- 列表项\n> 引用\n\n支持 GFM 表格与任务列表。'}
                      spellCheck={false}
                      aria-label="Markdown 正文"
                    />
                  </section>
                )}
                {previewMode !== 'edit' && (
                  <section className="pane pane-preview">
                    {draft.content.trim() ? (
                      <article className="markdown-body" dangerouslySetInnerHTML={{ __html: previewHtml }} />
                    ) : (
                      <div className="preview-empty">
                        <p>预览区</p>
                        <span>在左侧写下 Markdown，这里会实时呈现排版效果。</span>
                      </div>
                    )}
                  </section>
                )}
              </div>
            </>
          )}
        </main>
      </div>

      {toast && (
        <div key={toast.id} className={`toast toast-${toast.type}`} role="status">
          {toast.text}
        </div>
      )}
    </AppShell>
  );
}
