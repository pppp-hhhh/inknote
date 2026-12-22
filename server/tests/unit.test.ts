import { describe, expect, it, vi } from 'vitest';
import { hashPassword, verifyPassword } from '../src/auth/password.js';
import { signToken, verifyToken } from '../src/auth/jwt.js';
import { fallbackSummary, fallbackTags, stripMarkdown } from '../src/services/fallback.js';
import { createLlmProvider, summarizeWithFallback } from '../src/services/ai.js';

describe('密码哈希与 JWT（单元）', () => {
  it('scrypt 哈希每次加盐不同，且可正确校验', () => {
    const first = hashPassword('Password123');
    const second = hashPassword('Password123');
    expect(first).not.toBe(second);
    expect(first).not.toContain('Password123');
    expect(first.split(':')).toHaveLength(2);
    expect(verifyPassword('Password123', first)).toBe(true);
    expect(verifyPassword('Password123', second)).toBe(true);
    expect(verifyPassword('WrongPass1', first)).toBe(false);
    expect(verifyPassword('Password123', 'malformed')).toBe(false);
  });

  it('JWT 可签发并校验，错误密钥或坏 token 返回 null', () => {
    const token = signToken('user-1', 'secret-a');
    expect(verifyToken(token, 'secret-a')).toBe('user-1');
    expect(verifyToken(token, 'secret-b')).toBeNull();
    expect(verifyToken('not-a-jwt', 'secret-a')).toBeNull();
  });
});

describe('本地兜底摘要（单元）', () => {
  it('stripMarkdown 去除标题、强调、代码块与链接语法', () => {
    const md = '# 标题\n\n这是 **加粗** 和 `code` 与 [链接](https://example.com)。\n\n```js\nconsole.log(1)\n```\n- 列表项';
    const plain = stripMarkdown(md);
    expect(plain).toContain('标题');
    expect(plain).toContain('加粗');
    expect(plain).toContain('链接');
    expect(plain).not.toContain('**');
    expect(plain).not.toContain('```');
    expect(plain).not.toContain('console.log');
    expect(plain).not.toContain('- 列表项');
  });

  it('fallbackSummary 带标题、截断长文并以省略号结尾', () => {
    const long = '甲'.repeat(200);
    const summary = fallbackSummary('长文测试', long, 120);
    expect(summary.startsWith('《长文测试》')).toBe(true);
    expect(summary.endsWith('…')).toBe(true);
    expect(summary.length).toBeLessThanOrEqual(120 + '《长文测试》'.length + 1);
    expect(fallbackSummary('空笔记', '')).toContain('暂无正文');
  });

  it('fallbackTags 保留已有标签、提取 #标签 与主题词，并去重截断', () => {
    const tags = fallbackTags(
      '英语学习计划',
      '今天复习了 #考研 英语阅读，用 React 和 TypeScript 写了一个复习工具。',
      ['学习', '前端'],
    );
    expect(tags).toContain('学习');
    expect(tags).toContain('前端');
    expect(tags).toContain('考研');
    expect(tags).toContain('英语');
    expect(tags.length).toBeLessThanOrEqual(5);
    expect(new Set(tags.map((t) => t.toLowerCase())).size).toBe(tags.length);
  });
});

describe('AI 提供方与超时兜底（单元）', () => {
  it('解析 OpenAI 兼容响应（含 ```json 代码块包裹）', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [{ message: { content: '```json\n{"summary":"这是摘要","tags":["学习","计划"]}\n```' } }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);
    const provider = createLlmProvider({ apiKey: 'k-test', baseUrl: 'https://llm.example/v1/', model: 'm1' });
    const result = await provider.summarize({ title: 'T', content: 'C', tags: [] });
    expect(result).toEqual({ summary: '这是摘要', tags: ['学习', '计划'] });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://llm.example/v1/chat/completions');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer k-test');
    vi.unstubAllGlobals();
  });

  it('AI 接口返回非 2xx 时抛出错误，由兜底逻辑接管', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('bad gateway', { status: 502 })));
    const provider = createLlmProvider({ apiKey: 'k-test', baseUrl: 'https://llm.example/v1', model: 'm1' });
    const result = await summarizeWithFallback(
      { title: '标题', content: '正文内容', tags: [] },
      { provider, timeoutMs: 2000 },
    );
    expect(result.provider).toBe('fallback');
    expect(result.fallbackReason).toContain('HTTP 502');
    expect(result.summary).toContain('标题');
    vi.unstubAllGlobals();
  });

  it('AI 响应超时（超过 timeoutMs）自动降级为本地摘要', async () => {
    const slowProvider = {
      summarize: () => new Promise<{ summary: string; tags: string[] }>((resolve) => setTimeout(() => resolve({ summary: '迟到', tags: [] }), 500)),
    };
    const started = Date.now();
    const result = await summarizeWithFallback(
      { title: '超时测试', content: '正文', tags: [] },
      { provider: slowProvider, timeoutMs: 40 },
    );
    const elapsed = Date.now() - started;
    expect(result.provider).toBe('fallback');
    expect(result.fallbackReason).toContain('超时');
    expect(result.summary).toContain('超时测试');
    expect(elapsed).toBeLessThan(400);
  });

  it('未配置 AI 服务时直接返回本地兜底及原因', async () => {
    const result = await summarizeWithFallback(
      { title: '无密钥', content: '今天学习 #算法', tags: ['学习'] },
      { provider: null, timeoutMs: 1000 },
    );
    expect(result.provider).toBe('fallback');
    expect(result.fallbackReason).toContain('未配置');
    expect(result.suggestedTags).toContain('算法');
  });
});
