import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, ApiError } from '../api';
import { useAuth } from '../App';

export default function AuthPage({ mode }: { mode: 'login' | 'register' }) {
  const { setUser } = useAuth();
  const navigate = useNavigate();
  const isLogin = mode === 'login';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError('');
    if (!isLogin && password.length < 8) {
      setError('密码至少需要 8 位');
      return;
    }
    setSubmitting(true);
    try {
      const result = isLogin
        ? await api.login({ email: email.trim(), password })
        : await api.register({ email: email.trim(), password, name: name.trim() });
      setUser(result.user);
      navigate('/app', { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '操作失败，请稍后重试');
    } finally {
      setSubmitting(false);
    }
  }

  function fillDemo() {
    setEmail('demo@inknote.dev');
    setPassword('Demo@123456');
    setError('');
  }

  return (
    <div className="auth-page">
      <section className="auth-hero">
        <div className="auth-brand">
          <span className="brand-seal large" aria-hidden="true">
            墨
          </span>
          <div>
            <h1>墨记 InkNote</h1>
            <p className="auth-slogan">把灵感写下来，它才会长大。</p>
          </div>
        </div>
        <ul className="auth-features">
          <li>
            <span className="feature-icon">✎</span>
            <div>
              <strong>专注 Markdown 写作</strong>
              <p>实时预览、标签分类、置顶与关键词搜索，笔记再多也能快速找到。</p>
            </div>
          </li>
          <li>
            <span className="feature-icon">✦</span>
            <div>
              <strong>AI 摘要与标签建议</strong>
              <p>一键提炼要点；大模型超时或不可用时自动切换本地兜底，不打断写作。</p>
            </div>
          </li>
          <li>
            <span className="feature-icon">↗</span>
            <div>
              <strong>只读分享与 Markdown 导出</strong>
              <p>把某一篇笔记变成公开链接发给同学，也可以随时导出为 .md 文件。</p>
            </div>
          </li>
        </ul>
        <p className="auth-hero-foot">为大学生与个人创作者打造的轻量知识库 · 数据仅自己可见</p>
      </section>

      <section className="auth-panel">
        <form className="auth-card" onSubmit={handleSubmit}>
          <div className="auth-card-head">
            <h2>{isLogin ? '欢迎回来' : '创建你的笔记库'}</h2>
            <p>{isLogin ? '登录后继续书写与整理你的笔记' : '30 秒完成注册，马上开始第一篇 Markdown 笔记'}</p>
          </div>

          {error && (
            <div className="form-error" role="alert">
              {error}
            </div>
          )}

          {!isLogin && (
            <label className="field">
              <span>昵称</span>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="例如：小墨"
                maxLength={30}
                required
                autoComplete="nickname"
              />
            </label>
          )}

          <label className="field">
            <span>邮箱</span>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              required
              autoComplete="email"
            />
          </label>

          <label className="field">
            <span>密码</span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={isLogin ? '输入密码' : '至少 8 位'}
              minLength={isLogin ? 1 : 8}
              required
              autoComplete={isLogin ? 'current-password' : 'new-password'}
            />
          </label>

          <button className="btn btn-primary btn-block" type="submit" disabled={submitting}>
            {submitting ? '请稍候…' : isLogin ? '登录' : '注册并进入'}
          </button>

          {isLogin && (
            <button type="button" className="demo-hint" onClick={fillDemo}>
              <span>演示账号</span>
              <code>demo@inknote.dev / Demo@123456</code>
              <em>点击自动填入</em>
            </button>
          )}

          <p className="auth-switch">
            {isLogin ? (
              <>
                还没有账号？<Link to="/register">免费注册</Link>
              </>
            ) : (
              <>
                已有账号？<Link to="/login">直接登录</Link>
              </>
            )}
          </p>
        </form>
      </section>
    </div>
  );
}
