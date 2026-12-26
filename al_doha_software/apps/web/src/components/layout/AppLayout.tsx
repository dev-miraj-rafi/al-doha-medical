import { useEffect, useState } from "react";
import { NavLink, Outlet } from "react-router-dom";
import {
  Camera,
  FileText,
  HeartPulse,
  LayoutDashboard,
  LogOut,
  Menu,
  ShieldCheck,
  UserCircle,
  Users,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";
import { PERMISSIONS, type PermissionCode } from "@aldoha/shared";
import { useAuth } from "../../lib/authContext";
import { Badge } from "../ui/Primitives";

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
  perm?: PermissionCode;
  anyPerms?: PermissionCode[];
  superAdminOnly?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  {
    to: "/",
    label: "DASHBOARD",
    icon: LayoutDashboard,
    end: true,
    perm: PERMISSIONS.DASHBOARD_VIEW,
  },
  {
    to: "/reports",
    label: "REPORT",
    icon: FileText,
    perm: PERMISSIONS.CASE_VIEW,
  },
  {
    to: "/saudi-final",
    label: "SAUDI FINAL",
    icon: Camera,
    anyPerms: [PERMISSIONS.SAUDI_FINAL_CAPTURE, PERMISSIONS.SAUDI_FINAL_MANAGE],
  },
  {
    to: "/accounts",
    label: "ACCOUNTS",
    icon: Wallet,
    perm: PERMISSIONS.ACCOUNTS_VIEW,
  },
  {
    to: "/hr",
    label: "HR",
    icon: Users,
    perm: PERMISSIONS.HR_VIEW,
  },
  {
    to: "/profile",
    label: "PROFILE",
    icon: UserCircle,
  },
  {
    to: "/admin-control",
    label: "ADMIN CONTROL",
    icon: ShieldCheck,
    superAdminOnly: true,
  },
];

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

  useEffect(() => {
    if (!mobileMenuOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setMobileMenuOpen(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileMenuOpen]);

  if (!user) return null;

  const visibleNav = NAV_ITEMS.filter((item) => {
    if (item.superAdminOnly) return user.roleCode === "SUPER_ADMIN";
    if (item.perm) return hasPermission(item.perm);
    if (item.anyPerms) return item.anyPerms.some((p) => hasPermission(p));
    return true;
  });

  const dhakaDate = getDhakaDateLabel();

  function renderSidebarContent(isMobileDrawer: boolean) {
    return (
      <div className="flex h-full flex-col px-3.5 py-4">
        {/* Universal Iconic Brand Header (Vector Medical Icon + Clinic Name) */}
        <div className="relative flex shrink-0 items-center justify-between gap-2.5 border-b border-subtle pb-4">
          <div className="flex min-w-0 items-center gap-3">
            <div
              aria-hidden="true"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#003580] via-[#0047AB] to-[#1D6CE0] text-white shadow-[0_6px_14px_-3px_rgba(0,71,171,0.42)] ring-1 ring-white/25"
            >
              <HeartPulse className="h-5 w-5 stroke-[2.2]" />
            </div>
            <div className="min-w-0">
              <div className="truncate text-[14.5px] font-extrabold leading-tight tracking-[-0.015em] text-ink">
                AL DOHA
              </div>
              <div className="mt-0.5 truncate text-[11px] font-semibold leading-tight tracking-[0.02em] text-muted">
                Medical Center
              </div>
            </div>
          </div>
          {isMobileDrawer && (
            <button
              type="button"
              aria-label="Close navigation menu"
              onClick={() => setMobileMenuOpen(false)}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-subtle bg-surface text-muted transition-colors duration-150 hover:bg-surface-alt hover:text-ink"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* 7 ALL-CAPS Navigation Links with Crisp Icons & Smooth Click Feedback (Zero Side-Line Effects) */}
        <div className="flex flex-1 flex-col overflow-y-auto pt-4">
          <nav aria-label="Primary Navigation" className="flex flex-col gap-1.5">
            {visibleNav.map((item) => {
              const Icon = item.icon;
              if (item.superAdminOnly) {
                return (
                  <div key={item.to} className="pt-2.5">
                    <NavLink
                      to={item.to}
                      end={item.end}
                      onClick={() => setMobileMenuOpen(false)}
                      className="group flex items-center gap-2.5 rounded-xl border border-[#1E293B] bg-gradient-to-r from-[#0F172A] to-[#1B263B] px-3 py-2.5 text-[12px] font-bold uppercase tracking-[0.06em] text-[#67E8F9] shadow-[0_4px_12px_-3px_rgba(15,23,42,0.35)] transition-all duration-200 ease-out hover:border-[#06B6D4]/55 hover:text-white active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
                    >
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#06B6D4]/15 text-[#67E8F9] transition-colors duration-200 group-hover:bg-[#06B6D4]/25 group-hover:text-white">
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <span className="truncate">{item.label}</span>
                    </NavLink>
                  </div>
                );
              }

              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onClick={() => setMobileMenuOpen(false)}
                  className={({ isActive }) =>
                    `group flex items-center gap-2.5 rounded-xl px-3 py-2 text-[12px] font-bold uppercase tracking-[0.06em] transition-all duration-200 ease-out active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/35 ${
                      isActive
                        ? "animate-nav-active bg-gradient-to-r from-[#003E99] to-[#0E5FD8] text-white shadow-[0_6px_16px_-4px_rgba(0,71,171,0.45)]"
                        : "text-ink/85 hover:bg-white/85 hover:text-accent hover:shadow-[0_1px_4px_rgba(15,23,42,0.06)]"
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      <span
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-colors duration-200 ${
                          isActive
                            ? "bg-white/15 text-white"
                            : "bg-white/70 text-muted group-hover:bg-accent-soft group-hover:text-accent"
                        }`}
                      >
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <span className="truncate">{item.label}</span>
                    </>
                  )}
                </NavLink>
              );
            })}
          </nav>

          {/* Natural Open Breathing Space Below Menu */}
          <div className="min-h-4 flex-1" />
        </div>

        {/* Pinned Bottom User Card (Zero Initials) & 38px Logout */}
        <div className="shrink-0 space-y-2.5 border-t border-subtle pt-3.5">
          <div className="rounded-xl border border-subtle bg-surface px-3.5 py-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <div className="truncate text-sm font-semibold leading-5 text-ink">
              {user!.fullName}
            </div>
            <div className="mt-1.5">
              <Badge tone="info" dot={false}>
                {user!.roleName}
              </Badge>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void logout()}
            className="inline-flex h-[38px] w-full items-center justify-center gap-2 rounded-xl border border-danger/30 bg-surface px-4 text-xs font-bold uppercase tracking-[0.06em] text-danger transition-all duration-150 hover:border-danger hover:bg-danger hover:text-white active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger/35"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            <span>LOGOUT</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-app text-ink">
      {/* Desktop Strictly Fixed Non-Scrolling Left Sidebar (#EDF2FA) */}
      <aside className="hidden border-r border-subtle bg-sidebar text-ink lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:flex lg:h-screen lg:w-60 lg:flex-col">
        {renderSidebarContent(false)}
      </aside>

      {/* Mobile / Tablet Slide-Over Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-[1.5px]"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="animate-drawer-in relative z-10 flex h-full w-64 max-w-[85vw] flex-col border-r border-subtle bg-sidebar text-ink shadow-2xl">
            {renderSidebarContent(true)}
          </aside>
        </div>
      )}

      {/* Main Content Area (Offset by Fixed 240px Sidebar on Desktop) */}
      <div className="flex min-h-screen flex-col lg:pl-60">
        {/* Mobile Top Utility Header (Iconic Universal Brand) */}
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-subtle bg-header px-4 lg:hidden">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileMenuOpen(true)}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-subtle bg-surface text-ink transition-all duration-150 hover:bg-surface-alt active:scale-95"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex min-w-0 items-center gap-2">
              <span
                aria-hidden="true"
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-[#003580] to-[#1D6CE0] text-white"
              >
                <HeartPulse className="h-3.5 w-3.5 stroke-[2.2]" />
              </span>
              <span className="truncate text-[13.5px] font-bold tracking-[-0.01em] text-ink">
                AL Doha Medical Center
              </span>
            </div>
          </div>
          <Badge tone="info" dot={false}>
            {user.roleName}
          </Badge>
        </header>

        {/* Desktop 56px Top Utility Bar */}
        <header className="hidden lg:sticky lg:top-0 lg:z-20 lg:flex lg:h-14 lg:items-center lg:justify-between lg:border-b lg:border-subtle lg:bg-header lg:px-6">
          <p className="text-sm text-muted tabular-nums">
            <span className="font-semibold text-ink">AL Doha Medical Center</span> · {dhakaDate}{" "}
            (Dhaka)
          </p>
          <Badge tone="info" dot={false}>
            {user.roleName}
          </Badge>
        </header>

        <main className="flex-1 p-4 sm:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
