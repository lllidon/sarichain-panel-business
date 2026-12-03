import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, clearTokens, hasRefreshToken, setTokens } from '../lib/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [business, setBusiness] = useState(null);
  const [loading, setLoading] = useState(true);

  const acceptSession = useCallback(async (session) => {
    setTokens(session);
    const actor = await api.get('/auth/me');
    setUser(actor);
    setBusiness(session.business || null);
    return actor;
  }, []);

  useEffect(() => {
    let active = true;
    async function restore() {
      if (!hasRefreshToken()) {
        setLoading(false);
        return;
      }
      try {
        const session = await api.refresh();
        const actor = await api.get('/auth/me');
        if (active) {
          setUser(actor);
          setBusiness(session.business || null);
        }
      } catch {
        clearTokens();
        if (active) {
          setUser(null);
          setBusiness(null);
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    restore();
    return () => { active = false; };
  }, []);

  const login = useCallback(async ({ mode, businessId, username, password, coreToken }) => {
    const session = mode === 'core'
      ? await api.post('/auth/core-session', {}, {
          auth: false,
          headers: { Authorization: `Bearer ${coreToken.trim()}` },
        })
      : await api.post('/auth/login', { businessId: businessId.trim(), username: username.trim(), password }, { auth: false });
    await acceptSession(session);
    return session;
  }, [acceptSession]);

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout', {});
    } catch {
      // The local session is cleared even when the network is unavailable.
    }
    clearTokens();
    setUser(null);
    setBusiness(null);
  }, []);

  const can = useCallback((permission) => {
    if (!user) return false;
    return user.permissions?.includes('*') || user.permissions?.includes(permission) || false;
  }, [user]);

  const value = useMemo(() => ({
    user, business, loading, login, logout, can, setUser,
  }), [user, business, loading, login, logout, can]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}