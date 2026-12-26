import { useState } from "react";
import { ExternalLink, MapPin, Phone, X } from "lucide-react";
import { PageBanner } from "../components/PageBanner";
import { Reveal } from "../components/Reveal";
import { SeoHead } from "../components/SeoHead";
import { buildClinicJsonLd, CLINIC } from "../config/clinic";
import { GALLERY_IMAGES, type GalleryImageItem } from "../config/gallery";

const CATEGORIES = ["All", "Reception", "Laboratory", "Radiology"] as const;
type CategoryFilter = (typeof CATEGORIES)[number];

export function GalleryPage() {
  const [filter, setFilter] = useState<CategoryFilter>("All");
  const [lightbox, setLightbox] = useState<GalleryImageItem | null>(null);

  const visibleImages =
    filter === "All"
      ? GALLERY_IMAGES
      : GALLERY_IMAGES.filter((item) => item.category === filter);

  return (
    <div>
      <SeoHead
        title="Clinic Gallery | AL Doha Medical Center Banani, Dhaka"
        description="Explore photos of AL Doha Medical Center in Banani, Dhaka including our reception desk, automated pathology laboratory, and digital chest X-ray suite."
        path="/gallery"
        keywords="AL Doha Medical Center photos, Banani medical center gallery, diagnostic laboratory Dhaka photos, digital chest x-ray room Banani"
        jsonLd={buildClinicJsonLd()}
      />

      <PageBanner
        badge="Inside Our Banani Facility"
        title="Clinic & Diagnostic Gallery"
        subtitle="Take a look inside AL Doha Medical Center at Sainik Club, Banani, Dhaka — designed for fast, hygienic, and comfortable overseas health check-ups."
        breadcrumb="Gallery"
      />

      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        {/* Category Filter Pills */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap gap-2">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setFilter(cat)}
                className={`rounded-full px-4 py-2 text-xs font-bold transition-colors ${
                  filter === cat
                    ? "bg-brand-600 text-white shadow-sm"
                    : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
          <a
            href={CLINIC.googleMapsShortUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-brand-600 hover:text-brand-700"
          >
            <MapPin className="h-3.5 w-3.5" />
            <span>View Location on Google Maps</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>

        {/* Gallery Cards */}
        <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {visibleImages.map((img, idx) => (
            <Reveal key={img.id} delayMs={idx * 70}>
              <button
                type="button"
                onClick={() => setLightbox(img)}
                className="group block w-full overflow-hidden rounded-2xl border border-slate-200 bg-white text-left shadow-sm transition-all duration-300 hover:-translate-y-1 hover:shadow-xl"
              >
                <div className="relative aspect-[4/3] overflow-hidden bg-slate-100">
                  <img
                    src={img.src}
                    alt={img.title}
                    loading="lazy"
                    className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                  <span className="absolute left-3 top-3 rounded-full bg-slate-900/75 px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-white backdrop-blur">
                    {img.category}
                  </span>
                </div>
                <div className="p-5">
                  <h2 className="text-base font-bold text-slate-900 group-hover:text-brand-600">
                    {img.title}
                  </h2>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{img.caption}</p>
                </div>
              </button>
            </Reveal>
          ))}
        </div>

        {/* Visit Notice */}
        <Reveal className="mt-12">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <div>
              <h3 className="text-base font-extrabold text-slate-900">
                Visit Our Center in Person
              </h3>
              <p className="mt-1 text-xs text-slate-600 sm:text-sm">
                {CLINIC.address} &middot; {CLINIC.hours} ({CLINIC.closedDay})
              </p>
            </div>
            <a
              href={`tel:${CLINIC.phoneTel}`}
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-brand-600 px-5 text-xs font-bold text-white hover:bg-brand-700"
            >
              <Phone className="h-3.5 w-3.5" /> Call {CLINIC.phoneRaw}
            </a>
          </div>
        </Reveal>
      </section>

      {/* Lightbox */}
      {lightbox && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-sm"
          onClick={() => setLightbox(null)}
        >
          <div
            className="relative max-w-4xl overflow-hidden rounded-2xl bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              aria-label="Close image preview"
              onClick={() => setLightbox(null)}
              className="absolute right-3 top-3 z-10 inline-flex h-9 w-9 items-center justify-center rounded-full bg-slate-900/80 text-white hover:bg-slate-900"
            >
              <X className="h-4 w-4" />
            </button>
            <img
              src={lightbox.src}
              alt={lightbox.title}
              className="max-h-[75vh] w-full bg-slate-900 object-contain"
            />
            <div className="p-4">
              <div className="text-sm font-bold text-slate-900">{lightbox.title}</div>
              <div className="mt-0.5 text-xs text-slate-600">{lightbox.caption}</div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
