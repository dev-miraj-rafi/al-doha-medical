import { useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  ArrowRight,
  Award,
  CheckCircle2,
  ClipboardList,
  Clock,
  ExternalLink,
  FlaskConical,
  Globe2,
  MapPin,
  MessageCircle,
  Microscope,
  Phone,
  ScanLine,
  ShieldCheck,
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
    title: "General Physical Examination",
    desc: "Complete physician evaluation covering cardiovascular, respiratory, ENT, vision, systemic health, and medical history.",
  },
  {
    icon: ScanLine,
    title: "Digital Chest X-Ray (P/A View)",
    desc: "High-resolution digital radiography evaluated by qualified specialists for cardiopulmonary and pulmonary screening.",
  },
  {
    icon: FlaskConical,
    title: "Biochemistry & Hematology Lab",
    desc: "Automated Haemoglobin, Blood Grouping, RBS/FBS, S. Bilirubin, SGPT, SGOT, and Serum Creatinine analysis.",
  },
  {
    icon: Microscope,
    title: "Infectious Disease Serology",
    desc: "Accurate ELISA & serological screening for HIV I & II, HBsAg, Anti-HCV, VDRL, TPHA, Malaria, and Microfilaria.",
  },
  {
    icon: Award,
    title: "BOESL Jordan Medical Check-Up",
    desc: "Officially approved by BOESL for Jordan employment applicants with verified reporting and streamlined processing.",
  },
  {
    icon: Globe2,
    title: "Worldwide Overseas Medicals",
    desc: "Trusted pre-departure health screening for workers, professionals, and travelers heading to destinations worldwide.",
  },
];

const QUICK_STEPS = [
  { step: "01", title: "Bring Passport & Documents", text: "Visit our Banani center with your original passport and required visa/BOESL slip." },
  { step: "02", title: "Registration & Biometrics", text: "Fast desk registration with digital photo & fingerprint verification." },
  { step: "03", title: "Lab, X-Ray & Doctor Exam", text: "All blood/urine tests, digital chest X-ray, and physical check-up under one roof." },
  { step: "04", title: "Online Report Verification", text: "Check your FIT/UNFIT status and full verified medical report online anytime." },
];

