import { useState } from "react";
import { Link, NavLink, Outlet } from "react-router-dom";
import {
  Clock,
  FileSearch,
  HeartPulse,
  MapPin,
  Menu,
  MessageCircle,
  Phone,
  ShieldCheck,
  X,
} from "lucide-react";
import { CLINIC, PUBLIC_NAV } from "../config/clinic";

export function PublicLayout() {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="flex min-h-screen flex-col bg-clinical-canvas text-slate-900">
      {/* Top Clinical Utility Strip */}
      <div className="bg-brand-900 text-xs text-slate-200">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-2 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
            <a
              href={`tel:${CLINIC.phoneTel}`}
              className="inline-flex items-center gap-1.5 font-medium text-white hover:text-blue-200"
            >
              <Phone className="h-3.5 w-3.5 text-emerald-400" />
              <span>{CLINIC.phoneDisplay}</span>
            </a>
            <span className="hidden items-center gap-1.5 text-slate-300 sm:inline-flex">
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
            className="inline-flex items-center gap-1.5 text-slate-200 hover:text-white"
          >
            <MapPin className="h-3.5 w-3.5 text-emerald-400" />
            <span className="truncate">{CLINIC.shortAddress}</span>
          </a>
        </div>
      </div>

      {/* Main Sticky Header */}
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <Link to="/" className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-brand-600 to-brand-700 text-white shadow-sm">
              <HeartPulse className="h-5 w-5" />
            </div>
            <div className="leading-tight">
              <div className="text-[15px] font-extrabold tracking-tight text-slate-900">
                AL DOHA
              </div>
              <div className="text-[11px] font-semibold tracking-wide text-brand-600">
                MEDICAL CENTER
              </div>
            </div>
          </Link>

          {/* Desktop 8-Item Navigation */}
          <nav className="hidden items-center gap-1 xl:flex" aria-label="Main Navigation">
            {PUBLIC_NAV.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `rounded-lg px-2.5 py-2 text-[13px] font-semibold transition-colors ${
                    isActive
                      ? "bg-brand-50 text-brand-600"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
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
              className="hidden h-9 items-center gap-1.5 rounded-lg bg-brand-600 px-3.5 text-xs font-bold text-white shadow-sm transition-colors hover:bg-brand-700 sm:inline-flex"
            >
              <FileSearch className="h-3.5 w-3.5" />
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

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex xl:hidden">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 flex w-72 max-w-[85vw] flex-col bg-white shadow-2xl">
            <div className="flex h-16 items-center justify-between border-b border-slate-200 px-4">
              <span className="text-sm font-extrabold tracking-tight text-brand-700">
                AL DOHA MEDICAL CENTER
              </span>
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
                        ? "bg-brand-50 text-brand-600"
                        : "text-slate-700 hover:bg-slate-100"
                    }`
                  }
                >
                  {item.label}
                </NavLink>
              ))}
            </nav>
            <div className="border-t border-slate-200 p-4 space-y-2">
              <a
                href={`tel:${CLINIC.phoneTel}`}
                className="flex h-10 items-center justify-center gap-2 rounded-lg bg-brand-600 text-xs font-bold text-white"
              >
                <Phone className="h-3.5 w-3.5" /> Call {CLINIC.phoneRaw}
              </a>
              <a
                href={CLINIC.whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex h-10 items-center justify-center gap-2 rounded-lg bg-emerald-600 text-xs font-bold text-white"
              >
                <MessageCircle className="h-3.5 w-3.5" /> WhatsApp Inquiry
              </a>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1">
        <Outlet />
      </main>

      {/* SEO-Rich Clinical Footer */}
      <footer className="border-t border-slate-200 bg-brand-900 text-slate-300">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-2 lg:grid-cols-4 lg:px-8">
          <div className="space-y-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-600 text-white">
                <HeartPulse className="h-5 w-5" />
              </div>
              <div className="text-base font-extrabold text-white">AL Doha Medical Center</div>
            </div>
            <p className="text-xs leading-relaxed text-slate-300">
              Government-approved &amp; BOESL (Jordan) approved overseas health check-up and
              diagnostic center in Banani, Dhaka serving international employment and travel
              applicants worldwide.
            </p>
            <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-3 py-1 text-[11px] font-semibold text-emerald-300">
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>Govt. &amp; BOESL (Jordan) Approved</span>
            </div>
          </div>

          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-white">Quick Links</h3>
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
            <h3 className="text-xs font-bold uppercase tracking-wider text-white">
              Resources &amp; Info
            </h3>
            <ul className="mt-3 space-y-2 text-xs">
              {PUBLIC_NAV.slice(5).map((n) => (
                <li key={n.to}>
                  <Link to={n.to} className="hover:text-white">
                    {n.label}
                  </Link>
                </li>
              ))}
              <li>
                <Link to="/#report-check" className="text-blue-300 hover:text-white">
                  Online Medical Report Check
                </Link>
              </li>
            </ul>
          </div>

          <div className="space-y-2.5 text-xs">
            <h3 className="text-xs font-bold uppercase tracking-wider text-white">
              Visit Our Banani Center
            </h3>
            <p className="leading-relaxed text-slate-300">{CLINIC.address}</p>
            <p>
              Phone / WhatsApp:{" "}
              <a href={`tel:${CLINIC.phoneTel}`} className="font-semibold text-white hover:underline">
                {CLINIC.phoneDisplay}
              </a>
            </p>
            <p className="text-slate-400">
              {CLINIC.hours} &middot; {CLINIC.closedDay}
            </p>
            <a
              href={CLINIC.googleMapsShortUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 pt-1 font-semibold text-emerald-300 hover:text-emerald-200"
            >
              <MapPin className="h-3.5 w-3.5" /> Open in Google Maps &rarr;
            </a>
          </div>
        </div>

        <div className="border-t border-slate-800">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-4 text-[11px] text-slate-400 sm:px-6 lg:px-8">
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
        className="fixed bottom-5 right-5 z-40 inline-flex h-12 items-center gap-2 rounded-full bg-emerald-600 px-4 text-xs font-bold text-white shadow-lg transition-transform hover:scale-105 hover:bg-emerald-700 print:hidden"
      >
        <MessageCircle className="h-5 w-5" />
        <span className="hidden sm:inline">WhatsApp</span>
      </a>
    </div>
  );
}
