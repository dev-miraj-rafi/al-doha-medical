import { Link } from "react-router-dom";
import {
  Activity,
  ArrowRight,
  Award,
  CheckCircle2,
  Droplets,
  Eye,
  FlaskConical,
  Globe2,
  HeartPulse,
  Microscope,
  Phone,
  ScanLine,
  Stethoscope,
} from "lucide-react";
import { PageBanner } from "../components/PageBanner";
import { Reveal } from "../components/Reveal";
import { SeoHead } from "../components/SeoHead";
import { buildClinicJsonLd, CLINIC } from "../config/clinic";

const SERVICE_CATEGORIES = [
  {
    icon: Stethoscope,
    badge: "Clinical Evaluation",
    title: "General Physical & Systemic Examination",
    desc: "Thorough clinical assessment conducted by qualified physicians to confirm physical and systemic readiness for overseas work.",
    items: [
      "Height, Weight, Blood Pressure (BP) & Pulse Check",
      "Cardiovascular & Respiratory Auscultation",
      "ENT (Ear, Nose & Throat) Examination",
      "Abdominal, Hernia & Musculoskeletal Screening",
      "General Appearance, Skin & Neurological Assessment",
    ],
  },
  {
    icon: Eye,
    badge: "Ophthalmology",
    title: "Vision & Optical Screening",
    desc: "Standard visual acuity testing for both distant and near vision, with or without corrective lenses.",
    items: [
      "Distant Vision Assessment (Right & Left Eye)",
      "Near Vision Evaluation (Right & Left Eye)",
      "Color Vision Screening",
      "External Ocular Health Inspection",
    ],
  },
  {
    icon: ScanLine,
    badge: "Digital Radiology",
    title: "Digital Chest X-Ray (P/A View)",
    desc: "High-resolution digital thoracic imaging interpreted by qualified medical specialists.",
    items: [
      "Standard Posteroanterior (P/A) Chest Radiograph",
      "Lung Parenchyma & Pleural Screening",
      "Cardiothoracic Silhouette Evaluation",
      "Clear Digital Archiving Attached to Medical Report",
    ],
  },
  {
    icon: FlaskConical,
    badge: "Clinical Pathology",
    title: "Biochemistry & Hematology Laboratory",
    desc: "Automated clinical blood analysis delivering accurate organ-function and metabolic markers.",
    items: [
      "Haemoglobin (Hb%) & Blood Grouping (ABO/Rh)",
      "Random / Fasting Blood Sugar (RBS / FBS)",
      "Liver Function Profile (S. Bilirubin, SGPT, SGOT)",
      "Renal Function Screening (Serum Creatinine)",
      "Malaria & Microfilaria Parasite Screening",
    ],
  },
  {
    icon: Microscope,
    badge: "Serology & Microbiology",
    title: "Infectious Disease Serology & Urine Analysis",
    desc: "Reliable ELISA and rapid serological screening alongside routine urine chemistry.",
    items: [
      "HIV I & HIV II Antibody Screening",
      "Hepatitis B Surface Antigen (HBsAg)",
      "Anti-HCV (Hepatitis C) Screening",
      "VDRL & TPHA Syphilis Serology",
      "Urine Sugar, Albumin & Pregnancy Test (where applicable)",
    ],
  },
  {
    icon: Award,
    badge: "Authorized Programs",
    title: "BOESL (Jordan) & Worldwide Visa Medicals",
    desc: "Specialized pre-departure health evaluations tailored to official international employment and travel standards.",
    items: [
      "BOESL Approved Medical Check-Up for Jordan Applicants",
      "Foreign Employment Fitness Examinations Worldwide",
      "Biometric Photo & Fingerprint Registration",
      "Instant 24/7 Online Report Status & Full Digital Report",
    ],
  },
];

