import { useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  Award,
  CheckCircle2,
  Clock,
  ExternalLink,
  FlaskConical,
  Globe2,
  MapPin,
  MessageCircle,
  Microscope,
  Phone,
  ScanLine,
  Stethoscope,
  X,
} from "lucide-react";
import { Reveal } from "../components/Reveal";
import { ReportCheckSection } from "../components/ReportCheckSection";
import { SeoHead } from "../components/SeoHead";
import { buildClinicJsonLd, CLINIC } from "../config/clinic";
import { GALLERY_IMAGES, type GalleryImageItem } from "../config/gallery";

const CORE_SERVICES = [
  {
    icon: Stethoscope,
    title: "Physical Examination",
    desc: "Full check-up by our medical doctor covering heart, lungs, blood pressure, vision, ENT, and general health.",
  },
  {
    icon: ScanLine,
    title: "Digital Chest X-Ray",
    desc: "Clear digital chest X-ray (P/A view) checked carefully by qualified specialists.",
  },
  {
    icon: FlaskConical,
    title: "Blood & Urine Lab Tests",
    desc: "Blood group, Hb%, blood sugar, liver function (SGPT, SGOT, Bilirubin), kidney Creatinine, and urine tests.",
  },
  {
    icon: Microscope,
    title: "Infectious Disease Tests",
    desc: "Accurate laboratory screening for HIV I & II, Hepatitis B (HBsAg), Hepatitis C, VDRL, TPHA, and Malaria.",
  },
  {
    icon: Award,
    title: "BOESL Jordan Medical",
    desc: "Medical check-up for BOESL Jordan applicants with clear documentation and timely reports.",
  },
  {
    icon: Globe2,
    title: "Worldwide Overseas Medical",
    desc: "Health check-ups for foreign employment and international travel to countries around the world.",
  },
];

const SIMPLE_STEPS = [
  { step: "1", title: "Bring Your Passport", text: "Come with your original valid passport and any job or BOESL slip." },
  { step: "2", title: "Desk Registration", text: "Quick photo and fingerprint registration at our Banani reception." },
  { step: "3", title: "Lab, X-Ray & Doctor", text: "Complete blood test, urine test, chest X-ray, and doctor exam in one visit." },
  { step: "4", title: "Check Report Online", text: "Search your Passport Number or Medical ID anytime to see your report." },
];

