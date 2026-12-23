/**
 * 无服务器函数冒烟测试：不启动 server/dist/index.js，而是直接加载 Vercel 函数入口 api/[...path].js，
 * 通过真实 HTTP 请求验证 健康检查 / 自动种子 / 登录 Cookie / 笔记 CRUD / AI 兜底 / 分享 / 导出。
 * 运行前需先执行 `npm run build`。
 */
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const handlerFile = path.join(root, 'api', '[...path].js');

if (!fs.existsSync(path.join(root, 'server', 'dist', 'app.js'))) {
  console.error('未找到 server/dist，请先执行 npm run build');
  process.exit(1);
}

const dbFile = path.join(os.tmpdir(), `inknote-serverless-${Date.now()}.db`);
process.env.NODE_ENV = 'production';
process.env.VERCEL = '1';
process.env.JWT_SECRET = 'serverless-smoke-secret-0123456789';
process.env.DATABASE_URL = `file:${dbFile}`;
process.env.AUTO_SEED = 'true';
delete process.env.AI_API_KEY;

const { default: handler } = await import(pathToFileURL(handlerFile).href);
const server = http.createServer((req, res) => {
  void handler(req, res);
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const { port } = server.address();
const base = `http://127.0.0.1:${port}`;

let failures = 0;
function check(name, condition, detail = '') {
  if (condition) {
    console.log(`  ✓ ${name}`);
  } else {
    failures += 1;
    console.error(`  ✗ ${name}${detail ? ` -> ${detail}` : ''}`);
  }
}

async function request(pathname, options = {}) {
  const response = await fetch(`${base}${pathname}`, options);
  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return { response, data, text };
}

try {
  let r = await request('/api/health');
  check(
    '/api/health 返回 200 且 status=ok、db=ok',
    r.response.status === 200 && r.data?.status === 'ok' && r.data?.db === 'ok',
    JSON.stringify(r.data),
  );

  r = await request('/api/not-exist');
  check(
    '未知 /api 路由返回统一 JSON 404',
    r.response.status === 404 && r.data?.error?.code === 'NOT_FOUND',
    JSON.stringify(r.data),
  );

  r = await request('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'demo@inknote.dev', password: 'Demo@123456' }),
  });
  check(
    '空库自动写入种子数据，演示账号可登录',
    r.response.status === 200 && r.data?.user?.email === 'demo@inknote.dev',
    JSON.stringify(r.data),
  );
  const setCookie = r.response.headers.get('set-cookie') ?? '';
  check(
    '生产环境 Set-Cookie 包含 HttpOnly 与 Secure',
    /HttpOnly/i.test(setCookie) && /Secure/i.test(setCookie),
    setCookie,
  );
  const cookie = setCookie.split(';')[0];

  r = await request('/api/notes', { headers: { cookie } });
  check(
    '携带 Cookie 可读取 4 条种子笔记',
    r.response.status === 200 && r.data?.notes?.length === 4,
    JSON.stringify(r.data).slice(0, 160),
  );

  r = await request('/api/notes', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', cookie },
    body: JSON.stringify({
      title: 'Serverless 冒烟测试',
      content: '# 无服务器部署\n\n**Vercel Functions** + Turso。',
      tags: ['部署', '测试'],
    }),
  });
  check('创建笔记返回 201', r.response.status === 201 && Boolean(r.data?.note?.id), JSON.stringify(r.data));
  const noteId = r.data?.note?.id;

  r = await request(`/api/notes/${noteId}/ai/summarize`, { method: 'POST', headers: { cookie } });
  check(
    '未配置 AI_API_KEY 时返回本地兜底摘要',
    r.response.status === 200 &&
      r.data?.provider === 'fallback' &&
      typeof r.data?.summary === 'string' &&
      Array.isArray(r.data?.suggestedTags),
    JSON.stringify(r.data),
  );

  r = await request(`/api/notes/${noteId}/share`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', cookie },
    body: JSON.stringify({ public: true }),
  });
  const shareId = r.data?.note?.shareId;
  check(
    '开启公开分享获得 shareId',
    r.response.status === 200 && typeof shareId === 'string' && shareId.length > 0,
    JSON.stringify(r.data),
  );

  r = await request(`/api/public/notes/${shareId}`);
  check(
    '游客无需 Cookie 可读取公开分享笔记',
    r.response.status === 200 && r.data?.note?.title === 'Serverless 冒烟测试',
    JSON.stringify(r.data),
  );

  r = await request(`/api/notes/${noteId}/export`, { headers: { cookie } });
  check(
    '导出 Markdown 附件内容正常',
    r.response.status === 200 && r.text.includes('# Serverless 冒烟测试'),
  );

  r = await request(`/api/public/notes/${shareId}`, { method: 'DELETE' });
  check('公开接口不接受未定义方法', r.response.status === 404 || r.response.status === 405);
} finally {
  await new Promise((resolve) => server.close(resolve));
  for (const suffix of ['', '-shm', '-wal']) {
    try {
      fs.rmSync(`${dbFile}${suffix}`);
    } catch {
      // ignore
    }
  }
}

if (failures > 0) {
  console.error(`Serverless 冒烟测试失败：${failures} 项未通过`);
  process.exit(1);
}
console.log('Serverless 冒烟测试全部通过');