export function HomePage() {
  const [lightbox, setLightbox] = useState<GalleryImageItem | null>(null);

  return (
    <div>
      <SeoHead
        title="AL Doha Medical Center | Govt. & BOESL Approved Overseas Medical Check-Up Center in Banani, Dhaka"
        description="Check your overseas medical report online by Passport Number and Medical ID. AL Doha Medical Center in Banani, Dhaka is Government-approved and BOESL (Jordan) approved for foreign employment medical check-ups worldwide."
        path="/"
        keywords="AL Doha Medical Center, overseas medical checkup center Dhaka, Banani medical center, BOESL approved medical center Jordan, foreign medical checkup Bangladesh, online medical report check by passport number"
        jsonLd={buildClinicJsonLd()}
      />

      {/* 1. FIRST ON HOME PAGE: Hero + Online Medical Report Check */}
      <ReportCheckSection />

      {/* 2. SECOND ON HOME PAGE: Google Map & Official Banani Location */}
      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <Reveal>
          <div className="grid items-stretch gap-6 lg:grid-cols-12">
            {/* Map Frame */}
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-md lg:col-span-7">
              <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-3">
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <MapPin className="h-4 w-4 text-brand-600" />
                  <span>AL Doha Medical Center — Google Map Location</span>
                </div>
                <a
                  href={CLINIC.googleMapsShortUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-bold text-brand-600 hover:text-brand-700"
                >
                  <span>Open Map</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
              <iframe
                title="AL Doha Medical Center Banani Dhaka Map"
                src={CLINIC.googleMapsEmbedUrl}
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
                className="h-[340px] w-full border-0 sm:h-[380px]"
              />
            </div>

            {/* Direct Clinic Location & Contact Box */}
            <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-md lg:col-span-5">
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-3 py-1 text-xs font-bold text-brand-700">
                  <MapPin className="h-3.5 w-3.5" /> Sainik Club, Banani, Dhaka
                </span>
                <h2 className="mt-3 text-2xl font-extrabold tracking-tight text-slate-900">
                  Visit AL Doha Medical Center
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  Conveniently located near Sainik Club &amp; Kakoli in Banani, Dhaka for fast,
                  accurate overseas employment and international travel medical check-ups.
                </p>

                <div className="mt-5 space-y-3.5 text-sm">
                  <div className="flex items-start gap-3 rounded-xl bg-slate-50 p-3.5">
                    <MapPin className="mt-0.5 h-5 w-5 shrink-0 text-brand-600" />
                    <div>
                      <div className="text-xs font-bold uppercase tracking-wide text-slate-500">
                        Official Address
                      </div>
                      <div className="mt-0.5 font-semibold text-slate-900">{CLINIC.address}</div>
                    </div>
                  </div>

                  <div className="flex items-start gap-3 rounded-xl bg-slate-50 p-3.5">
                    <Phone className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                    <div>
                      <div className="text-xs font-bold uppercase tracking-wide text-slate-500">
                        Phone &amp; WhatsApp Desk
                      </div>
                      <a
                        href={`tel:${CLINIC.phoneTel}`}
                        className="mt-0.5 block font-mono text-base font-bold text-slate-900 hover:text-brand-600"
                      >
                        {CLINIC.phoneDisplay}
                      </a>
                    </div>
                  </div>

                  <div className="flex items-start gap-3 rounded-xl bg-slate-50 p-3.5">
                    <Clock className="mt-0.5 h-5 w-5 shrink-0 text-brand-600" />
                    <div>
                      <div className="text-xs font-bold uppercase tracking-wide text-slate-500">
                        Visiting Hours
                      </div>
                      <div className="mt-0.5 font-semibold text-slate-900">{CLINIC.hours}</div>
                      <div className="text-xs text-slate-500">{CLINIC.closedDay}</div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-6 grid grid-cols-2 gap-3">
                <a
                  href={CLINIC.googleMapsShortUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 text-xs font-bold text-white shadow-sm transition-colors hover:bg-brand-700"
                >
                  <MapPin className="h-4 w-4" /> Get Directions
                </a>
                <a
                  href={CLINIC.whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-xs font-bold text-white shadow-sm transition-colors hover:bg-emerald-700"
                >
                  <MessageCircle className="h-4 w-4" /> WhatsApp Us
                </a>
              </div>
            </div>
          </div>
        </Reveal>
      </section>

      {/* 3. OFFICIAL APPROVALS & WHY AL DOHA */}
      <section className="border-y border-slate-200/80 bg-white py-14">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <Reveal>
            <div className="grid gap-8 lg:grid-cols-12 lg:items-center">
              <div className="lg:col-span-6">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700 ring-1 ring-emerald-200">
                  <ShieldCheck className="h-3.5 w-3.5" /> Trusted Diagnostic Center in Bangladesh
                </span>
                <h2 className="mt-3 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
                  Government &amp; BOESL Approved Overseas Health Check-Up Center
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-[15px]">
                  <strong>AL Doha Medical Center</strong> provides reliable, transparent, and
                  timely pre-departure medical examinations in Banani, Dhaka for Bangladeshi
                  professionals, skilled workers, and travelers bound for destinations worldwide.
                </p>

                <ul className="mt-5 space-y-2.5 text-sm font-medium text-slate-700">
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                    <span>
                      <strong>Government Approved</strong> diagnostic &amp; overseas health check-up
                      facility in Dhaka.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                    <span>
                      <strong>BOESL Approved for Jordan</strong> employment medical examinations.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                    <span>
                      Comprehensive medical screening for <strong>worldwide destinations</strong>{" "}
                      across Asia, Europe, and the Middle East.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                    <span>
                      Automated digital laboratory, digital chest X-ray, and instant 24/7 online
                      report verification.
                    </span>
                  </li>
                </ul>

                <div className="mt-6 flex flex-wrap gap-3">
                  <Link
                    to="/about"
                    className="inline-flex h-10 items-center gap-2 rounded-xl bg-brand-600 px-5 text-xs font-bold text-white shadow-sm hover:bg-brand-700"
                  >
                    <span>About Our Center</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                  <Link
                    to="/fitness-criteria"
                    className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 text-xs font-bold text-slate-800 hover:bg-slate-50"
                  >
                    <span>View Fitness Criteria</span>
                  </Link>
                </div>
              </div>

              {/* 4-Step Medical Procedure Summary */}
              <div className="grid gap-4 sm:grid-cols-2 lg:col-span-6">
                {QUICK_STEPS.map((item, idx) => (
                  <Reveal key={item.step} delayMs={idx * 70}>
                    <div className="h-full rounded-2xl border border-slate-200 bg-slate-50/80 p-5 transition-all hover:border-brand-200 hover:bg-white hover:shadow-md">
                      <div className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-brand-600 font-mono text-xs font-extrabold text-white">
                        {item.step}
                      </div>
                      <h3 className="mt-3 text-sm font-bold text-slate-900">{item.title}</h3>
                      <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{item.text}</p>
                    </div>
                  </Reveal>
                ))}
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* 4. CORE MEDICAL SERVICES GRID */}
      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <Reveal>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-2xl">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-brand-600">
                <Activity className="h-3.5 w-3.5" /> Diagnostic &amp; Screening Capabilities
              </span>
              <h2 className="mt-1.5 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
                Our Medical Check-Up Services
              </h2>
              <p className="mt-2 text-sm text-slate-600">
                Complete physical, radiological, and laboratory investigations under one roof in
                Banani, Dhaka.
              </p>
            </div>
            <Link
              to="/services"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-brand-600 hover:text-brand-700"
            >
              <span>Explore All Services</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </Reveal>

        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {CORE_SERVICES.map((svc, idx) => {
            const Icon = svc.icon;
            return (
              <Reveal key={svc.title} delayMs={idx * 60}>
                <div className="group h-full rounded-2xl border border-slate-200 bg-white p-6 shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-lg">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-50 text-brand-600 transition-colors group-hover:bg-brand-600 group-hover:text-white">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="mt-4 text-base font-bold text-slate-900">{svc.title}</h3>
                  <p className="mt-2 text-xs leading-relaxed text-slate-600">{svc.desc}</p>
                </div>
              </Reveal>
            );
          })}
        </div>
      </section>

      {/* 5. BOTTOM OF HOME PAGE: Animated Clinic Gallery Showcase */}
      <section className="border-t border-slate-200/80 bg-gradient-to-b from-white to-slate-100/80 py-14">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <Reveal>
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-clinical-teal">
                  <ClipboardList className="h-3.5 w-3.5" /> Inside AL Doha Medical Center
                </span>
                <h2 className="mt-1.5 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
                  Our Facility &amp; Diagnostic Gallery
                </h2>
                <p className="mt-1.5 text-sm text-slate-600">
                  Clean clinical environment, automated lab analyzers, and digital radiology at
                  Sainik Club, Banani.
                </p>
              </div>
              <Link
                to="/gallery"
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-800 shadow-xs hover:bg-slate-50"
              >
                <span>View Full Gallery</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </Reveal>

          <div className="mt-8 grid gap-6 sm:grid-cols-3">
            {GALLERY_IMAGES.map((img, idx) => (
              <Reveal key={img.id} delayMs={idx * 80}>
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
                    <span className="absolute left-3 top-3 rounded-full bg-slate-900/75 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white backdrop-blur">
                      {img.category}
                    </span>
                  </div>
                  <div className="p-4">
                    <h3 className="text-sm font-bold text-slate-900 group-hover:text-brand-600">
                      {img.title}
                    </h3>
                    <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-500">
                      {img.caption}
                    </p>
                  </div>
                </button>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* Lightbox Modal */}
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
              className="max-h-[75vh] w-full object-contain bg-slate-900"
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
