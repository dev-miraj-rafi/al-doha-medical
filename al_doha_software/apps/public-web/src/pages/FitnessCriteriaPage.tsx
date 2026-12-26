import { Link } from "react-router-dom";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Info,
  Search,
  Stethoscope,
  XCircle,
} from "lucide-react";
import { PageBanner } from "../components/PageBanner";
import { Reveal } from "../components/Reveal";
import { SeoHead } from "../components/SeoHead";
import { buildClinicJsonLd } from "../config/clinic";

const STATUS_LIST = [
  {
    status: "FIT",
    icon: CheckCircle2,
    classes: "border-emerald-200 bg-emerald-50 text-emerald-950",
    badge: "bg-emerald-600 text-white",
    desc: "All medical tests, X-ray, and doctor check-ups are clear. You are medically fit to travel.",
  },
  {
    status: "HELD UP",
    icon: AlertTriangle,
    classes: "border-amber-200 bg-amber-50 text-amber-950",
    badge: "bg-amber-600 text-white",
    desc: "A temporary issue (such as high blood pressure, sugar level, or repeat X-ray) needs a follow-up check before the final result.",
  },
  {
    status: "UNFIT",
    icon: XCircle,
    classes: "border-red-200 bg-red-50 text-red-950",
    badge: "bg-red-600 text-white",
    desc: "A medical condition was found that does not meet the destination country's health rules.",
  },
  {
    status: "PENDING",
    icon: Clock,
    classes: "border-blue-200 bg-blue-50 text-blue-950",
    badge: "bg-[#0041A2] text-white",
    desc: "Lab tests or doctor review are still in progress. Please check again later.",
  },
];

const CRITERIA_LIST = [
  {
    title: "Infectious Diseases",
    items: [
      "HIV I & II positive",
      "Hepatitis B (HBsAg) or Hepatitis C (Anti-HCV) positive",
      "Active Tuberculosis (TB) on chest X-ray",
      "Untreated VDRL / TPHA or active Malaria",
    ],
  },
  {
    title: "Chest & Heart Health",
    items: [
      "Serious lung infection, fluid, or major scarring on chest X-ray",
      "Very high uncontrolled blood pressure or severe heart disease",
      "Severe chronic breathing problems",
    ],
  },
  {
    title: "Sugar, Liver & Kidney",
    items: [
      "Uncontrolled high blood sugar (Diabetes)",
      "Very high liver enzyme results (S. Bilirubin, SGPT, SGOT)",
      "High kidney Creatinine showing kidney problems",
    ],
  },
  {
    title: "Vision & Physical Fitness",
    items: [
      "Severe vision or hearing loss that cannot be corrected",
      "Major physical disability that prevents safe work",
      "Severe mental or neurological illness",
    ],
  },
];

export function FitnessCriteriaPage() {
  return (
    <div>
      <SeoHead
        title="Fitness Criteria | AL Doha Medical Center Bangladesh"
        description="Simple guide to overseas medical fitness results (FIT, HELD UP, UNFIT, PENDING) and common health conditions checked during foreign medical exams in Bangladesh."
        path="/fitness-criteria"
        keywords="overseas medical fitness criteria Bangladesh, medical unfit reasons Bangladesh, held up medical report meaning"
        jsonLd={buildClinicJsonLd()}
      />

      <PageBanner
        title="Fitness Criteria"
        subtitle="What FIT, HELD UP, and UNFIT mean, and the main health checks required for overseas work."
        breadcrumb="Fitness Criteria"
      />

      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <Reveal>
          <h2 className="text-2xl font-extrabold text-[#0B2C5F]">Medical Status Meanings</h2>
        </Reveal>

        <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {STATUS_LIST.map((item, idx) => {
            const Icon = item.icon;
            return (
              <Reveal key={item.status} delayMs={idx * 50}>
                <div className={`h-full rounded-xl border p-5 ${item.classes}`}>
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-extrabold ${item.badge}`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {item.status}
                  </span>
                  <p className="mt-3 text-xs leading-relaxed sm:text-sm">{item.desc}</p>
                </div>
              </Reveal>
            );
          })}
        </div>
      </section>

      <section className="border-y border-slate-200 bg-white py-12">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <Reveal>
            <h2 className="text-2xl font-extrabold text-[#0B2C5F]">
              Main Health Conditions Checked
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Doctors check the following areas to decide whether an applicant is fit to work
              abroad.
            </p>
          </Reveal>

          <div className="mt-7 grid gap-5 md:grid-cols-2">
            {CRITERIA_LIST.map((group, idx) => (
              <Reveal key={group.title} delayMs={idx * 60}>
                <div className="h-full rounded-xl border border-slate-200 bg-[#F7F9FC] p-6">
                  <div className="flex items-center gap-2">
                    <Stethoscope className="h-5 w-5 text-[#0041A2]" />
                    <h3 className="text-base font-bold text-slate-900">{group.title}</h3>
                  </div>
                  <ul className="mt-3.5 space-y-2 text-xs leading-relaxed text-slate-700 sm:text-sm">
                    {group.items.map((point) => (
                      <li key={point} className="flex items-start gap-2.5">
                        <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#0041A2]" />
                        <span>{point}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </Reveal>
            ))}
          </div>

          <Reveal className="mt-7">
            <div className="flex items-start gap-3 rounded-xl border border-blue-200 bg-blue-50/70 p-4 text-xs leading-relaxed text-slate-700 sm:text-sm">
              <Info className="mt-0.5 h-5 w-5 shrink-0 text-[#0041A2]" />
              <p>
                <strong>Note:</strong> Health rules can vary slightly by destination country and
                job type. Final fitness decisions are made by our doctor after checking all lab and
                X-ray reports.
              </p>
            </div>
          </Reveal>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-6">
          <div>
            <h3 className="text-base font-extrabold text-[#0B2C5F]">
              Coming for Your Medical Check-Up Soon?
            </h3>
            <p className="mt-1 text-xs text-slate-600 sm:text-sm">
              See what documents to bring and how the check-up works step by step.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              to="/medical-procedure"
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0041A2] px-5 text-xs font-bold text-white hover:bg-[#00317D]"
            >
              <span>Medical Procedure</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
            <Link
              to="/#report-check"
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 text-xs font-bold text-slate-800 hover:bg-slate-50"
            >
              <Search className="h-4 w-4" /> Check Report
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
