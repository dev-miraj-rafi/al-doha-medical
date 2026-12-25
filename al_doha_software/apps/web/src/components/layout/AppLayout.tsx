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
      <div className="flex h-full flex-col">
        {/* Official Logo Above Clinic Name */}
        <div className="relative flex shrink-0 flex-col items-center justify-center border-b border-blue-200/80 px-5 py-5">
          {isMobileDrawer && (
            <button
              type="button"
              aria-label="Close navigation menu"
              onClick={() => setMobileMenuOpen(false)}
              className="absolute right-3 top-3 rounded-lg p-1.5 text-[#102a4c]/70 hover:bg-blue-200/60 hover:text-[#0b1f3a]"
            >
              <X className="h-5 w-5" />
            </button>
          )}
          <img
            src="/logo-aldoha.png"
            alt="AL Doha Medical Center"
            className="h-16 w-16 rounded-full bg-white object-contain p-0.5 shadow-sm ring-2 ring-blue-200/90"
          />
          <div className="mt-2.5 text-center text-[15px] font-extrabold leading-tight tracking-tight text-[#0f3460]">
            AL DOHA MEDICAL CENTER
          </div>
        </div>

        {/* Navigation Links (Strictly 7 Items — No Icons, Larger Crisp Text) */}
        <nav className="flex-1 space-y-1.5 overflow-y-auto px-3.5 py-5">
          {visibleNav.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={() => setMobileMenuOpen(false)}
              className={({ isActive }) =>
                `block rounded-xl px-4 py-3 text-[17px] font-semibold tracking-tight transition-colors ${
                  item.superAdminOnly
                    ? "mt-3 border border-cyan-500/40 bg-[#0d1422] text-cyan-300 shadow-sm hover:bg-[#152036]"
                    : isActive
                      ? "bg-accent text-white shadow-sm"
                      : "text-[#102a4c] hover:bg-blue-200/60 hover:text-[#0b1f3a]"
                }`
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>

        {/* Pinned Colorful Bottom User Card (Zero Initials) & Logout */}
        <div className="shrink-0 border-t border-blue-200/80 p-3.5">
          <div className="rounded-xl bg-gradient-to-r from-[#1d63dc] via-[#1976d2] to-[#0284c7] px-4 py-3 text-white shadow-md">
            <div className="truncate text-[15px] font-bold leading-snug text-white">
              {user!.fullName}
            </div>
            <span className="mt-1 inline-block rounded-full bg-white/20 px-2.5 py-0.5 text-xs font-semibold text-white">
              {user!.roleName}
            </span>
          </div>
          <button
            type="button"
            onClick={() => void logout()}
            className="mt-2.5 flex w-full items-center justify-center gap-2 rounded-xl border border-red-200 bg-white px-3 py-2.5 text-sm font-semibold text-red-600 shadow-sm transition-colors hover:border-red-600 hover:bg-red-600 hover:text-white"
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
        className="hidden border-r border-blue-200/80 shadow-md lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:flex lg:w-64 lg:flex-col"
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
            className="relative z-10 flex w-72 max-w-[85vw] flex-col border-r border-blue-200/80 shadow-2xl"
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
              <img
                src="/logo-aldoha.png"
                alt="AL Doha Medical Center"
                className="h-8 w-8 rounded-full bg-white object-contain ring-1 ring-blue-200"
              />
              <span className="text-sm font-bold text-[#0f3460]">AL DOHA MEDICAL CENTER</span>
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
