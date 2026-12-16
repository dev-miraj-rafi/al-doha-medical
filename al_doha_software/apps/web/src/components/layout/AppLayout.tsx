import { NavLink, Outlet } from "react-router-dom";
import {
  Activity,
  Camera,
  Cpu,
  Database,
  FileSpreadsheet,
  Fingerprint,
  LayoutDashboard,
  LogOut,
  Moon,
  ScanLine,
  ShieldCheck,
  Sun,
  UserCircle,
  UserCheck,
  UserPlus,
  Users,
  Wallet,
} from "lucide-react";
import { PERMISSIONS, type PermissionCode } from "@aldoha/shared";
import { useAuth } from "../../lib/authContext";
import { Button } from "../ui/Primitives";

interface NavItem {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  perm?: PermissionCode;
  anyPerms?: PermissionCode[];
}

const NAV_ITEMS: NavItem[] = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard, perm: PERMISSIONS.DASHBOARD_VIEW },
  { to: "/patients/new", label: "Add Patient", icon: UserPlus, perm: PERMISSIONS.CASE_CREATE },
  { to: "/reports", label: "Report List", icon: FileSpreadsheet, perm: PERMISSIONS.CASE_VIEW },
  {
    to: "/attachments/photos",
    label: "Photo Management",
    icon: Camera,
    perm: PERMISSIONS.ATTACHMENT_VIEW,
  },
  {
    to: "/attachments/fingerprints",
    label: "Fingerprints",
    icon: Fingerprint,
    perm: PERMISSIONS.ATTACHMENT_VIEW,
  },
  {
    to: "/attachments/xrays",
    label: "X-Ray Management",
    icon: ScanLine,
    perm: PERMISSIONS.ATTACHMENT_VIEW,
  },
  {
    to: "/saudi-final",
    label: "Saudi Final",
    icon: Camera,
    anyPerms: [PERMISSIONS.SAUDI_FINAL_CAPTURE, PERMISSIONS.SAUDI_FINAL_MANAGE],
  },
  { to: "/master-data", label: "Master Data", icon: Database, perm: PERMISSIONS.MASTER_VIEW },
  { to: "/accounts", label: "Accounts", icon: Wallet, perm: PERMISSIONS.ACCOUNTS_VIEW },
  { to: "/hr", label: "HR & Payroll", icon: UserCheck, perm: PERMISSIONS.HR_VIEW },
  { to: "/bridge", label: "Bridge & Devices", icon: Cpu, perm: PERMISSIONS.SYSTEM_HEALTH_VIEW },
  { to: "/users", label: "Users & Resets", icon: Users, perm: PERMISSIONS.USER_MANAGE },
  {
    to: "/audit-logs",
    label: "Audit Logs",
    icon: ShieldCheck,
    anyPerms: [PERMISSIONS.AUDIT_VIEW_ALL, PERMISSIONS.AUDIT_VIEW_OPS],
  },
  { to: "/profile", label: "My Profile & Theme", icon: UserCircle },
];

export function AppLayout() {
  const { user, hasPermission, logout, setTheme } = useAuth();

  if (!user) return null;

  const visibleNav = NAV_ITEMS.filter((item) => {
    if (item.perm) return hasPermission(item.perm);
    if (item.anyPerms) return item.anyPerms.some((p) => hasPermission(p));
    return true;
  });

  const nextTheme = user.themePreference === "THEME_LIGHT" ? "THEME_DARK" : "THEME_LIGHT";

  return (
    <div className="flex min-h-screen bg-app text-ink">
      <aside
        className="flex w-60 shrink-0 flex-col border-r border-subtle"
        style={{ backgroundColor: "var(--bg-sidebar)", color: "var(--text-sidebar)" }}
      >
        <div className="flex items-center gap-2.5 border-b border-white/10 px-4 py-4">
          <Activity className="h-5 w-5 text-teal-400" />
          <div>
            <div className="text-sm font-bold leading-tight">AL Doha Medical</div>
            <div className="text-[11px] opacity-75">Center Management</div>
          </div>
        </div>

        <nav className="flex-1 space-y-1 p-3">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === "/"}
                className={({ isActive }) =>
                  `flex items-center gap-2.5 rounded-md px-3 py-2 text-sm transition-colors ${
                    isActive
                      ? "bg-accent text-accent-fg font-medium"
                      : "hover:bg-white/10 opacity-90"
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="border-t border-white/10 p-3 text-xs opacity-75">
          Step 7 · Saudi Final R2
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 items-center justify-between border-b border-subtle bg-header px-6">
          <div className="text-sm font-medium text-muted">
            {user.roleName} &middot; <span className="text-ink">{user.fullName}</span>
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void setTheme(nextTheme)}
              title="Switch Theme"
            >
              {user.themePreference === "THEME_LIGHT" ? (
                <>
                  <Moon className="h-3.5 w-3.5" />
                  <span>Dark Theme</span>
                </>
              ) : (
                <>
                  <Sun className="h-3.5 w-3.5" />
                  <span>Light Theme</span>
                </>
              )}
            </Button>

            <Button variant="ghost" size="sm" onClick={() => void logout()}>
              <LogOut className="h-3.5 w-3.5" />
              <span>Logout</span>
            </Button>
          </div>
        </header>

        <main className="flex-1 p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
