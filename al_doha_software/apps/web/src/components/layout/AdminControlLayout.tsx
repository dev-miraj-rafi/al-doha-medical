import { useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeft,
  Briefcase,
  Cpu,
  Database,
  HardDrive,
  LogOut,
  Menu,
  Shield,
  ShieldCheck,
  Terminal,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "../../lib/authContext";
import { Alert, Button } from "../ui/Primitives";

const ADMIN_NAV_GROUPS = [
  {
    group: "OPERATIONS",
    items: [
      { to: "/admin-control", label: "System & Security", icon: Terminal, end: true },
      { to: "/admin-control/bridge", label: "Bridge & Sync", icon: Cpu, end: false },
    ],
  },
  {
    group: "MANAGEMENT",
    items: [
      { to: "/admin-control/users", label: "Users & Resets", icon: Users, end: false },
      { to: "/admin-control/master-data", label: "Master Data & Prices", icon: Database, end: false },
      { to: "/admin-control/hr", label: "HR Staff & Salaries", icon: Briefcase, end: false },
    ],
  },
  {
    group: "DIAGNOSTICS",
    items: [
      { to: "/admin-control/backups", label: "Storage & Backups", icon: HardDrive, end: false },
      { to: "/admin-control/errors", label: "Application Errors", icon: AlertTriangle, end: false },
      { to: "/admin-control/audit-logs", label: "Audit Logs", icon: ShieldCheck, end: false },
    ],
  },
];

const FLAT_NAV = ADMIN_NAV_GROUPS.flatMap((g) => g.items);

export function AdminControlLayout() {
  const { user, logout } = useAuth();
  const location = useLocation();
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

  const currentSection =
    FLAT_NAV.find((item) =>
      item.end ? location.pathname === item.to : location.pathname.startsWith(item.to)
    )?.label ?? "System & Security";

  function renderSidebar(isMobileDrawer: boolean) {
    return (
      <div className="flex h-full flex-col">
        {/* Console Brand Header */}
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-slate-800/80 px-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-cyan-500/35 bg-gradient-to-br from-cyan-500/20 to-blue-600/20 text-cyan-300 shadow-[0_0_20px_rgba(6,182,212,0.18)]">
              <Shield className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="font-mono text-[12px] font-bold tracking-[0.14em] text-cyan-300">
                ADMIN CONTROL
              </div>
              <div className="truncate text-[11px] font-medium text-slate-400">
                AL Doha &middot; Root Console
              </div>
            </div>
          </div>
          {isMobileDrawer && (
            <button
              type="button"
              aria-label="Close admin menu"
              onClick={() => setMobileMenuOpen(false)}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Return to Clinic App */}
        <div className="shrink-0 border-b border-slate-800/80 p-3">
          <Link
            to="/"
            onClick={() => setMobileMenuOpen(false)}
            className="flex h-9 items-center justify-center gap-2 rounded-lg border border-slate-700/80 bg-slate-900/90 px-3 text-xs font-semibold tracking-wide text-slate-200 transition-all duration-150 hover:border-cyan-500/50 hover:bg-slate-800/90 hover:text-cyan-300 active:scale-[0.98]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>BACK TO CLINIC APP</span>
          </Link>
        </div>

        {/* Grouped Navigation */}
        <div className="flex flex-1 flex-col overflow-y-auto px-3 py-3.5">
          <nav className="space-y-4">
            {ADMIN_NAV_GROUPS.map((section) => (
              <div key={section.group} className="space-y-1">
                <div className="px-2.5 pb-1 font-mono text-[10px] font-semibold tracking-[0.16em] text-slate-500">
                  {section.group}
                </div>
                {section.items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.end}
                      onClick={() => setMobileMenuOpen(false)}
                      className={({ isActive }) =>
                        `group flex h-9 items-center gap-2.5 rounded-lg border px-2.5 text-[13px] transition-all duration-150 active:scale-[0.98] ${
                          isActive
                            ? "border-cyan-500/40 bg-cyan-500/15 font-semibold text-cyan-200 shadow-[inset_0_1px_0_rgba(103,232,249,0.12)]"
                            : "border-transparent font-medium text-slate-400 hover:bg-slate-800/60 hover:text-slate-100"
                        }`
                      }
                    >
                      {({ isActive }) => (
                        <>
                          <span
                            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md transition-colors ${
                              isActive
                                ? "bg-cyan-500/20 text-cyan-300"
                                : "bg-slate-900/70 text-slate-400 group-hover:text-slate-200"
                            }`}
                          >
                            <Icon className="h-3.5 w-3.5" />
                          </span>
                          <span className="truncate">{item.label}</span>
                        </>
                      )}
                    </NavLink>
                  );
                })}
              </div>
            ))}
          </nav>
          <div className="flex-1" />
        </div>

        {/* Pinned Super Admin Footer */}
        <div className="shrink-0 border-t border-slate-800/80 p-3">
          <div className="rounded-xl border border-slate-800 bg-slate-900/90 px-3 py-2.5">
            <div className="truncate text-[13px] font-semibold text-slate-100">
              {user!.fullName}
            </div>
            <div className="mt-1 flex items-center gap-1.5 font-mono text-[11px] text-cyan-400">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              <span className="truncate">{user!.username} &middot; ROOT</span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void logout()}
            className="mt-2 flex h-9 w-full items-center justify-center gap-2 rounded-lg border border-slate-800 bg-slate-900/70 px-3 text-xs font-semibold tracking-wide text-slate-400 transition-all duration-150 hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-300 active:scale-[0.98]"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>LOGOUT</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div data-admin-console="true" className="min-h-screen bg-app text-ink">
      {/* Desktop Fixed Non-Scrolling Sidebar */}
      <aside
        className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:flex lg:h-screen lg:w-64 lg:flex-col border-r border-slate-800/90"
        style={{ backgroundColor: "var(--bg-sidebar)", color: "var(--text-sidebar)" }}
      >
        {renderSidebar(false)}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/75 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside
            className="animate-drawer-in relative z-10 flex w-72 max-w-[85vw] flex-col border-r border-slate-800"
            style={{ backgroundColor: "var(--bg-sidebar)", color: "var(--text-sidebar)" }}
          >
            {renderSidebar(true)}
          </aside>
        </div>
      )}

      <div className="flex min-h-screen flex-col lg:pl-64">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-slate-800/80 bg-header/95 px-4 backdrop-blur sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label="Open admin menu"
              onClick={() => setMobileMenuOpen(true)}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-slate-200 lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-2 font-mono text-xs text-slate-400">
              <span className="inline-block h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.75)]" />
              <span className="hidden sm:inline">ROOT CONSOLE</span>
              <span className="hidden text-slate-600 sm:inline">/</span>
              <span className="font-semibold text-cyan-300">{currentSection}</span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="hidden rounded-full border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-0.5 font-mono text-[11px] font-medium text-cyan-300 md:inline-flex">
              {user.username}
            </span>
            <Button variant="ghost" size="sm" onClick={() => void logout()}>
              <LogOut className="h-3.5 w-3.5" />
              <span>Logout</span>
            </Button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 p-4 sm:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
