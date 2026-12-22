import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { signToken } from '../src/auth/jwt.js';
import { COOKIE_NAME } from '../src/auth/jwt.js';
import { createTestContext, registerUser, TEST_JWT_SECRET, type TestContext } from './helpers.js';

describe('认证接口 /api/auth', () => {
  let ctx: TestContext;

  beforeEach(async () => {
    ctx = await createTestContext();
  });

  afterEach(() => ctx.cleanup());

  it('注册成功返回 201、用户信息与 HttpOnly Cookie，且不泄露密码哈希', async () => {
    const agent = request.agent(ctx.app);
    const res = await agent
      .post('/api/auth/register')
      .send({ email: 'NewUser@Example.com', password: 'Password123', name: ' 新用户 ' });
    expect(res.status).toBe(201);
    expect(res.body.user).toMatchObject({ email: 'newuser@example.com', name: '新用户' });
    expect(JSON.stringify(res.body)).not.toContain('password');
    const cookies = res.headers['set-cookie'] as unknown as string[];
    expect(cookies.some((c) => c.startsWith(`${COOKIE_NAME}=`) && c.includes('HttpOnly'))).toBe(true);

    const me = await agent.get('/api/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe('newuser@example.com');
  });

  it('密码以 scrypt 哈希存储，不落明文', async () => {
    const { user } = await registerUser(ctx.app, 'hash@example.com', 'Password123', 'Hash');
    const result = await ctx.db.execute({ sql: 'SELECT password_hash FROM users WHERE id = ?', args: [user.id] });
    const stored = String(result.rows[0].password_hash);
    expect(stored).not.toContain('Password123');
    expect(stored).toMatch(/^[0-9a-f]{32}:[0-9a-f]{128}$/);
  });

  it('重复邮箱（忽略大小写）返回 409 EMAIL_TAKEN', async () => {
    await registerUser(ctx.app, 'dup@example.com');
    const res = await request(ctx.app)
      .post('/api/auth/register')
      .send({ email: 'DUP@example.com', password: 'Password123', name: '重复' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EMAIL_TAKEN');
  });

  it('非法邮箱、短密码、空昵称返回 400 VALIDATION_ERROR', async () => {
    const cases = [
      { email: 'not-an-email', password: 'Password123', name: 'A' },
      { email: 'a@example.com', password: 'short', name: 'A' },
      { email: 'a@example.com', password: 'Password123', name: '   ' },
    ];
    for (const body of cases) {
      const res = await request(ctx.app).post('/api/auth/register').send(body);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    }
  });

  it('错误密码登录返回 401，正确密码登录返回 200 并可访问 /me', async () => {
    await registerUser(ctx.app, 'login@example.com', 'Password123', 'Login');
    const wrong = await request(ctx.app)
      .post('/api/auth/login')
      .send({ email: 'login@example.com', password: 'WrongPass1' });
    expect(wrong.status).toBe(401);
    expect(wrong.body.error.code).toBe('INVALID_CREDENTIALS');

    const unknown = await request(ctx.app)
      .post('/api/auth/login')
      .send({ email: 'nobody@example.com', password: 'Password123' });
    expect(unknown.status).toBe(401);

    const agent = request.agent(ctx.app);
    const ok = await agent.post('/api/auth/login').send({ email: 'LOGIN@example.com', password: 'Password123' });
    expect(ok.status).toBe(200);
    expect(ok.body.user.name).toBe('Login');
    const me = await agent.get('/api/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe('login@example.com');
  });

  it('未登录访问 /api/auth/me 返回 401，退出登录后 Cookie 失效', async () => {
    const anonymous = await request(ctx.app).get('/api/auth/me');
    expect(anonymous.status).toBe(401);
    expect(anonymous.body.error.code).toBe('UNAUTHORIZED');

    const { agent } = await registerUser(ctx.app, 'logout@example.com');
    expect((await agent.get('/api/auth/me')).status).toBe(200);
    const logout = await agent.post('/api/auth/logout');
    expect(logout.status).toBe(204);
    const after = await agent.get('/api/auth/me');
    expect(after.status).toBe(401);
  });

  it('伪造或错误签名的 token 不被接受', async () => {
    const forged = signToken('some-user', 'wrong-secret');
    const res = await request(ctx.app).get('/api/auth/me').set('Cookie', `${COOKIE_NAME}=${forged}`);
    expect(res.status).toBe(401);
    const validButGhost = signToken('ghost-user', TEST_JWT_SECRET);
    const res2 = await request(ctx.app).get('/api/auth/me').set('Cookie', `${COOKIE_NAME}=${validButGhost}`);
    expect(res2.status).toBe(401);
  });
});
