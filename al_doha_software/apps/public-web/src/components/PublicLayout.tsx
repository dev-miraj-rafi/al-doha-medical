import { useState } from "react";
import { Link, NavLink, Outlet } from "react-router-dom";
import { Clock, MapPin, Menu, MessageCircle, Phone, Search, X } from "lucide-react";
import { CLINIC, PUBLIC_NAV } from "../config/clinic";

export function PublicLayout() {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="flex min-h-screen flex-col bg-[#F7F9FC] text-slate-900">
      {/* Top Info Strip */}
      <div className="bg-[#0B2C5F] text-xs text-slate-100">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-2 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
            <a
              href={`tel:${CLINIC.phoneTel}`}
              className="inline-flex items-center gap-1.5 font-semibold text-white hover:text-blue-200"
            >
              <Phone className="h-3.5 w-3.5 text-emerald-400" />
              <span>{CLINIC.phoneDisplay}</span>
            </a>
            <span className="hidden items-center gap-1.5 text-slate-200 sm:inline-flex">
              <Clock className="h-3.5 w-3.5 text-blue-300" />
              <span>
                {CLINIC.hours} ({CLINIC.closedDay})
              </span>
            </span>
          </div>
          <a
            href={CLINIC.googleMapsShortUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-slate-100 hover:text-white"
          >
            <MapPin className="h-3.5 w-3.5 text-emerald-400" />
            <span className="truncate">{CLINIC.shortAddress}</span>
          </a>
        </div>
      </div>

      {/* Official Header with Real AL Doha Logo */}
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white shadow-2xs">
        <div className="mx-auto flex h-[70px] max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <Link to="/" className="flex items-center gap-3">
            <img
              src={CLINIC.logoUrl}
              alt="AL Doha Medical Center Logo"
              className="h-12 w-12 shrink-0 rounded-full object-contain"
            />
            <div className="leading-tight">
              <div className="text-[15px] font-extrabold tracking-tight text-[#0B2C5F] sm:text-base">
                AL DOHA MEDICAL CENTER
              </div>
              <div className="text-[11px] font-medium text-slate-500">
                Sainik Club, Banani, Dhaka-1213
              </div>
            </div>
          </Link>

          {/* Desktop 8-Item Menu */}
          <nav className="hidden items-center gap-0.5 xl:flex" aria-label="Main Navigation">
            {PUBLIC_NAV.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `rounded-md px-2.5 py-2 text-[13px] font-semibold transition-colors ${
                    isActive
                      ? "bg-[#EAF1FB] text-[#0041A2]"
                      : "text-slate-700 hover:bg-slate-100 hover:text-[#0B2C5F]"
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            <Link
              to="/#report-check"
              className="hidden h-9 items-center gap-1.5 rounded-lg bg-[#0041A2] px-3.5 text-xs font-bold text-white transition-colors hover:bg-[#00317D] sm:inline-flex"
            >
              <Search className="h-3.5 w-3.5" />
              <span>Check Report</span>
            </Link>
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileOpen(true)}
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 xl:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Navigation Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex xl:hidden">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 flex w-72 max-w-[85vw] flex-col bg-white shadow-2xl">
            <div className="flex h-16 items-center justify-between border-b border-slate-200 px-4">
              <div className="flex items-center gap-2">
                <img
                  src={CLINIC.logoUrl}
                  alt="AL Doha Medical Center Logo"
                  className="h-8 w-8 rounded-full object-contain"
                />
                <span className="text-sm font-extrabold text-[#0B2C5F]">AL DOHA MEDICAL</span>
              </div>
              <button
                type="button"
                aria-label="Close navigation menu"
                onClick={() => setMobileOpen(false)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <nav className="flex-1 space-y-1 overflow-y-auto p-3">
              {PUBLIC_NAV.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onClick={() => setMobileOpen(false)}
                  className={({ isActive }) =>
                    `block rounded-lg px-3 py-2.5 text-sm font-semibold ${
                      isActive
                        ? "bg-[#EAF1FB] text-[#0041A2]"
                        : "text-slate-700 hover:bg-slate-100"
                    }`
                  }
                >
                  {item.label}
                </NavLink>
              ))}
            </nav>
            <div className="space-y-2 border-t border-slate-200 p-4">
              <a
                href={`tel:${CLINIC.phoneTel}`}
                className="flex h-10 items-center justify-center gap-2 rounded-lg bg-[#0041A2] text-xs font-bold text-white"
              >
                <Phone className="h-3.5 w-3.5" /> Call {CLINIC.phoneRaw}
              </a>
              <a
                href={CLINIC.whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex h-10 items-center justify-center gap-2 rounded-lg bg-[#0B6B3A] text-xs font-bold text-white"
              >
                <MessageCircle className="h-3.5 w-3.5" /> WhatsApp
              </a>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1">
        <Outlet />
      </main>

      {/* Clean Official Footer */}
      <footer className="border-t border-slate-200 bg-[#0B2C5F] text-slate-200">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-2 lg:grid-cols-4 lg:px-8">
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <img
                src={CLINIC.logoUrl}
                alt="AL Doha Medical Center Logo"
                className="h-11 w-11 rounded-full bg-white p-0.5 object-contain"
              />
              <div>
                <div className="text-sm font-extrabold text-white">{CLINIC.name}</div>
                <div className="font-['Noto_Sans_Bengali',sans-serif] text-xs text-blue-200">
                  {CLINIC.banglaName}
                </div>
              </div>
            </div>
            <p className="text-xs leading-relaxed text-slate-300">
              Overseas medical check-up center in Banani, Dhaka serving workers and travelers from
              all over Bangladesh.
            </p>
          </div>

          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-white">Pages</h3>
            <ul className="mt-3 space-y-2 text-xs">
              {PUBLIC_NAV.slice(0, 5).map((n) => (
                <li key={n.to}>
                  <Link to={n.to} className="hover:text-white">
                    {n.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-white">Information</h3>
            <ul className="mt-3 space-y-2 text-xs">
              {PUBLIC_NAV.slice(5).map((n) => (
                <li key={n.to}>
                  <Link to={n.to} className="hover:text-white">
                    {n.label}
                  </Link>
                </li>
              ))}
              <li>
                <Link to="/#report-check" className="text-blue-200 hover:text-white">
                  Online Medical Report Check
                </Link>
              </li>
            </ul>
          </div>

          <div className="space-y-2 text-xs">
            <h3 className="text-xs font-bold uppercase tracking-wider text-white">Contact</h3>
            <p className="leading-relaxed text-slate-300">{CLINIC.address}</p>
            <p>
              Phone / WhatsApp:{" "}
              <a href={`tel:${CLINIC.phoneTel}`} className="font-semibold text-white hover:underline">
                {CLINIC.phoneDisplay}
              </a>
            </p>
            <p className="text-slate-300">
              {CLINIC.hours} &middot; {CLINIC.closedDay}
            </p>
            <a
              href={CLINIC.googleMapsShortUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 pt-1 font-semibold text-emerald-300 hover:text-emerald-200"
            >
              <MapPin className="h-3.5 w-3.5" /> View on Google Maps &rarr;
            </a>
          </div>
        </div>

        <div className="border-t border-white/10">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-4 text-[11px] text-slate-300 sm:px-6 lg:px-8">
            <span>
              &copy; {new Date().getFullYear()} {CLINIC.name}. All rights reserved.
            </span>
            <span>Sainik Club, Banani, Dhaka-1213, Bangladesh</span>
          </div>
        </div>
      </footer>

      {/* Floating WhatsApp Button */}
      <a
        href={CLINIC.whatsappUrl}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Chat on WhatsApp"
        className="fixed bottom-5 right-5 z-40 inline-flex h-12 items-center gap-2 rounded-full bg-[#0B6B3A] px-4 text-xs font-bold text-white shadow-lg transition-transform hover:scale-105 hover:bg-[#08552E] print:hidden"
      >
        <MessageCircle className="h-5 w-5" />
        <span className="hidden sm:inline">WhatsApp</span>
      </a>
    </div>
  );
}
