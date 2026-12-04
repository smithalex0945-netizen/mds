"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { api, fetchMe, getStoredUser, login as apiLogin, logout as apiLogout, type AuthUser, type Branch } from "./api";

interface AuthState {
  user: AuthUser | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    async function restore() {
      const stored = getStoredUser();
      if (!stored) {
        if (!cancelled) setLoading(false);
        return;
      }
      try {
        const me = await fetchMe();
        if (!cancelled) setUser(me);
      } catch {
        if (!cancelled) setUser(null);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void restore();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (loading) return;
    const pathname = window.location.pathname;
    if (!user && pathname !== "/login") window.location.replace("/login");
    if (user && pathname === "/login") window.location.replace("/");
  }, [loading, user]);

  const login = useCallback(async (email: string, password: string) => {
    const loggedIn = await apiLogin(email, password);
    setUser(loggedIn);
  }, []);

  const logout = useCallback(async () => {
    await apiLogout();
    setUser(null);
    window.location.replace("/login");
  }, []);

  const value = useMemo(() => ({ user, loading, login, logout }), [user, loading, login, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}

interface BranchState {
  branches: Branch[];
  selectedBranchId: string;
  setSelectedBranchId: (id: string) => void;
  loading: boolean;
}

const BranchContext = createContext<BranchState | null>(null);
const BRANCH_KEY = "mds.branchId";

export function BranchProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [branches, setBranches] = useState<Branch[]>([]);
  const [selectedBranchId, setSelectedBranchIdState] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!user) {
      setBranches([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    api
      .branches()
      .then((result) => {
        if (cancelled) return;
        const visible = user.role === "OWNER" || !user.branchId ? result.data : result.data.filter((b) => b.id === user.branchId);
        setBranches(visible);
        const stored = window.localStorage.getItem(BRANCH_KEY);
        const initial = user.branchId ?? (stored && visible.some((b) => b.id === stored) ? stored : visible[0]?.id ?? "");
        setSelectedBranchIdState(initial);
      })
      .catch(() => {
        if (!cancelled) setBranches([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  const setSelectedBranchId = useCallback((id: string) => {
    setSelectedBranchIdState(id);
    window.localStorage.setItem(BRANCH_KEY, id);
  }, []);

  const value = useMemo(
    () => ({ branches, selectedBranchId, setSelectedBranchId, loading }),
    [branches, selectedBranchId, setSelectedBranchId, loading],
  );
  return <BranchContext.Provider value={value}>{children}</BranchContext.Provider>;
}

export function useBranch(): BranchState {
  const ctx = useContext(BranchContext);
  if (!ctx) throw new Error("useBranch must be used inside BranchProvider");
  return ctx;
}

export function canWrite(user: AuthUser | null): boolean {
  return user?.role === "OWNER" || user?.role === "BRANCH_MANAGER" || user?.role === "FRONT_DESK";
}

export function canAdmin(user: AuthUser | null): boolean {
  return user?.role === "OWNER" || user?.role === "BRANCH_MANAGER";
}
