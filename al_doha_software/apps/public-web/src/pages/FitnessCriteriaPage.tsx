import { Link } from "react-router-dom";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  FileSearch,
  Info,
  ShieldAlert,
  Stethoscope,
  XCircle,
} from "lucide-react";
import { PageBanner } from "../components/PageBanner";
import { Reveal } from "../components/Reveal";
import { SeoHead } from "../components/SeoHead";
import { buildClinicJsonLd } from "../config/clinic";

const STATUS_EXPLANATIONS = [
  {
    status: "FIT",
    icon: CheckCircle2,
    classes: "border-emerald-200 bg-emerald-50/70 text-emerald-900",
    badge: "bg-emerald-600 text-white",
    desc: "All required physical, radiological, and laboratory examinations meet the destination health requirements. The applicant is medically cleared.",
  },
  {
    status: "HELD UP",
    icon: AlertTriangle,
    classes: "border-amber-200 bg-amber-50/70 text-amber-900",
    badge: "bg-amber-600 text-white",
    desc: "A temporary or borderline finding (such as elevated blood pressure, mild blood sugar variation, or repeat chest view) requires follow-up or re-evaluation before a final decision.",
  },
  {
    status: "UNFIT",
    icon: XCircle,
    classes: "border-red-200 bg-red-50/70 text-red-900",
    badge: "bg-red-600 text-white",
    desc: "A disqualifying infectious, radiological, or systemic medical condition was detected according to the receiving country's health criteria.",
  },
  {
    status: "PENDING",
    icon: Clock,
    classes: "border-blue-200 bg-blue-50/70 text-blue-900",
    badge: "bg-brand-600 text-white",
    desc: "Laboratory or radiological analysis is currently underway and awaiting final physician review and publication.",
  },
];

const CRITERIA_GROUPS = [
  {
    title: "Infectious Disease Screening",
    items: [
      "HIV I & II reactive / positive serology",
      "Hepatitis B (HBsAg) or Hepatitis C (Anti-HCV) positive status",
      "Active or untreated Pulmonary Tuberculosis (TB) on digital chest X-ray",
      "Positive VDRL / TPHA (untreated syphilis) or active malaria/microfilaria",
    ],
  },
  {
    title: "Cardiopulmonary & Radiological Criteria",
    items: [
      "Significant pulmonary fibrosis, pleural effusion, or active lung lesions",
      "Uncontrolled hypertension or severe symptomatic cardiac disease",
      "Severe chronic respiratory impairment limiting occupational fitness",
    ],
  },
  {
    title: "Metabolic, Renal & Hepatic Parameters",
    items: [
      "Severely elevated or uncontrolled Blood Sugar (Diabetes Mellitus)",
      "Significantly abnormal Liver Function (S. Bilirubin, SGPT, SGOT)",
      "Impaired Kidney Function (elevated Serum Creatinine)",
    ],
  },
  {
    title: "Physical, Sensory & Systemic Fitness",
    items: [
      "Severe uncorrectable visual impairment or major hearing disability",
      "Major physical disability preventing safe performance of intended job duties",
      "Severe psychiatric or neurological disorders affecting workplace safety",
    ],
  },
];

export function FitnessCriteriaPage() {
  return (
    <div>
      <SeoHead
        title="Medical Fitness Criteria | AL Doha Medical Center Bangladesh"
        description="Understand official overseas medical fitness criteria in Bangladesh: infectious disease screening, chest X-ray, organ function standards, and Fit, Held Up, or Unfit statuses."
        path="/fitness-criteria"
        keywords="overseas medical fitness criteria Bangladesh, medical unfit reasons foreign job, held up medical report Bangladesh, BOESL Jordan fitness criteria"
        jsonLd={buildClinicJsonLd()}
      />

      <PageBanner
        badge="Clinical Evaluation Standards"
        title="Medical Fitness Criteria"
        subtitle="Clear overview of how overseas medical fitness results (FIT, HELD UP, UNFIT) are determined during foreign employment and travel examinations."
        breadcrumb="Fitness Criteria"
      />

      {/* Result Status Definitions */}
      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <Reveal>
          <span className="text-xs font-bold uppercase tracking-wider text-brand-600">
            Understanding Your Result
          </span>
          <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            Medical Report Fitness Statuses Explained
          </h2>
        </Reveal>

        <div className="mt-7 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {STATUS_EXPLANATIONS.map((item, idx) => {
            const Icon = item.icon;
            return (
              <Reveal key={item.status} delayMs={idx * 60}>
                <div className={`h-full rounded-2xl border p-5 ${item.classes}`}>
                  <div className="flex items-center justify-between">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-extrabold tracking-wide ${item.badge}`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {item.status}
                    </span>
                  </div>
                  <p className="mt-3 text-xs leading-relaxed opacity-90">{item.desc}</p>
                </div>
              </Reveal>
            );
          })}
        </div>
      </section>

      {/* Clinical Screening Parameters */}
      <section className="border-y border-slate-200/80 bg-white py-14">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <Reveal>
            <div className="max-w-3xl">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-brand-600">
                <ShieldAlert className="h-3.5 w-3.5" /> Key Clinical Factors
              </span>
              <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
                Common Conditions Evaluated for Overseas Fitness
              </h2>
              <p className="mt-2 text-sm text-slate-600">
                Destination countries and employers establish specific health standards to protect
                worker safety and public health. Below are the primary categories assessed during
                examination.
              </p>
            </div>
          </Reveal>

          <div className="mt-8 grid gap-6 md:grid-cols-2">
            {CRITERIA_GROUPS.map((group, idx) => (
              <Reveal key={group.title} delayMs={idx * 70}>
                <div className="h-full rounded-2xl border border-slate-200 bg-slate-50/70 p-6">
                  <div className="flex items-center gap-2.5">
                    <Stethoscope className="h-5 w-5 text-brand-600" />
                    <h3 className="text-base font-bold text-slate-900">{group.title}</h3>
                  </div>
                  <ul className="mt-4 space-y-2.5 text-xs leading-relaxed text-slate-700 sm:text-sm">
                    {group.items.map((point) => (
                      <li key={point} className="flex items-start gap-2.5">
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-600" />
                        <span>{point}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </Reveal>
            ))}
          </div>

          <Reveal className="mt-8">
            <div className="flex items-start gap-3 rounded-2xl border border-blue-200 bg-blue-50/70 p-5 text-xs leading-relaxed text-slate-700 sm:text-sm">
              <Info className="mt-0.5 h-5 w-5 shrink-0 text-brand-600" />
              <p>
                <strong>Medical Advisory:</strong> Exact fitness thresholds may vary depending on
                the destination country, visa category (such as BOESL Jordan vs. other worldwide
                employment destinations), and job role. Final clinical judgment is issued solely by
                our authorized examining physician after reviewing all laboratory and radiological
                findings.
              </p>
            </div>
          </Reveal>
        </div>
      </section>

      {/* Bottom Action */}
      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <div>
            <h3 className="text-base font-extrabold text-slate-900">
              Preparing for Your Upcoming Examination?
            </h3>
            <p className="mt-1 text-xs text-slate-600 sm:text-sm">
              Review our step-by-step medical procedure and checklist before coming to Banani.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              to="/medical-procedure"
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-brand-600 px-5 text-xs font-bold text-white hover:bg-brand-700"
            >
              <span>See Medical Procedure</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
            <Link
              to="/#report-check"
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 text-xs font-bold text-slate-800 hover:bg-slate-50"
            >
              <FileSearch className="h-4 w-4" /> Check Existing Report
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
