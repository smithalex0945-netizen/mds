import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { ApiError, api, setSessionExpiredHandler } from "../api/client";
import type { AuthUser } from "../api/types";
import { clearAuth, getStoredAuth } from "./authStorage";

interface AuthState {
  user: AuthUser | null;
  loading: boolean;
  offlineRestore: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [offlineRestore, setOfflineRestore] = useState(false);

  useEffect(() => {
    setSessionExpiredHandler(() => {
      setUser(null);
      setOfflineRestore(false);
    });
    return () => setSessionExpiredHandler(undefined);
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function restore() {
      const stored = await getStoredAuth();
      if (!stored) {
        if (!cancelled) setLoading(false);
        return;
      }
      if (stored.user.role !== "INSTRUCTOR") {
        await clearAuth();
        if (!cancelled) setLoading(false);
        return;
      }
      try {
        const me = await api.me();
        if (me.role !== "INSTRUCTOR") {
          await api.logout();
          if (!cancelled) setUser(null);
          return;
        }
        if (!cancelled) {
          setUser(me);
          setOfflineRestore(false);
        }
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          await clearAuth();
          if (!cancelled) setUser(null);
        } else if (!cancelled) {
          // Keep the cached instructor session for active-lesson recovery when
          // the phone is offline at launch; API calls will refresh on reconnect.
          setUser(stored.user);
          setOfflineRestore(true);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void restore();
    return () => {
      cancelled = true;
    };
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const loggedIn = await api.login(email, password);
    if (loggedIn.role !== "INSTRUCTOR") {
      await api.logout();
      throw new Error("This app is for instructors. Sign in with an instructor account.");
    }
    setUser(loggedIn);
    setOfflineRestore(false);
  }, []);

  const logout = useCallback(async () => {
    await api.logout();
    setUser(null);
    setOfflineRestore(false);
  }, []);

  const value = useMemo(
    () => ({ user, loading, offlineRestore, login, logout }),
    [user, loading, offlineRestore, login, logout],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
