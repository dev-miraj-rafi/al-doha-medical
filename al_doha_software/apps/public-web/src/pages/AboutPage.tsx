import { Link } from "react-router-dom";
import {
  ArrowRight,
  Award,
  CheckCircle2,
  Clock,
  FileSearch,
  Globe2,
  HeartHandshake,
  MapPin,
  Microscope,
  ShieldCheck,
  Users,
} from "lucide-react";
import { PageBanner } from "../components/PageBanner";
import { Reveal } from "../components/Reveal";
import { SeoHead } from "../components/SeoHead";
import { buildClinicJsonLd, CLINIC } from "../config/clinic";

const WHY_CHOOSE_US = [
  {
    icon: ShieldCheck,
    title: "Government Approved Center",
    desc: "Operating in full compliance with Bangladesh national diagnostic standards and ethical clinical reporting protocols.",
  },
  {
    icon: Award,
    title: "BOESL Approved for Jordan",
    desc: "Officially authorized to perform overseas employment medical check-ups for BOESL Jordan applicants with verified documentation.",
  },
  {
    icon: Globe2,
    title: "Worldwide Destination Support",
    desc: "Serving skilled workers, professionals, students, and international travelers heading across Asia, Europe, and the Middle East.",
  },
  {
    icon: Microscope,
    title: "Modern In-House Diagnostics",
    desc: "Automated clinical biochemistry, hematology, ELISA serology, and digital chest X-ray completed under one roof.",
  },
  {
    icon: Clock,
    title: "Fast & Transparent Reporting",
    desc: "Streamlined registration, biometric verification, and same-center testing minimize waiting time for every applicant.",
  },
  {
    icon: FileSearch,
    title: "24/7 Online Report Verification",
    desc: "Applicants and authorized employers can confirm FIT/UNFIT status and view verified digital reports anytime online.",
  },
];

const CORE_VALUES = [
  {
    title: "Clinical Accuracy First",
    text: "Every laboratory specimen and digital chest radiograph undergoes calibrated multi-step verification before physician sign-off.",
  },
  {
    title: "Applicant Respect & Clarity",
    text: "Clear guidance from reception to report delivery, with patient privacy protected at every stage of examination.",
  },
  {
    title: "Accessible Banani Location",
    text: "Located right beside Sainik Club in Banani, Dhaka — easily reachable from Dhaka Airport, Kakoli, Mohakhali, and major bus hubs.",
  },
];

