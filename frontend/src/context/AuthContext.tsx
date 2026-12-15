import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { AuthUser } from '../types/erp';
import { ApiError, setSessionExpiredHandler, tokenStore } from '../lib/api';
import { fetchCurrentUser, login, logout } from '../lib/auth';

export type AuthStatus = 'loading' | 'authenticated' | 'anonymous';

interface AuthContextValue {
  user: AuthUser | null;
  status: AuthStatus;
  /** A message to show on the sign-in page (e.g. "Your session has expired"). */
  notice: string | null;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  clearNotice: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  // If we hold a refresh token from an earlier visit, work out who it belongs to before showing anything.
  const [status, setStatus] = useState<AuthStatus>(() => (tokenStore.getRefresh() ? 'loading' : 'anonymous'));
  const [notice, setNotice] = useState<string | null>(null);

  // The API client calls this when the refresh token is rejected (expired, revoked, account deactivated).
  useEffect(() => {
    setSessionExpiredHandler(() => {
      setUser(null);
      setStatus('anonymous');
      setNotice('Your session has expired. Please sign in again.');
    });
    return () => setSessionExpiredHandler(null);
  }, []);

  // Restore the session after a page reload.
  useEffect(() => {
    if (!tokenStore.getRefresh()) return;
    let cancelled = false;
    fetchCurrentUser()
      .then((u) => {
        if (cancelled) return;
        setUser(u);
        setStatus('authenticated');
      })
      .catch((err) => {
        if (cancelled) return;
        setUser(null);
        setStatus('anonymous');
        // An expired/revoked token already set its own notice through the handler above.
        if (err instanceof ApiError && err.status !== 401) setNotice(err.message);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    const signedIn = await login(email, password); // throws ApiError on bad credentials
    setNotice(null);
    setUser(signedIn);
    setStatus('authenticated');
  }, []);

  const signOut = useCallback(async () => {
    await logout();
    setUser(null);
    setStatus('anonymous');
    setNotice(null);
  }, []);

  const clearNotice = useCallback(() => setNotice(null), []);

  const value = useMemo(
    () => ({ user, status, notice, signIn, signOut, clearNotice }),
    [user, status, notice, signIn, signOut, clearNotice]
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>.');
  return ctx;
}