export function ServicesPage() {
  return (
    <div>
      <SeoHead
        title="Medical Check-Up Services | AL Doha Medical Center Dhaka"
        description="Explore complete overseas medical check-up services in Banani, Dhaka: physical exam, vision test, digital chest X-ray, blood biochemistry, infectious serology, BOESL Jordan & worldwide medical screening."
        path="/services"
        keywords="overseas medical checkup services Dhaka, BOESL Jordan medical test Banani, foreign employment blood test Dhaka, digital chest x-ray Banani medical center"
        jsonLd={buildClinicJsonLd()}
      />

      <PageBanner
        badge="Complete Diagnostics Under One Roof"
        title="Our Medical Check-Up Services"
        subtitle="Comprehensive physical, radiological, and laboratory screening designed for overseas employment, BOESL Jordan applicants, and international travelers worldwide."
        breadcrumb="Services"
      />

      {/* Services Grid */}
      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="grid gap-6 md:grid-cols-2">
          {SERVICE_CATEGORIES.map((svc, idx) => {
            const Icon = svc.icon;
            return (
              <Reveal key={svc.title} delayMs={idx * 60}>
                <div className="flex h-full flex-col rounded-2xl border border-slate-200 bg-white p-6 shadow-xs transition-all hover:border-brand-300 hover:shadow-lg">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
                      <Icon className="h-6 w-6" />
                    </div>
                    <span className="rounded-full bg-slate-100 px-3 py-1 text-[11px] font-bold text-slate-600">
                      {svc.badge}
                    </span>
                  </div>
                  <h2 className="mt-4 text-lg font-extrabold text-slate-900">{svc.title}</h2>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-600 sm:text-sm">
                    {svc.desc}
                  </p>
                  <ul className="mt-4 space-y-2 border-t border-slate-100 pt-4 text-xs font-medium text-slate-700">
                    {svc.items.map((item) => (
                      <li key={item} className="flex items-start gap-2">
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </Reveal>
            );
          })}
        </div>
      </section>

      {/* Diagnostic Facilities Highlight */}
      <section className="border-t border-slate-200/80 bg-white py-14">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid gap-6 lg:grid-cols-3">
            <Reveal>
              <div className="flex items-start gap-4 rounded-2xl border border-slate-200 bg-slate-50/70 p-5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-600 text-white">
                  <Droplets className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Hygienic Sample Collection</h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">
                    Single-use sterile vacutainers and barcode-matched labeling eliminate sample
                    mix-ups.
                  </p>
                </div>
              </div>
            </Reveal>

            <Reveal delayMs={70}>
              <div className="flex items-start gap-4 rounded-2xl border border-slate-200 bg-slate-50/70 p-5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-clinical-teal text-white">
                  <Activity className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Quality-Controlled Results</h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">
                    Daily internal calibration on automated analyzers ensures clinically consistent
                    biochemistry and serology values.
                  </p>
                </div>
              </div>
            </Reveal>

            <Reveal delayMs={140}>
              <div className="flex items-start gap-4 rounded-2xl border border-slate-200 bg-slate-50/70 p-5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white">
                  <Globe2 className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Worldwide Verification</h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">
                    Every completed report is accessible online by Passport Number and Medical ID
                    with QR authenticity verification.
                  </p>
                </div>
              </div>
            </Reveal>
          </div>

          <Reveal className="mt-10">
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-brand-200 bg-brand-50/70 p-6">
              <div className="flex items-start gap-3">
                <HeartPulse className="mt-0.5 h-6 w-6 shrink-0 text-brand-600" />
                <div>
                  <h3 className="text-base font-extrabold text-slate-900">
                    Need Information About Required Tests for Your Destination?
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-600 sm:text-sm">
                    Call our Banani reception desk or review our step-by-step medical procedure.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-3">
                <a
                  href={`tel:${CLINIC.phoneTel}`}
                  className="inline-flex h-10 items-center gap-2 rounded-xl bg-brand-600 px-5 text-xs font-bold text-white hover:bg-brand-700"
                >
                  <Phone className="h-3.5 w-3.5" /> Call {CLINIC.phoneRaw}
                </a>
                <Link
                  to="/medical-procedure"
                  className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 text-xs font-bold text-slate-800 hover:bg-slate-50"
                >
                  <span>Medical Procedure</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          </Reveal>
        </div>
      </section>
    </div>
  );
}
