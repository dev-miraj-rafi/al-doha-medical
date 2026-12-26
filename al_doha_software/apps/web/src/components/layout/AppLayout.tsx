import { useState } from "react";
import { NavLink, Outlet } from "react-router-dom";
import { LogOut, Menu, X } from "lucide-react";
import { PERMISSIONS, type PermissionCode } from "@aldoha/shared";
import { useAuth } from "../../lib/authContext";
import { Badge } from "../ui/Primitives";

interface NavItem {
  to: string;
  label: string;
  end?: boolean;
  perm?: PermissionCode;
  anyPerms?: PermissionCode[];
  superAdminOnly?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { to: "/", label: "Dashboard", end: true, perm: PERMISSIONS.DASHBOARD_VIEW },
  { to: "/reports", label: "Report", perm: PERMISSIONS.CASE_VIEW },
  {
    to: "/saudi-final",
    label: "Saudi Final",
    anyPerms: [PERMISSIONS.SAUDI_FINAL_CAPTURE, PERMISSIONS.SAUDI_FINAL_MANAGE],
  },
  { to: "/accounts", label: "Accounts", perm: PERMISSIONS.ACCOUNTS_VIEW },
  { to: "/hr", label: "HR", perm: PERMISSIONS.HR_VIEW },
  { to: "/profile", label: "Profile" },
  { to: "/admin-control", label: "Admin Control", superAdminOnly: true },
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
      <div className="flex h-full flex-col px-4 py-4">
        {/* Official Logo Above Clinic Name */}
        <div className="relative flex shrink-0 flex-col items-center gap-2.5 border-b border-subtle pb-4 text-center">
          {isMobileDrawer && (
            <button
              type="button"
              aria-label="Close navigation menu"
              onClick={() => setMobileMenuOpen(false)}
              className="absolute right-0 top-0 inline-flex h-8 w-8 items-center justify-center rounded-lg border border-subtle bg-surface text-muted transition-colors hover:bg-surface-alt hover:text-ink"
            >
              <X className="h-4 w-4" />
            </button>
          )}
          <div className="flex h-[52px] w-[52px] items-center justify-center rounded-full border border-subtle bg-surface p-1 shadow-[0_1px_2px_rgba(25,27,35,0.05)]">
            <img
              src="/logo-aldoha.png"
              alt="AL Doha Medical Center"
              className="h-11 w-11 rounded-full object-contain"
            />
          </div>
          <span className="text-xs font-semibold uppercase tracking-wide text-ink">
            AL DOHA MEDICAL CENTER
          </span>
        </div>

        {/* 7 Text-Only Navigation Links (Top-Stacked with gap-2, Natural Open Space Below) */}
        <div className="flex flex-1 flex-col overflow-y-auto pt-4">
          <nav aria-label="Primary Navigation" className="flex flex-col gap-2">
            {visibleNav.map((item) =>
              item.superAdminOnly ? (
                <div key={item.to} className="pt-2">
                  <NavLink
                    to={item.to}
                    end={item.end}
                    onClick={() => setMobileMenuOpen(false)}
                    className="block rounded-lg border border-[#006B64] bg-[#1E2430] px-4 py-2.5 text-center text-xs font-semibold tracking-wide text-[#93E9DF] shadow-sm transition-colors duration-100 hover:bg-[#00514B] hover:text-white"
                  >
                    {item.label}
                  </NavLink>
                </div>
              ) : (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onClick={() => setMobileMenuOpen(false)}
                  className={({ isActive }) =>
                    `block rounded-lg px-3.5 py-2.5 text-[14px] font-semibold leading-5 transition-colors duration-100 ${
                      isActive
                        ? "bg-accent text-accent-fg shadow-[0_1px_2px_rgba(0,65,162,0.18)]"
                        : "text-ink hover:bg-sidebar-hover"
                    }`
                  }
                >
                  {item.label}
                </NavLink>
              )
            )}
          </nav>

          {/* Natural Open Breathing Space Below Menu */}
          <div className="min-h-4 flex-1" />
        </div>

        {/* Pinned Bottom User Card (Zero Initials) & 38px Logout */}
        <div className="shrink-0 space-y-2.5 border-t border-subtle pt-3">
          <div className="rounded-xl border border-subtle bg-surface p-3 shadow-[0_1px_2px_rgba(25,27,35,0.04)]">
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
            className="inline-flex h-[38px] w-full items-center justify-center gap-2 rounded-lg border border-danger/30 bg-surface px-4 text-sm font-semibold text-danger transition-colors duration-100 hover:border-danger hover:bg-danger hover:text-white"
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
      {/* Desktop Strictly Fixed Non-Scrolling Left Sidebar (#EDF2FA) */}
      <aside className="hidden border-r border-subtle bg-sidebar text-ink lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:flex lg:h-screen lg:w-60 lg:flex-col">
        {renderSidebarContent(false)}
      </aside>

      {/* Mobile / Tablet Slide-Over Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-[1px]"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 flex h-full w-64 max-w-[85vw] flex-col border-r border-subtle bg-sidebar text-ink shadow-2xl">
            {renderSidebarContent(true)}
          </aside>
        </div>
      )}

      {/* Main Content Area (Offset by Fixed 240px Sidebar on Desktop) */}
      <div className="flex min-h-screen flex-col lg:pl-60">
        {/* Mobile Top Utility Header */}
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-subtle bg-header px-4 lg:hidden">
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileMenuOpen(true)}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-subtle bg-surface text-ink transition-colors hover:bg-surface-alt"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-2">
              <img
                src="/logo-aldoha.png"
                alt="AL Doha Medical Center"
                className="h-8 w-8 rounded-full border border-subtle bg-surface object-contain p-0.5"
              />
              <span className="text-xs font-semibold uppercase tracking-wide text-ink">
                AL DOHA MEDICAL CENTER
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
            <span className="font-medium text-ink">AL Doha Medical Center</span> · {dhakaDate} (Dhaka)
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
