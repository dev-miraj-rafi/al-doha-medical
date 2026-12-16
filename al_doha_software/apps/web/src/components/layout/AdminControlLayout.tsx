import { Link, NavLink, Outlet } from "react-router-dom";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Cpu,
  Database,
  HardDrive,
  LogOut,
  Settings2,
  ShieldCheck,
  Terminal,
  Users,
} from "lucide-react";
import { useAuth } from "../../lib/authContext";
import { Alert, Button } from "../ui/Primitives";

const ADMIN_NAV = [
  { to: "/admin-control", label: "System & Security", icon: Terminal, end: true },
  { to: "/admin-control/users", label: "Users & Resets", icon: Users, end: false },
  { to: "/admin-control/master-data", label: "Master Data & Prices", icon: Database, end: false },
  { to: "/admin-control/bridge", label: "Bridge & Sync", icon: Cpu, end: false },
  { to: "/admin-control/config", label: "Branding & QR Config", icon: Settings2, end: false },
  { to: "/admin-control/backups", label: "Storage & Backups", icon: HardDrive, end: false },
  { to: "/admin-control/errors", label: "Application Errors", icon: AlertTriangle, end: false },
  { to: "/admin-control/audit-logs", label: "Audit Logs", icon: ShieldCheck, end: false },
];

export function AdminControlLayout() {
  const { user, logout } = useAuth();

  if (!user) return null;

  if (user.roleCode !== "SUPER_ADMIN") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-app p-6">
        <div className="max-w-md space-y-4">
          <Alert tone="danger">
            Access Denied. Admin Control Console is restricted exclusively to the Super Admin
            account.
          </Alert>
          <Link to="/">
            <Button variant="secondary">Return to Clinic App</Button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div
      data-admin-console="true"
      className="flex min-h-screen bg-app text-ink"
    >
      <aside
        className="flex w-64 shrink-0 flex-col border-r border-subtle"
        style={{ backgroundColor: "var(--bg-sidebar)", color: "var(--text-sidebar)" }}
      >
        <div className="flex items-center gap-2.5 border-b border-subtle px-4 py-4">
          <Activity className="h-5 w-5 text-accent" />
          <div>
            <div className="font-mono text-xs font-bold tracking-wider text-accent">
              ADMIN CONTROL
            </div>
            <div className="text-[11px] text-muted">SOC · Security &amp; Audit Center</div>
          </div>
        </div>

        <div className="p-3 border-b border-subtle">
          <Link
            to="/"
            className="flex items-center justify-center gap-2 rounded-md border border-subtle bg-surface px-3 py-2 text-xs font-medium text-ink transition-colors hover:border-accent hover:text-accent"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Clinic App</span>
          </Link>
        </div>

        <nav className="flex-1 space-y-1 p-3">
          {ADMIN_NAV.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `flex items-center gap-2.5 rounded-md px-3 py-2 text-xs transition-colors ${
                    isActive
                      ? "bg-accent text-accent-fg font-semibold"
                      : "text-muted hover:bg-surface hover:text-ink"
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="border-t border-subtle p-3 font-mono text-[11px] text-muted">
          ROOT CLEARANCE · APPEND-ONLY AUDIT
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 items-center justify-between border-b border-subtle bg-header px-6">
          <div className="flex items-center gap-2 font-mono text-xs text-muted">
            <span className="inline-block h-2 w-2 rounded-full bg-success" />
            <span>SECURITY CONSOLE //</span>
            <span className="font-semibold text-ink">{user.username}</span>
          </div>

          <Button variant="ghost" size="sm" onClick={() => void logout()}>
            <LogOut className="h-3.5 w-3.5" />
            <span>Logout</span>
          </Button>
        </header>

        <main className="flex-1 p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
