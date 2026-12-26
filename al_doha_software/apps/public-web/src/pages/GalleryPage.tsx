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
        title="Photo Gallery | AL Doha Medical Center"
        description="Photos of AL Doha Medical Center in Banani, Dhaka including reception, pathology laboratory, and digital chest X-ray room."
        path="/gallery"
        keywords="AL Doha Medical Center photos, Banani medical center gallery, diagnostic lab photos Dhaka"
        jsonLd={buildClinicJsonLd()}
      />

      <PageBanner
        title="Photo Gallery"
        subtitle="Photos of our reception desk, pathology laboratory, and digital chest X-ray room at AL Doha Medical Center."
        breadcrumb="Gallery"
      />

      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap gap-2">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setFilter(cat)}
                className={`rounded-lg px-4 py-2 text-xs font-bold transition-colors ${
                  filter === cat
                    ? "bg-[#0041A2] text-white"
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
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0041A2] hover:underline"
          >
            <MapPin className="h-3.5 w-3.5" />
            <span>Open on Google Maps</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>

        <div className="mt-7 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {visibleImages.map((img, idx) => (
            <Reveal key={img.id} delayMs={idx * 60}>
              <button
                type="button"
                onClick={() => setLightbox(img)}
                className="group block w-full overflow-hidden rounded-xl border border-slate-200 bg-white text-left shadow-xs transition-all duration-300 hover:-translate-y-1 hover:shadow-lg"
              >
                <div className="relative aspect-[4/3] overflow-hidden bg-slate-100">
                  <img
                    src={img.src}
                    alt={img.title}
                    loading="lazy"
                    className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                </div>
                <div className="p-4">
                  <h2 className="text-base font-bold text-slate-900 group-hover:text-[#0041A2]">
                    {img.title}
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">{img.caption}</p>
                </div>
              </button>
            </Reveal>
          ))}
        </div>

        <Reveal className="mt-10">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-6">
            <div>
              <h3 className="text-base font-extrabold text-[#0B2C5F]">Visit Our Center</h3>
              <p className="mt-1 text-xs text-slate-600 sm:text-sm">
                {CLINIC.address} &middot; {CLINIC.hours} ({CLINIC.closedDay})
              </p>
            </div>
            <a
              href={`tel:${CLINIC.phoneTel}`}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0041A2] px-5 text-xs font-bold text-white hover:bg-[#00317D]"
            >
              <Phone className="h-3.5 w-3.5" /> Call {CLINIC.phoneRaw}
            </a>
          </div>
        </Reveal>
      </section>

      {lightbox && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4"
          onClick={() => setLightbox(null)}
        >
          <div
            className="relative max-w-4xl overflow-hidden rounded-xl bg-white shadow-2xl"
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
