import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import type { PermissionCode, RoleCode } from "@aldoha/shared";
import { apiFetch, setCsrfToken } from "./api";

export interface AuthUser {
  id: string;
  username: string;
  fullName: string;
  roleCode: RoleCode;
  roleName: string;
  permissions: PermissionCode[];
}

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  hasPermission: (perm: PermissionCode) => boolean;
  login: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshMe: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshMe = useCallback(async () => {
    try {
      const data = await apiFetch<{ user: AuthUser; csrfToken: string }>("/api/auth/me");
      setCsrfToken(data.csrfToken);
      setUser(data.user);
    } catch {
      setCsrfToken(null);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshMe();
  }, [refreshMe]);

  const login = useCallback(async (username: string, password: string) => {
    const data = await apiFetch<{ user: AuthUser; csrfToken: string }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    });
    setCsrfToken(data.csrfToken);
    setUser(data.user);
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiFetch("/api/auth/logout", { method: "POST" });
    } finally {
      setCsrfToken(null);
      setUser(null);
    }
  }, []);

  const hasPermission = useCallback(
    (perm: PermissionCode) => Boolean(user?.permissions.includes(perm)),
    [user]
  );

  return (
    <AuthContext.Provider value={{ user, loading, hasPermission, login, logout, refreshMe }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
