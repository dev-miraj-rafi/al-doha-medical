import { useState } from "react";
import { Link, NavLink, Outlet } from "react-router-dom";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Briefcase,
  Cpu,
  Database,
  HardDrive,
  LogOut,
  Menu,
  ShieldCheck,
  Terminal,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "../../lib/authContext";
import { Alert, Button } from "../ui/Primitives";

const ADMIN_NAV = [
  { to: "/admin-control", label: "System & Security", icon: Terminal, end: true },
  { to: "/admin-control/users", label: "Users & Resets", icon: Users, end: false },
  { to: "/admin-control/master-data", label: "Master Data & Prices", icon: Database, end: false },
  { to: "/admin-control/hr", label: "HR Staff & Salaries", icon: Briefcase, end: false },
  { to: "/admin-control/bridge", label: "Bridge & Sync", icon: Cpu, end: false },
  { to: "/admin-control/backups", label: "Storage & Backups", icon: HardDrive, end: false },
  { to: "/admin-control/errors", label: "Application Errors", icon: AlertTriangle, end: false },
  { to: "/admin-control/audit-logs", label: "Audit Logs", icon: ShieldCheck, end: false },
];

export function AdminControlLayout() {
  const { user, logout } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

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

  function renderSidebar(isMobileDrawer: boolean) {
    return (
      <div className="flex h-full flex-col">
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-subtle px-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-subtle bg-surface text-accent">
              <Activity className="h-4 w-4" />
            </div>
            <div>
              <div className="font-mono text-xs font-bold tracking-wider text-accent">
                ADMIN CONTROL
              </div>
              <div className="text-[11px] text-muted">SOC · Security &amp; Audit</div>
            </div>
          </div>
          {isMobileDrawer && (
            <button
              type="button"
              aria-label="Close admin menu"
              onClick={() => setMobileMenuOpen(false)}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-surface hover:text-ink"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="shrink-0 border-b border-subtle p-3">
          <Link
            to="/"
            onClick={() => setMobileMenuOpen(false)}
            className="flex h-[38px] items-center justify-center gap-2 rounded-lg border border-subtle bg-surface px-3.5 text-sm font-semibold text-ink transition-colors hover:border-accent hover:text-accent"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to Clinic App</span>
          </Link>
        </div>

        <div className="flex flex-1 flex-col overflow-y-auto p-3">
          <nav className="flex flex-col gap-1.5">
            {ADMIN_NAV.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onClick={() => setMobileMenuOpen(false)}
                  className={({ isActive }) =>
                    `flex h-[38px] items-center gap-2.5 rounded-lg px-3 text-sm transition-colors ${
                      isActive
                        ? "bg-accent text-accent-fg font-semibold"
                        : "font-medium text-muted hover:bg-surface hover:text-ink"
                    }`
                  }
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </NavLink>
              );
            })}
          </nav>
          <div className="flex-1" />
        </div>

        <div className="shrink-0 border-t border-subtle p-3">
          <div className="rounded-lg border border-subtle bg-surface px-3 py-2.5">
            <div className="truncate text-sm font-semibold text-ink">{user!.fullName}</div>
            <div className="mt-0.5 truncate font-mono text-[11px] text-accent">
              {user!.username} · ROOT
            </div>
          </div>
          <button
            type="button"
            onClick={() => void logout()}
            className="mt-2 flex h-[38px] w-full items-center justify-center gap-2 rounded-lg border border-subtle bg-surface px-3 text-sm font-semibold text-muted transition-colors hover:border-danger/50 hover:text-danger"
          >
            <LogOut className="h-4 w-4" />
            <span>Logout</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div data-admin-console="true" className="min-h-screen bg-app text-ink">
      {/* Desktop Fixed Non-Scrolling Sidebar */}
      <aside
        className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:flex lg:h-screen lg:w-64 lg:flex-col border-r border-subtle"
        style={{ backgroundColor: "var(--bg-sidebar)", color: "var(--text-sidebar)" }}
      >
        {renderSidebar(false)}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/70"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside
            className="relative z-10 flex w-72 max-w-[85vw] flex-col border-r border-subtle"
            style={{ backgroundColor: "var(--bg-sidebar)", color: "var(--text-sidebar)" }}
          >
            {renderSidebar(true)}
          </aside>
        </div>
      )}

      <div className="flex min-h-screen flex-col lg:pl-64">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-subtle bg-header px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label="Open admin menu"
              onClick={() => setMobileMenuOpen(true)}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-subtle bg-surface text-ink lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-2 font-mono text-xs text-muted">
              <span className="inline-block h-2 w-2 rounded-full bg-success" />
              <span>SECURITY CONSOLE //</span>
              <span className="font-semibold text-ink">{user.username}</span>
            </div>
          </div>

          <Button variant="ghost" size="sm" onClick={() => void logout()}>
            <LogOut className="h-3.5 w-3.5" />
            <span>Logout</span>
          </Button>
        </header>

        <main className="flex-1 p-4 sm:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
