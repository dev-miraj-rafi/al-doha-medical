import { Link } from "react-router-dom";
import {
  ArrowRight,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileText,
  FlaskConical,
  HeartPulse,
  MapPin,
  ScanLine,
  Search,
  Stethoscope,
} from "lucide-react";
import { PageBanner } from "../components/PageBanner";
import { Reveal } from "../components/Reveal";
import { SeoHead } from "../components/SeoHead";
import { buildClinicJsonLd, CLINIC } from "../config/clinic";

const STEPS = [
  {
    num: "1",
    icon: FileText,
    title: "Show Your Passport at Reception",
    desc: "Bring your original valid passport and any travel or agency slip to our reception counter.",
  },
  {
    num: "2",
    icon: Camera,
    title: "Photo & Fingerprint",
    desc: "Our staff will take your photo and fingerprint scan and give you a Medical ID.",
  },
  {
    num: "3",
    icon: FlaskConical,
    title: "Blood & Urine Sample",
    desc: "Give your blood and urine sample in our clean lab room. Every sample is labeled carefully.",
  },
  {
    num: "4",
    icon: ScanLine,
    title: "Digital Chest X-Ray",
    desc: "Take a quick chest X-ray in our X-ray room. Remove metal buttons or chains before the scan.",
  },
  {
    num: "5",
    icon: Stethoscope,
    title: "Doctor Check-Up",
    desc: "Our doctor checks your blood pressure, heart, lungs, eyes, ears, and general physical health.",
  },
  {
    num: "6",
    icon: Search,
    title: "Check Your Report Online",
    desc: "When your report is ready, enter your Passport Number or Medical ID on our home page to view it.",
  },
];

const BRING_LIST = [
  "Original valid Passport",
  "Photocopy of Passport (first page)",
  "Job visa slip or agency slip (if applicable)",
  "Eyeglasses (if you wear glasses for reading or distance)",
  "Current medicine prescription (if you take regular medicine)",
];

const PREP_TIPS = [
  "Sleep well (7–8 hours) the night before your test.",
  "Drink clean water and avoid very oily or sweet food before coming.",
  "Avoid smoking or energy drinks on the morning of your test so blood pressure stays normal.",
  "Try to arrive in the morning (Saturday – Thursday, 9:00 AM – 6:00 PM) for faster service.",
];

export function MedicalProcedurePage() {
  return (
    <div>
      <SeoHead
        title="Medical Procedure | AL Doha Medical Center Bangladesh"
        description="Simple step-by-step overseas medical check-up process at AL Doha Medical Center: what documents to bring, lab tests, chest X-ray, and how to check your report online."
        path="/medical-procedure"
        keywords="overseas medical checkup procedure Bangladesh, documents for foreign medical test, Banani medical checkup steps"
        jsonLd={buildClinicJsonLd()}
      />

      <PageBanner
        title="Medical Procedure"
        subtitle="Simple step-by-step guide on what to bring and how your overseas medical check-up works."
        breadcrumb="Medical Procedure"
      />

      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <Reveal>
          <h2 className="text-2xl font-extrabold text-[#0B2C5F]">How the Check-Up Works</h2>
        </Reveal>

        <div className="mt-7 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {STEPS.map((step, idx) => {
            const Icon = step.icon;
            return (
              <Reveal key={step.num} delayMs={idx * 50}>
                <div className="h-full rounded-xl border border-slate-200 bg-white p-6 shadow-2xs">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-[#0041A2] text-sm font-extrabold text-white">
                      {step.num}
                    </span>
                    <Icon className="h-5 w-5 text-[#0041A2]" />
                  </div>
                  <h3 className="mt-4 text-base font-bold text-slate-900">{step.title}</h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-600 sm:text-sm">
                    {step.desc}
                  </p>
                </div>
              </Reveal>
            );
          })}
        </div>
      </section>

      <section className="border-y border-slate-200 bg-white py-12">
        <div className="mx-auto grid max-w-7xl gap-6 px-4 sm:px-6 lg:grid-cols-2 lg:px-8">
          <Reveal>
            <div className="h-full rounded-xl border border-slate-200 bg-[#F7F9FC] p-6">
              <div className="flex items-center gap-2 text-[#0B2C5F]">
                <ClipboardCheck className="h-5 w-5 text-[#0041A2]" />
                <h2 className="text-lg font-extrabold">What to Bring</h2>
              </div>
              <ul className="mt-4 space-y-2.5 text-xs leading-relaxed text-slate-700 sm:text-sm">
                {BRING_LIST.map((doc) => (
                  <li key={doc} className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#0B6B3A]" />
                    <span>{doc}</span>
                  </li>
                ))}
              </ul>
            </div>
          </Reveal>

          <Reveal delayMs={70}>
            <div className="h-full rounded-xl border border-slate-200 bg-[#F7F9FC] p-6">
              <div className="flex items-center gap-2 text-[#0B2C5F]">
                <HeartPulse className="h-5 w-5 text-[#0B6B3A]" />
                <h2 className="text-lg font-extrabold">Tips Before You Come</h2>
              </div>
              <ul className="mt-4 space-y-2.5 text-xs leading-relaxed text-slate-700 sm:text-sm">
                {PREP_TIPS.map((tip) => (
                  <li key={tip} className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#0041A2]" />
                    <span>{tip}</span>
                  </li>
                ))}
              </ul>
            </div>
          </Reveal>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-[#0B2C5F] p-6 text-white sm:p-8">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 text-xs font-bold text-emerald-300">
              <Clock className="h-4 w-4" />
              <span>
                {CLINIC.hours} ({CLINIC.closedDay})
              </span>
            </div>
            <h3 className="text-lg font-extrabold">Walk-In Registration Open 6 Days a Week</h3>
            <p className="flex items-center gap-1.5 text-xs text-blue-100">
              <MapPin className="h-3.5 w-3.5 shrink-0" /> {CLINIC.address}
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              to="/contact"
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-white px-5 text-xs font-bold text-[#0B2C5F] hover:bg-blue-50"
            >
              <span>Location &amp; Contact</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
            <Link
              to="/#report-check"
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-white/30 px-5 text-xs font-bold text-white hover:bg-white/10"
            >
              <Search className="h-4 w-4" /> Check Report
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
