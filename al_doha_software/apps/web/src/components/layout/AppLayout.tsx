import { useState } from "react";
import { NavLink, Outlet } from "react-router-dom";
import {
  Activity,
  Camera,
  FileSpreadsheet,
  LayoutDashboard,
  LogOut,
  Menu,
  ShieldAlert,
  UserCheck,
  UserCircle,
  Wallet,
  X,
} from "lucide-react";
import { PERMISSIONS, type PermissionCode } from "@aldoha/shared";
import { useAuth } from "../../lib/authContext";
import { Badge } from "../ui/Primitives";

interface NavItem {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  end?: boolean;
  perm?: PermissionCode;
  anyPerms?: PermissionCode[];
  superAdminOnly?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard, end: true, perm: PERMISSIONS.DASHBOARD_VIEW },
  { to: "/reports", label: "Report", icon: FileSpreadsheet, perm: PERMISSIONS.CASE_VIEW },
  {
    to: "/saudi-final",
    label: "Saudi Final",
    icon: Camera,
    anyPerms: [PERMISSIONS.SAUDI_FINAL_CAPTURE, PERMISSIONS.SAUDI_FINAL_MANAGE],
  },
  { to: "/accounts", label: "Accounts", icon: Wallet, perm: PERMISSIONS.ACCOUNTS_VIEW },
  { to: "/hr", label: "HR", icon: UserCheck, perm: PERMISSIONS.HR_VIEW },
  { to: "/profile", label: "Profile", icon: UserCircle },
  { to: "/admin-control", label: "Admin Control", icon: ShieldAlert, superAdminOnly: true },
];

function getInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "AD";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ""}${parts[parts.length - 1]![0] ?? ""}`.toUpperCase();
}

function getDhakaDateLabel(): string {
  try {
    return new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Dhaka",
      weekday: "short",
      day: "2-digit",
      month: "short",
      year: "numeric",
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

export function AppLayout() {
  const { user, hasPermission, logout } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  if (!user) return null;

  const visibleNav = NAV_ITEMS.filter((item) => {
    if (item.superAdminOnly) return user.roleCode === "SUPER_ADMIN";
    if (item.perm) return hasPermission(item.perm);
    if (item.anyPerms) return item.anyPerms.some((p) => hasPermission(p));
    return true;
  });

  const initials = getInitials(user.fullName);
  const dhakaDate = getDhakaDateLabel();

  function renderSidebarContent(isMobileDrawer: boolean) {
    return (
      <div className="flex h-full flex-col">
        {/* Brand Header */}
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-white/10 px-5">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-fg shadow-sm">
              <Activity className="h-5 w-5" />
            </div>
            <div>
              <div className="text-[15px] font-bold leading-tight text-white">AL Doha Medical</div>
              <div className="text-xs text-blue-200/75">Center System</div>
            </div>
          </div>
          {isMobileDrawer && (
            <button
              type="button"
              aria-label="Close navigation menu"
              onClick={() => setMobileMenuOpen(false)}
              className="rounded-lg p-1.5 text-blue-100/80 hover:bg-white/10 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>

        {/* Navigation Links (Strictly 7 Items) */}
        <nav className="flex-1 space-y-1.5 overflow-y-auto px-3 py-5">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={() => setMobileMenuOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-lg px-3.5 py-2.5 text-[15px] font-medium transition-colors ${
                    item.superAdminOnly
                      ? "mt-3 border border-cyan-400/35 bg-slate-950/60 text-cyan-300 hover:border-cyan-400 hover:bg-slate-900"
                      : isActive
                        ? "bg-accent text-accent-fg shadow-sm"
                        : "text-blue-100/85 hover:bg-white/10 hover:text-white"
                  }`
                }
              >
                <Icon className="h-5 w-5 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        {/* Pinned Bottom User Info & Logout */}
        <div className="shrink-0 border-t border-white/10 p-3.5">
          <div className="flex items-center gap-3 rounded-xl bg-white/5 px-3 py-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent/90 text-sm font-bold text-white">
              {initials}
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-semibold text-white">{user!.fullName}</div>
              <div className="truncate text-xs text-blue-200/80">{user!.roleName}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void logout()}
            className="mt-2.5 flex w-full items-center justify-center gap-2 rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-sm font-medium text-blue-100 transition-colors hover:bg-red-500/20 hover:border-red-400/40 hover:text-white"
          >
            <LogOut className="h-4 w-4" />
            <span>Logout</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-app text-ink">
      {/* Desktop Fixed Non-Scrolling Left Sidebar */}
      <aside
        className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:flex lg:w-64 lg:flex-col shadow-lg"
        style={{ backgroundColor: "var(--bg-sidebar)", color: "var(--text-sidebar)" }}
      >
        {renderSidebarContent(false)}
      </aside>

      {/* Mobile / Tablet Slide-Over Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/55 backdrop-blur-[1px]"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside
            className="relative z-10 flex w-72 max-w-[85vw] flex-col shadow-2xl"
            style={{ backgroundColor: "var(--bg-sidebar)", color: "var(--text-sidebar)" }}
          >
            {renderSidebarContent(true)}
          </aside>
        </div>
      )}

      {/* Main Content Area (offset by fixed sidebar on desktop) */}
      <div className="flex min-h-screen flex-col lg:pl-64">
        {/* Mobile Top Header */}
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-subtle bg-header px-4 shadow-sm lg:hidden">
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-lg border border-subtle bg-surface-alt p-2 text-ink hover:bg-app"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2">
              <Activity className="h-5 w-5 text-accent" />
              <span className="text-sm font-bold text-ink">AL Doha Medical</span>
            </div>
          </div>
          <Badge tone="info">{user.roleName}</Badge>
        </header>

        {/* Desktop Minimal Top Header */}
        <header className="hidden lg:sticky lg:top-0 lg:z-20 lg:flex lg:h-14 lg:items-center lg:justify-between lg:border-b lg:border-subtle lg:bg-header lg:px-6">
          <div className="text-sm font-semibold text-ink">
            AL Doha Medical Center{" "}
            <span className="ml-2 font-normal text-muted">· {dhakaDate} (Dhaka)</span>
          </div>
          <Badge tone="info">{user.roleName}</Badge>
        </header>

        <main className="flex-1 p-4 sm:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
