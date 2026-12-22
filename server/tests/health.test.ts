import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { COOKIE_NAME, signToken } from '../src/auth/jwt.js';
import { createTestContext, TEST_JWT_SECRET, type TestContext } from './helpers.js';

describe('健康检查与统一错误处理', () => {
  let ctx: TestContext;

  beforeEach(async () => {
    ctx = await createTestContext();
  });

  afterEach(() => ctx.cleanup());

  it('/health 返回服务与数据库状态', async () => {
    const res = await request(ctx.app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'ok', db: 'ok', version: 'test' });
    expect(typeof res.body.uptime).toBe('number');
    expect(Number.isNaN(Date.parse(res.body.time))).toBe(false);
  });

  it('未知 /api 路由返回统一 JSON 404', async () => {
    const res = await request(ctx.app).get('/api/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.headers['content-type']).toContain('application/json');
    expect(res.body).toEqual({ error: { code: 'NOT_FOUND', message: '接口不存在' } });
  });

  it('未知非 API 路由返回 404 HTML 页面', async () => {
    const res = await request(ctx.app).get('/random-page');
    expect(res.status).toBe(404);
    expect(res.headers['content-type']).toContain('text/html');
    expect(res.text).toContain('404');
    expect(res.text).toContain('返回墨记首页');
  });

  it('非法 JSON 请求体返回 400 INVALID_JSON', async () => {
    const res = await request(ctx.app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email": "a@example.com", ');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_JSON');
  });

  it('未预期的服务端异常返回统一 JSON 500 且不泄露堆栈', async () => {
    const brokenCtx = await createTestContext();
    brokenCtx.db.close();
    try {
      const token = signToken('any-user', TEST_JWT_SECRET);
      const res = await request(brokenCtx.app).get('/api/auth/me').set('Cookie', `${COOKIE_NAME}=${token}`);
      expect(res.status).toBe(500);
      expect(res.body).toEqual({ error: { code: 'INTERNAL_ERROR', message: '服务器内部错误，请稍后重试' } });
      expect(JSON.stringify(res.body)).not.toContain('stack');
    } finally {
      brokenCtx.cleanup();
    }
  });

  it('数据库不可用时 /health 返回 503 与 error 状态', async () => {
    const brokenCtx = await createTestContext();
    brokenCtx.db.close();
    try {
      const res = await request(brokenCtx.app).get('/health');
      expect(res.status).toBe(503);
      expect(res.body).toMatchObject({ status: 'error', db: 'error' });
    } finally {
      brokenCtx.cleanup();
    }
  });
});
