import { Link } from "react-router-dom";
import {
  ArrowRight,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileSearch,
  FileText,
  FlaskConical,
  HeartPulse,
  MapPin,
  ScanLine,
  Stethoscope,
} from "lucide-react";
import { PageBanner } from "../components/PageBanner";
import { Reveal } from "../components/Reveal";
import { SeoHead } from "../components/SeoHead";
import { buildClinicJsonLd, CLINIC } from "../config/clinic";

const STEPS = [
  {
    num: "01",
    icon: FileText,
    title: "Document Verification & Registration",
    desc: "Present your original valid Passport, recent passport-size photographs (if required), and any BOESL / employer slip at our Banani reception counter.",
  },
  {
    num: "02",
    icon: Camera,
    title: "Digital Photo & Biometric Fingerprint",
    desc: "Our registration desk captures your high-resolution digital photograph and biometric fingerprint scan to link your identity accurately to your Medical ID.",
  },
  {
    num: "03",
    icon: FlaskConical,
    title: "Blood & Urine Sample Collection",
    desc: "Visit our hygienic phlebotomy room for sterile blood draw and routine urine collection. All vials are barcode-labeled immediately.",
  },
  {
    num: "04",
    icon: ScanLine,
    title: "Digital Chest X-Ray (P/A View)",
    desc: "Complete a quick, low-dose digital chest radiograph in our on-site radiology suite. Remove metallic jewelry or buttons before the scan.",
  },
  {
    num: "05",
    icon: Stethoscope,
    title: "Physician Physical & Vision Check-Up",
    desc: "Our examining doctor evaluates your blood pressure, heart/lung sounds, distant & near vision, ENT, and overall physical fitness.",
  },
  {
    num: "06",
    icon: FileSearch,
    title: "Online Report Check & Collection",
    desc: "Once laboratory and radiology reviews finish, verify your FIT/UNFIT status and full verified medical report online using your Passport Number and Medical ID.",
  },
];

const DOCUMENTS_REQUIRED = [
  "Original valid Passport (clear bio-data page & valid expiry)",
  "BOESL slip / job offer or agency referral letter (if applicable)",
  "Glasses or contact lenses (if you use corrective eyewear for vision test)",
  "Previous medical records or prescriptions (if taking regular medication)",
];

const PREPARATION_TIPS = [
  "Get 7–8 hours of proper rest the night before your medical examination.",
  "Drink clean water to stay hydrated; avoid heavy, overly oily, or sugary meals right before blood draw.",
  "Avoid energy drinks, excessive caffeine, or smoking on the morning of your test to keep blood pressure stable.",
  "Arrive early during visiting hours (Saturday – Thursday, 9:00 AM – 6:00 PM) for faster same-day processing.",
];

export function MedicalProcedurePage() {
  return (
    <div>
      <SeoHead
        title="Overseas Medical Check-Up Procedure & Documents | AL Doha Medical Center"
        description="Step-by-step overseas medical check-up procedure at AL Doha Medical Center in Banani, Dhaka: required documents, biometric registration, lab tests, chest X-ray, and online report check."
        path="/medical-procedure"
        keywords="overseas medical checkup procedure Bangladesh, documents needed for foreign medical test Dhaka, Banani medical center process, BOESL Jordan medical steps"
        jsonLd={buildClinicJsonLd()}
      />

      <PageBanner
        badge="Applicant Walkthrough"
        title="Step-by-Step Medical Procedure"
        subtitle="Everything you need to bring and expect during your overseas medical examination at AL Doha Medical Center in Banani, Dhaka."
        breadcrumb="Medical Procedure"
      />

      {/* 6-Step Process */}
      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <Reveal>
          <span className="text-xs font-bold uppercase tracking-wider text-brand-600">
            How Your Visit Works
          </span>
          <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            6 Simple Steps From Arrival to Verified Report
          </h2>
        </Reveal>

        <div className="mt-8 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {STEPS.map((step, idx) => {
            const Icon = step.icon;
            return (
              <Reveal key={step.num} delayMs={idx * 60}>
                <div className="relative h-full rounded-2xl border border-slate-200 bg-white p-6 shadow-xs transition-all hover:border-brand-300 hover:shadow-md">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-brand-600 font-mono text-xs font-extrabold text-white">
                      {step.num}
                    </span>
                    <Icon className="h-5 w-5 text-brand-500" />
                  </div>
                  <h3 className="mt-4 text-base font-bold text-slate-900">{step.title}</h3>
                  <p className="mt-2 text-xs leading-relaxed text-slate-600 sm:text-sm">
                    {step.desc}
                  </p>
                </div>
              </Reveal>
            );
          })}
        </div>
      </section>

      {/* Documents & Prep Checklist */}
      <section className="border-y border-slate-200/80 bg-white py-14">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 sm:px-6 lg:grid-cols-2 lg:px-8">
          <Reveal>
            <div className="h-full rounded-2xl border border-slate-200 bg-slate-50/70 p-6">
              <div className="flex items-center gap-2.5 text-brand-700">
                <ClipboardCheck className="h-5 w-5" />
                <h2 className="text-lg font-extrabold text-slate-900">What to Bring With You</h2>
              </div>
              <ul className="mt-4 space-y-3 text-xs leading-relaxed text-slate-700 sm:text-sm">
                {DOCUMENTS_REQUIRED.map((doc) => (
                  <li key={doc} className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                    <span>{doc}</span>
                  </li>
                ))}
              </ul>
            </div>
          </Reveal>

          <Reveal delayMs={80}>
            <div className="h-full rounded-2xl border border-slate-200 bg-slate-50/70 p-6">
              <div className="flex items-center gap-2.5 text-clinical-teal">
                <HeartPulse className="h-5 w-5" />
                <h2 className="text-lg font-extrabold text-slate-900">
                  Preparation Tips Before Your Visit
                </h2>
              </div>
              <ul className="mt-4 space-y-3 text-xs leading-relaxed text-slate-700 sm:text-sm">
                {PREPARATION_TIPS.map((tip) => (
                  <li key={tip} className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" />
                    <span>{tip}</span>
                  </li>
                ))}
              </ul>
            </div>
          </Reveal>
        </div>
      </section>

      {/* Visit Info Banner */}
      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <Reveal>
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-brand-900 p-6 text-white sm:p-8">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-2 text-xs font-bold text-emerald-300">
                <Clock className="h-4 w-4" />
                <span>
                  {CLINIC.hours} ({CLINIC.closedDay})
                </span>
              </div>
              <h3 className="text-lg font-extrabold">Walk-In Registration Available Daily</h3>
              <p className="flex items-center gap-1.5 text-xs text-blue-200">
                <MapPin className="h-3.5 w-3.5 shrink-0" /> {CLINIC.address}
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link
                to="/contact"
                className="inline-flex h-10 items-center gap-2 rounded-xl bg-white px-5 text-xs font-bold text-brand-700 hover:bg-blue-50"
              >
                <span>Directions &amp; Contact</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              <Link
                to="/#report-check"
                className="inline-flex h-10 items-center gap-2 rounded-xl border border-white/30 px-5 text-xs font-bold text-white hover:bg-white/10"
              >
                <FileSearch className="h-4 w-4" /> Check Report
              </Link>
            </div>
          </div>
        </Reveal>
      </section>
    </div>
  );
}