export function AboutPage() {
  return (
    <div>
      <SeoHead
        title="About Us | AL Doha Medical Center — Banani, Dhaka"
        description="Learn about AL Doha Medical Center in Banani, Dhaka — a Government-approved and BOESL (Jordan) approved overseas health check-up and diagnostic center serving travelers worldwide."
        path="/about"
        keywords="about AL Doha Medical Center, Banani medical center Dhaka, BOESL approved medical center Bangladesh, government approved overseas medical center Dhaka"
        jsonLd={buildClinicJsonLd()}
      />

      <PageBanner
        badge="Government & BOESL (Jordan) Approved"
        title="About AL Doha Medical Center"
        subtitle="A dedicated overseas health check-up and diagnostic medical center in Banani, Dhaka committed to accurate, transparent, and timely pre-departure medical screening."
        breadcrumb="About Us"
      />

      {/* Who We Are & What We Do */}
      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="grid gap-8 lg:grid-cols-12 lg:items-center">
          <Reveal className="lg:col-span-7">
            <span className="text-xs font-bold uppercase tracking-wider text-brand-600">
              Who We Are
            </span>
            <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
              Trusted Pre-Departure Medical Screening in the Heart of Dhaka
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-slate-600 sm:text-[15px]">
              <strong>AL Doha Medical Center</strong> is an established, Government-approved
              medical check-up and diagnostic center located at Sainik Club, Banani, Dhaka-1213. We
              specialize in comprehensive health fitness evaluations for Bangladeshi citizens
              preparing for overseas employment, international careers, and foreign travel
              worldwide.
            </p>
            <p className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-[15px]">
              We are proud to be officially <strong>BOESL Approved for Jordan</strong> employment
              medical examinations while serving applicants bound for diverse global destinations.
              Our experienced physicians, radiographers, and medical technologists ensure every
              applicant receives respectful care, strict sample integrity, and verified reporting.
            </p>

            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              {[
                "Qualified MBBS Physicians & Radiologists",
                "Automated Biochemistry & Serology Lab",
                "High-Resolution Digital Chest X-Ray",
                "Direct Online Passport & ID Verification",
              ].map((point) => (
                <div
                  key={point}
                  className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-800 shadow-xs"
                >
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                  <span>{point}</span>
                </div>
              ))}
            </div>
          </Reveal>

          <Reveal delayMs={100} className="lg:col-span-5">
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-md">
              <img
                src="/gallery/reception.jpg"
                alt="AL Doha Medical Center Reception in Banani, Dhaka"
                className="aspect-[4/3] w-full object-cover"
              />
              <div className="space-y-3 p-6">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-clinical-teal">
                  <HeartHandshake className="h-4 w-4" /> Our Mission
                </div>
                <p className="text-sm leading-relaxed text-slate-600">
                  To empower overseas Bangladeshi workers and international travelers with fast,
                  honest, and globally reliable health screening supported by modern digital
                  diagnostics.
                </p>
                <div className="flex items-start gap-2 rounded-xl bg-slate-50 p-3 text-xs text-slate-700">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" />
                  <span>{CLINIC.address}</span>
                </div>
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* Why Choose Us */}
      <section className="border-y border-slate-200/80 bg-white py-14">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <Reveal>
            <div className="max-w-2xl">
              <span className="text-xs font-bold uppercase tracking-wider text-brand-600">
                Why Choose AL Doha
              </span>
              <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
                Built for Accuracy, Speed, and Applicant Confidence
              </h2>
            </div>
          </Reveal>

          <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {WHY_CHOOSE_US.map((item, idx) => {
              const Icon = item.icon;
              return (
                <Reveal key={item.title} delayMs={idx * 60}>
                  <div className="h-full rounded-2xl border border-slate-200 bg-slate-50/70 p-6 transition-all hover:border-brand-200 hover:bg-white hover:shadow-md">
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-600 text-white shadow-sm">
                      <Icon className="h-5 w-5" />
                    </div>
                    <h3 className="mt-4 text-base font-bold text-slate-900">{item.title}</h3>
                    <p className="mt-2 text-xs leading-relaxed text-slate-600">{item.desc}</p>
                  </div>
                </Reveal>
              );
            })}
          </div>
        </div>
      </section>

      {/* Clinical Pillars + CTA */}
      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="grid gap-6 md:grid-cols-3">
          {CORE_VALUES.map((v, idx) => (
            <Reveal key={v.title} delayMs={idx * 70}>
              <div className="h-full rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                <div className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
                  <Users className="h-4 w-4" />
                </div>
                <h3 className="mt-3 text-base font-bold text-slate-900">{v.title}</h3>
                <p className="mt-2 text-xs leading-relaxed text-slate-600">{v.text}</p>
              </div>
            </Reveal>
          ))}
        </div>

        <Reveal className="mt-10">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-brand-900 px-6 py-7 text-white sm:px-8">
            <div>
              <h3 className="text-lg font-extrabold">Ready to Verify Your Medical Report?</h3>
              <p className="mt-1 text-xs text-blue-200 sm:text-sm">
                Check your fitness result instantly online or visit our Banani center Sat–Thu,
                9:00 AM – 6:00 PM.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link
                to="/#report-check"
                className="inline-flex h-10 items-center gap-2 rounded-xl bg-white px-5 text-xs font-bold text-brand-700 hover:bg-blue-50"
              >
                <FileSearch className="h-4 w-4" /> Check Report Online
              </Link>
              <Link
                to="/contact"
                className="inline-flex h-10 items-center gap-2 rounded-xl border border-white/30 px-5 text-xs font-bold text-white hover:bg-white/10"
              >
                <span>Contact Center</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </Reveal>
      </section>
    </div>
  );
}