export function HomePage() {
  const [lightbox, setLightbox] = useState<GalleryImageItem | null>(null);

  return (
    <div>
      <SeoHead
        title="AL Doha Medical Center | Overseas Medical Check-Up Center in Bangladesh"
        description="Check your medical report online by Passport Number or Medical ID. AL Doha Medical Center in Banani, Dhaka is a Government-approved medical center serving applicants from all over Bangladesh."
        path="/"
        keywords="AL Doha Medical Center, medical report check online Bangladesh, overseas medical checkup Bangladesh, BOESL Jordan medical center Dhaka, Banani medical center"
        jsonLd={buildClinicJsonLd()}
      />

      {/* 1. FIRST ON HOME PAGE: Official Header + Single-Box Report Search */}
      <ReportCheckSection />

      {/* 2. SECOND ON HOME PAGE: Google Map & Banani Location */}
      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <Reveal>
          <div className="grid items-stretch gap-6 lg:grid-cols-12">
            {/* Map */}
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm lg:col-span-7">
              <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-3">
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <MapPin className="h-4 w-4 text-[#0041A2]" />
                  <span>Location Map — Banani, Dhaka</span>
                </div>
                <a
                  href={CLINIC.googleMapsShortUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-bold text-[#0041A2] hover:underline"
                >
                  <span>Open Google Maps</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
              <iframe
                title="AL Doha Medical Center Banani Dhaka Map"
                src={CLINIC.googleMapsEmbedUrl}
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
                className="h-[340px] w-full border-0 sm:h-[370px]"
              />
            </div>

            {/* Direct Address & Hours */}
            <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-5">
              <div>
                <h2 className="text-xl font-extrabold text-[#0B2C5F] sm:text-2xl">
                  Visit Our Medical Center
                </h2>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                  Our center is located beside Sainik Club in Banani, Dhaka — easy to reach from
                  Airport Road, Kakoli, Mohakhali, and all districts of Bangladesh.
                </p>

                <div className="mt-5 space-y-3 text-sm">
                  <div className="flex items-start gap-3 rounded-lg bg-slate-50 p-3">
                    <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#0041A2]" />
                    <div>
                      <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                        Address
                      </div>
                      <div className="mt-0.5 font-semibold text-slate-900">{CLINIC.address}</div>
                    </div>
                  </div>

                  <div className="flex items-start gap-3 rounded-lg bg-slate-50 p-3">
                    <Phone className="mt-0.5 h-4 w-4 shrink-0 text-[#0B6B3A]" />
                    <div>
                      <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                        Phone &amp; WhatsApp
                      </div>
                      <a
                        href={`tel:${CLINIC.phoneTel}`}
                        className="mt-0.5 block font-mono text-base font-bold text-slate-900 hover:text-[#0041A2]"
                      >
                        {CLINIC.phoneDisplay}
                      </a>
                    </div>
                  </div>

                  <div className="flex items-start gap-3 rounded-lg bg-slate-50 p-3">
                    <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#0041A2]" />
                    <div>
                      <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                        Opening Hours
                      </div>
                      <div className="mt-0.5 font-semibold text-slate-900">{CLINIC.hours}</div>
                      <div className="text-xs text-slate-500">{CLINIC.closedDay}</div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-5 grid grid-cols-2 gap-3">
                <a
                  href={CLINIC.googleMapsShortUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[#0041A2] px-4 text-xs font-bold text-white hover:bg-[#00317D]"
                >
                  <MapPin className="h-4 w-4" /> Directions
                </a>
                <a
                  href={CLINIC.whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[#0B6B3A] px-4 text-xs font-bold text-white hover:bg-[#08552E]"
                >
                  <MessageCircle className="h-4 w-4" /> WhatsApp
                </a>
              </div>
            </div>
          </div>
        </Reveal>
      </section>

      {/* 3. ABOUT US & APPROVALS (Natural, Human Section Below) */}
      <section className="border-y border-slate-200 bg-white py-12">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <Reveal>
            <div className="grid gap-8 lg:grid-cols-12 lg:items-center">
              <div className="lg:col-span-6">
                <h2 className="text-2xl font-extrabold text-[#0B2C5F] sm:text-3xl">
                  About AL Doha Medical Center
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-[15px]">
                  AL Doha Medical Center provides honest and reliable overseas medical check-ups
                  for workers, professionals, and travelers from all across Bangladesh. All tests,
                  from blood work and digital chest X-ray to doctor check-up, are done inside our
                  Banani center.
                </p>
                <p className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-[15px]">
                  We are a Government-approved medical center and hold official{" "}
                  <strong>BOESL approval for Jordan</strong>, while also serving applicants going
                  to countries worldwide.
                </p>

                <ul className="mt-4 space-y-2 text-sm text-slate-700">
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#0B6B3A]" />
                    <span>Serving applicants from all 64 districts of Bangladesh.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#0B6B3A]" />
                    <span>BOESL approved medical check-up center for Jordan.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#0B6B3A]" />
                    <span>Overseas medical screening for destinations worldwide.</span>
                  </li>
                </ul>

                <div className="mt-6 flex flex-wrap gap-3">
                  <Link
                    to="/about"
                    className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0041A2] px-5 text-xs font-bold text-white hover:bg-[#00317D]"
                  >
                    <span>Read More About Us</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                  <Link
                    to="/medical-procedure"
                    className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 text-xs font-bold text-slate-800 hover:bg-slate-50"
                  >
                    <span>See Medical Steps</span>
                  </Link>
                </div>
              </div>

              {/* 4 Simple Visit Steps */}
              <div className="grid gap-4 sm:grid-cols-2 lg:col-span-6">
                {SIMPLE_STEPS.map((item, idx) => (
                  <Reveal key={item.step} delayMs={idx * 60}>
                    <div className="h-full rounded-xl border border-slate-200 bg-[#F7F9FC] p-5">
                      <div className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#0041A2] text-xs font-extrabold text-white">
                        {item.step}
                      </div>
                      <h3 className="mt-3 text-sm font-bold text-slate-900">{item.title}</h3>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600">{item.text}</p>
                    </div>
                  </Reveal>
                ))}
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* 4. SERVICES */}
      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <Reveal>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="text-2xl font-extrabold text-[#0B2C5F] sm:text-3xl">
                Our Medical Services
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Complete health check-up, laboratory tests, and digital X-ray under one roof.
              </p>
            </div>
            <Link
              to="/services"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0041A2] hover:underline"
            >
              <span>All Services</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </Reveal>

        <div className="mt-7 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {CORE_SERVICES.map((svc, idx) => {
            const Icon = svc.icon;
            return (
              <Reveal key={svc.title} delayMs={idx * 50}>
                <div className="h-full rounded-xl border border-slate-200 bg-white p-5 shadow-2xs transition-shadow hover:shadow-md">
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#EAF1FB] text-[#0041A2]">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="mt-3.5 text-base font-bold text-slate-900">{svc.title}</h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{svc.desc}</p>
                </div>
              </Reveal>
            );
          })}
        </div>
      </section>

      {/* 5. CLINIC GALLERY */}
      <section className="border-t border-slate-200 bg-white py-12">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <Reveal>
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h2 className="text-2xl font-extrabold text-[#0B2C5F] sm:text-3xl">
                  Our Clinic Gallery
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  Reception desk, pathology laboratory, and digital X-ray room at AL Doha Medical
                  Center.
                </p>
              </div>
              <Link
                to="/gallery"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-800 hover:bg-slate-50"
              >
                <span>View Gallery</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </Reveal>

          <div className="mt-7 grid gap-6 sm:grid-cols-3">
            {GALLERY_IMAGES.map((img, idx) => (
              <Reveal key={img.id} delayMs={idx * 70}>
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
                    <h3 className="text-sm font-bold text-slate-900 group-hover:text-[#0041A2]">
                      {img.title}
                    </h3>
                    <p className="mt-1 line-clamp-2 text-xs text-slate-500">{img.caption}</p>
                  </div>
                </button>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* Lightbox */}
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
