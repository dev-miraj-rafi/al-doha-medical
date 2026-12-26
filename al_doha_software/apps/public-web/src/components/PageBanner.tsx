import { Link } from "react-router-dom";
import { ChevronRight } from "lucide-react";

interface PageBannerProps {
  badge: string;
  title: string;
  subtitle: string;
  breadcrumb: string;
}

export function PageBanner({ badge, title, subtitle, breadcrumb }: PageBannerProps) {
  return (
    <section className="relative overflow-hidden bg-gradient-to-br from-brand-900 via-[#042f78] to-brand-700 text-white">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-blue-400/15 blur-3xl"
      />
      <div className="relative mx-auto max-w-7xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
        <nav
          aria-label="Breadcrumb"
          className="mb-4 flex items-center gap-1.5 text-xs font-medium text-blue-200"
        >
          <Link to="/" className="hover:text-white">
            Home
          </Link>
          <ChevronRight className="h-3.5 w-3.5 text-blue-300/70" />
          <span className="text-white">{breadcrumb}</span>
        </nav>

        <span className="inline-flex items-center rounded-full border border-blue-300/30 bg-white/10 px-3 py-1 text-xs font-bold tracking-wide text-blue-100 backdrop-blur">
          {badge}
        </span>
        <h1 className="mt-3 max-w-3xl text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
          {title}
        </h1>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-blue-100 sm:text-base">
          {subtitle}
        </p>
      </div>
    </section>
  );
}
