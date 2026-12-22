import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { api } from './api';
import type { User } from './types';
import AuthPage from './pages/AuthPage';
import WorkspacePage from './pages/WorkspacePage';
import PublicNotePage from './pages/PublicNotePage';
import NotFoundPage from './pages/NotFoundPage';

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  setUser: (user: User | null) => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth 必须在 AuthProvider 内使用');
  return value;
}

function BrandMark() {
  return (
    <span className="brand">
      <span className="brand-seal" aria-hidden="true">
        墨
      </span>
      <span className="brand-text">
        <strong>墨记</strong>
        <small>InkNote</small>
      </span>
    </span>
  );
}

export { BrandMark };

function LoadingScreen() {
  return (
    <div className="loading-screen">
      <div className="loading-seal">墨</div>
      <p>正在打开你的笔记库…</p>
    </div>
  );
}

function App() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    let cancelled = false;
    api
      .me()
      .then((res) => {
        if (!cancelled) setUser(res.user);
      })
      .catch(() => {
        if (!cancelled) setUser(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.logout();
    } catch {
      // 即使请求失败也清理本地登录态
    }
    setUser(null);
    navigate('/login', { replace: true });
  }, [navigate]);

  const value = useMemo<AuthContextValue>(
    () => ({ user, loading, setUser, logout }),
    [user, loading, logout],
  );

  if (loading) return <LoadingScreen />;

  return (
    <AuthContext.Provider value={value}>
      <Routes>
        <Route path="/" element={<Navigate to={user ? '/app' : '/login'} replace />} />
        <Route
          path="/login"
          element={user ? <Navigate to="/app" replace /> : <AuthPage mode="login" />}
        />
        <Route
          path="/register"
          element={user ? <Navigate to="/app" replace /> : <AuthPage mode="register" />}
        />
        <Route path="/app" element={user ? <WorkspacePage /> : <Navigate to="/login" replace />} />
        <Route path="/s/:shareId" element={<PublicNotePage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </AuthContext.Provider>
  );
}

export function AppShell({
  children,
  right,
}: {
  children: ReactNode;
  right?: ReactNode;
}) {
  return (
    <div className="app-shell">
      <header className="topbar">
        <BrandMark />
        <div className="topbar-right">{right}</div>
      </header>
      <div className="app-body">{children}</div>
    </div>
  );
}

export default App;
