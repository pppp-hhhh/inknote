import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createTestContext, registerUser, type TestContext, type TestUser } from './helpers.js';

async function createNote(agent: TestUser['agent'], payload: Record<string, unknown>): Promise<Record<string, unknown>> {
  const res = await agent.post('/api/notes').send(payload);
  expect(res.status).toBe(201);
  return res.body.note as Record<string, unknown>;
}

describe('笔记接口 /api/notes', () => {
  let ctx: TestContext;
  let alice: TestUser;
  let bob: TestUser;

  beforeEach(async () => {
    ctx = await createTestContext();
    alice = await registerUser(ctx.app, 'alice@example.com', 'Password123', 'Alice');
    bob = await registerUser(ctx.app, 'bob@example.com', 'Password123', 'Bob');
  });

  afterEach(() => ctx.cleanup());

  it('未登录访问笔记接口一律返回 401', async () => {
    const anonymous = request(ctx.app);
    expect((await anonymous.get('/api/notes')).status).toBe(401);
    expect((await anonymous.post('/api/notes').send({ title: 'x' })).status).toBe(401);
    expect((await anonymous.get('/api/notes/some-id')).status).toBe(401);
    expect((await anonymous.get('/api/notes/some-id/export')).status).toBe(401);
    expect((await anonymous.post('/api/notes/some-id/ai/summarize')).status).toBe(401);
  });

  it('创建笔记：默认值正确，标签会去重、去 # 前缀并去除空项', async () => {
    const note = await createNote(alice.agent, {
      title: '  第一篇笔记  ',
      content: '# 你好\n\n正文内容',
      tags: [' #学习', '学习', '前端 ', '', 'FRONTEND', 'frontend'],
    });
    expect(note.title).toBe('第一篇笔记');
    expect(note.content).toBe('# 你好\n\n正文内容');
    expect(note.tags).toEqual(['学习', '前端', 'FRONTEND']);
    expect(note.pinned).toBe(false);
    expect(note.isPublic).toBe(false);
    expect(note.shareId).toBeNull();
    expect(note.aiSummary).toBeNull();
    expect(typeof note.id).toBe('string');

    const minimal = await createNote(alice.agent, { title: '只有标题' });
    expect(minimal.content).toBe('');
    expect(minimal.tags).toEqual([]);
  });

  it('创建与更新校验：空标题、超长标题、超多标签、超长标签、非布尔 pinned 返回 400', async () => {
    const badCreatePayloads = [
      { title: '   ' },
      { title: 'x'.repeat(121) },
      { title: 'ok', tags: ['1', '2', '3', '4', '5', '6', '7', '8', '9'] },
      { title: 'ok', tags: ['x'.repeat(21)] },
    ];
    for (const payload of badCreatePayloads) {
      const res = await alice.agent.post('/api/notes').send(payload);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    }
    const note = await createNote(alice.agent, { title: '合法笔记' });
    const badUpdates = [{}, { pinned: 'yes' }, { title: '' }, { title: 'x'.repeat(121) }];
    for (const payload of badUpdates) {
      const res = await alice.agent.put(`/api/notes/${note.id}`).send(payload);
      expect(res.status).toBe(400);
    }
  });

  it('完整 CRUD：创建→读取→更新→置顶→删除后返回 404', async () => {
    const created = await createNote(alice.agent, { title: '旧标题', content: '旧内容', tags: ['旧'] });
    const id = String(created.id);

    const fetched = await alice.agent.get(`/api/notes/${id}`);
    expect(fetched.status).toBe(200);
    expect(fetched.body.note.title).toBe('旧标题');

    const updated = await alice.agent
      .put(`/api/notes/${id}`)
      .send({ title: '新标题', content: '新内容', tags: ['学习', '复盘'], pinned: true });
    expect(updated.status).toBe(200);
    expect(updated.body.note).toMatchObject({ title: '新标题', content: '新内容', tags: ['学习', '复盘'], pinned: true });
    expect(updated.body.note.updatedAt >= created.updatedAt).toBe(true);

    const removed = await alice.agent.delete(`/api/notes/${id}`);
    expect(removed.status).toBe(204);
    expect((await alice.agent.get(`/api/notes/${id}`)).status).toBe(404);
    expect((await alice.agent.delete(`/api/notes/${id}`)).status).toBe(404);
    expect((await alice.agent.put(`/api/notes/${id}`).send({ title: 'x' })).status).toBe(404);
  });

  it('列表排序：置顶优先，其次按更新时间倒序；支持关键词、标签与置顶组合筛选', async () => {
    const a = await createNote(alice.agent, { title: 'Alpha 计划', content: '关于 React 的学习笔记', tags: ['学习', '前端'] });
    await new Promise((r) => setTimeout(r, 5));
    const b = await createNote(alice.agent, { title: 'Beta 复盘', content: 'react 组件设计', tags: ['复盘'] });
    await new Promise((r) => setTimeout(r, 5));
    const c = await createNote(alice.agent, { title: 'Gamma 灵感', content: '周末去爬山', tags: ['灵感'] });
    await alice.agent.put(`/api/notes/${a.id}`).send({ pinned: true });

    const all = await alice.agent.get('/api/notes');
    expect(all.status).toBe(200);
    expect(all.body.notes.map((n: { id: string }) => n.id)).toEqual([a.id, c.id, b.id]);

    const byKeyword = await alice.agent.get('/api/notes').query({ q: 'REACT' });
    expect(byKeyword.body.notes.map((n: { id: string }) => n.id).sort()).toEqual([a.id, b.id].sort());

    const byTitle = await alice.agent.get('/api/notes').query({ q: 'gamma' });
    expect(byTitle.body.notes.map((n: { id: string }) => n.id)).toEqual([c.id]);

    const byTag = await alice.agent.get('/api/notes').query({ tag: '#学习' });
    expect(byTag.body.notes.map((n: { id: string }) => n.id)).toEqual([a.id]);

    const combined = await alice.agent.get('/api/notes').query({ q: 'react', tag: '前端' });
    expect(combined.body.notes.map((n: { id: string }) => n.id)).toEqual([a.id]);

    const pinned = await alice.agent.get('/api/notes').query({ pinned: '1' });
    expect(pinned.body.notes.map((n: { id: string }) => n.id)).toEqual([a.id]);

    const none = await alice.agent.get('/api/notes').query({ q: '不存在的关键词' });
    expect(none.body.notes).toEqual([]);
  });

  it('标签统计返回当前用户各标签的笔记数量', async () => {
    await createNote(alice.agent, { title: 'n1', tags: ['学习', '前端'] });
    await createNote(alice.agent, { title: 'n2', tags: ['学习', '复盘'] });
    await createNote(alice.agent, { title: 'n3', tags: ['学习'] });
    await createNote(bob.agent, { title: 'bob 的笔记', tags: ['学习', '前端', '秘密'] });

    const res = await alice.agent.get('/api/notes/tags');
    expect(res.status).toBe(200);
    expect(res.body.tags).toEqual([
      { name: '学习', count: 3 },
      { name: '复盘', count: 1 },
      { name: '前端', count: 1 },
    ]);
  });

  it('用户数据隔离：Bob 无法读取、修改、删除、分享、导出或摘要 Alice 的笔记', async () => {
    const note = await createNote(alice.agent, { title: 'Alice 的私密笔记', content: 'secret', tags: ['私密'] });
    const id = String(note.id);

    expect((await bob.agent.get('/api/notes')).body.notes).toEqual([]);
    expect((await bob.agent.get('/api/notes/tags')).body.tags).toEqual([]);

    const attempts = [
      await bob.agent.get(`/api/notes/${id}`),
      await bob.agent.put(`/api/notes/${id}`).send({ title: '被篡改', content: 'hacked', pinned: true }),
      await bob.agent.delete(`/api/notes/${id}`),
      await bob.agent.post(`/api/notes/${id}/share`).send({ public: true }),
      await bob.agent.get(`/api/notes/${id}/export`),
      await bob.agent.post(`/api/notes/${id}/ai/summarize`),
    ];
    for (const res of attempts) {
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('NOTE_NOT_FOUND');
    }

    const still = await alice.agent.get(`/api/notes/${id}`);
    expect(still.status).toBe(200);
    expect(still.body.note).toMatchObject({ title: 'Alice 的私密笔记', content: 'secret', pinned: false, isPublic: false });
  });

  it('只读分享：公开后游客可读，取消分享或删除笔记后原链接立即失效', async () => {
    const note = await createNote(alice.agent, { title: '公开文章', content: '# 标题\n\n正文', tags: ['分享'] });
    const id = String(note.id);

    const bad = await alice.agent.post(`/api/notes/${id}/share`).send({ public: 'yes' });
    expect(bad.status).toBe(400);

    const shared = await alice.agent.post(`/api/notes/${id}/share`).send({ public: true });
    expect(shared.status).toBe(200);
    expect(shared.body.note.isPublic).toBe(true);
    const shareId = shared.body.note.shareId as string;
    expect(shareId.length).toBeGreaterThanOrEqual(8);

    const publicRead = await request(ctx.app).get(`/api/public/notes/${shareId}`);
    expect(publicRead.status).toBe(200);
    expect(publicRead.body.note).toMatchObject({
      title: '公开文章',
      content: '# 标题\n\n正文',
      tags: ['分享'],
      authorName: 'Alice',
    });
    expect(publicRead.body.note).not.toHaveProperty('id');
    expect(publicRead.body.note).not.toHaveProperty('shareId');

    const unshared = await alice.agent.post(`/api/notes/${id}/share`).send({ public: false });
    expect(unshared.status).toBe(200);
    expect(unshared.body.note.isPublic).toBe(false);
    expect((await request(ctx.app).get(`/api/public/notes/${shareId}`)).status).toBe(404);

    await alice.agent.post(`/api/notes/${id}/share`).send({ public: true });
    expect((await request(ctx.app).get(`/api/public/notes/${shareId}`)).status).toBe(200);
    await alice.agent.delete(`/api/notes/${id}`);
    expect((await request(ctx.app).get(`/api/public/notes/${shareId}`)).status).toBe(404);
  });

  it('未公开的笔记无法通过分享接口访问，不存在的 shareId 返回 404', async () => {
    const note = await createNote(alice.agent, { title: '私有', content: 'x' });
    expect(note.isPublic).toBe(false);
    const res = await request(ctx.app).get('/api/public/notes/not-exist-id');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('SHARE_NOT_FOUND');
  });

  it('导出 Markdown：返回附件响应头与完整内容，他人无法导出', async () => {
    const note = await createNote(alice.agent, {
      title: '读书/笔记: 2026',
      content: '## 小节\n\n- 要点一\n- 要点二',
      tags: ['读书'],
    });
    const res = await alice.agent.get(`/api/notes/${note.id}/export`);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/markdown');
    expect(res.headers['content-disposition']).toContain("filename*=UTF-8''");
    expect(res.headers['content-disposition']).toContain(encodeURIComponent('读书_笔记_ 2026.md'));
    expect(res.text).toBe('# 读书/笔记: 2026\n\n## 小节\n\n- 要点一\n- 要点二\n');
    expect((await bob.agent.get(`/api/notes/${note.id}/export`)).status).toBe(404);
  });

  it('AI 摘要接口（未配置大模型）：返回本地兜底并写回笔记', async () => {
    const note = await createNote(alice.agent, {
      title: '英语学习计划',
      content: '今天复习了 #英语 阅读，重点是长难句。',
      tags: ['学习'],
    });
    const res = await alice.agent.post(`/api/notes/${note.id}/ai/summarize`);
    expect(res.status).toBe(200);
    expect(res.body.provider).toBe('fallback');
    expect(res.body.fallbackReason).toContain('未配置');
    expect(res.body.summary).toContain('英语学习计划');
    expect(res.body.suggestedTags).toEqual(expect.arrayContaining(['学习', '英语']));

    const refetched = await alice.agent.get(`/api/notes/${note.id}`);
    expect(refetched.body.note.aiSummary).toBe(res.body.summary);
    expect(refetched.body.note.aiSummaryProvider).toBe('fallback');
  });

  it('AI 摘要接口（大模型成功）：返回 provider=llm 并写回摘要', async () => {
    const aiCtx = await createTestContext({
      aiProvider: {
        summarize: async () => ({ summary: '大模型生成的两句摘要。', tags: ['AI 标签', '总结'] }),
      },
    });
    try {
      const user = await registerUser(aiCtx.app, 'ai@example.com', 'Password123', 'AI 用户');
      const created = await user.agent.post('/api/notes').send({ title: 'AI 测试', content: '正文内容' });
      const id = created.body.note.id as string;
      const res = await user.agent.post(`/api/notes/${id}/ai/summarize`);
      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        summary: '大模型生成的两句摘要。',
        suggestedTags: ['AI 标签', '总结'],
        provider: 'llm',
      });
      const refetched = await user.agent.get(`/api/notes/${id}`);
      expect(refetched.body.note.aiSummary).toBe('大模型生成的两句摘要。');
      expect(refetched.body.note.aiSummaryProvider).toBe('llm');
    } finally {
      aiCtx.cleanup();
    }
  });

  it('AI 摘要接口（大模型抛错/超时）：降级为 fallback 且仍返回 200', async () => {
    const failingCtx = await createTestContext({
      aiProvider: {
        summarize: async () => {
          throw new Error('connection refused');
        },
      },
    });
    try {
      const user = await registerUser(failingCtx.app, 'fail@example.com', 'Password123', '失败用户');
      const created = await user.agent.post('/api/notes').send({ title: '失败兜底', content: '正文 #测试' });
      const res = await user.agent.post(`/api/notes/${created.body.note.id}/ai/summarize`);
      expect(res.status).toBe(200);
      expect(res.body.provider).toBe('fallback');
      expect(res.body.fallbackReason).toContain('connection refused');
    } finally {
      failingCtx.cleanup();
    }

    const slowCtx = await createTestContext({
      aiTimeoutMs: 50,
      aiProvider: {
        summarize: () => new Promise((resolve) => setTimeout(() => resolve({ summary: '迟到', tags: [] }), 500)),
      },
    });
    try {
      const user = await registerUser(slowCtx.app, 'slow@example.com', 'Password123', '超时用户');
      const created = await user.agent.post('/api/notes').send({ title: '超时兜底', content: '正文' });
      const res = await user.agent.post(`/api/notes/${created.body.note.id}/ai/summarize`);
      expect(res.status).toBe(200);
      expect(res.body.provider).toBe('fallback');
      expect(res.body.fallbackReason).toContain('超时');
    } finally {
      slowCtx.cleanup();
    }
  });
});
