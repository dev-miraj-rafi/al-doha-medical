import { Link } from "react-router-dom";
import {
  ArrowRight,
  Award,
  CheckCircle2,
  Eye,
  FlaskConical,
  Microscope,
  Phone,
  ScanLine,
  Stethoscope,
} from "lucide-react";
import { PageBanner } from "../components/PageBanner";
import { Reveal } from "../components/Reveal";
import { SeoHead } from "../components/SeoHead";
import { buildClinicJsonLd, CLINIC } from "../config/clinic";

const SERVICE_LIST = [
  {
    icon: Stethoscope,
    title: "General Physical Check-Up",
    desc: "Basic health check-up by our examining doctor to confirm physical fitness for work abroad.",
    items: [
      "Height, Weight, Blood Pressure, and Pulse",
      "Heart and Lung Check",
      "Ear, Nose, and Throat (ENT) Check",
      "Abdomen, Hernia, and General Body Check",
    ],
  },
  {
    icon: Eye,
    title: "Eye & Vision Test",
    desc: "Distant and near vision checking for both eyes, with or without glasses.",
    items: [
      "Distant Vision Check (Right & Left Eye)",
      "Near Vision Check (Right & Left Eye)",
      "Color Vision Check",
    ],
  },
  {
    icon: ScanLine,
    title: "Digital Chest X-Ray",
    desc: "Digital chest X-ray (P/A view) taken inside our center and reviewed by specialists.",
    items: [
      "Standard P/A Chest X-Ray",
      "Lung and Chest Screening",
      "Digital Copy Included on Report",
    ],
  },
  {
    icon: FlaskConical,
    title: "Blood & Organ Function Lab",
    desc: "Automated blood testing for routine health markers.",
    items: [
      "Haemoglobin (Hb%) and Blood Group",
      "Blood Sugar (RBS / FBS)",
      "Liver Function (S. Bilirubin, SGPT, SGOT)",
      "Kidney Test (Serum Creatinine)",
      "Malaria and Microfilaria Check",
    ],
  },
  {
    icon: Microscope,
    title: "Infectious Disease & Urine Tests",
    desc: "Laboratory screening for common infectious diseases and urine analysis.",
    items: [
      "HIV I & II",
      "Hepatitis B (HBsAg) and Hepatitis C (Anti-HCV)",
      "VDRL and TPHA",
      "Urine Sugar, Albumin, and Pregnancy Test (when required)",
    ],
  },
  {
    icon: Award,
    title: "Overseas & BOESL Jordan Medical",
    desc: "Complete pre-departure medical check-ups for international workers and travelers.",
    items: [
      "BOESL Approved Medical Check-Up for Jordan",
      "Overseas Employment Medicals Worldwide",
      "Digital Photo and Fingerprint Registration",
      "Online Report Verification by Passport or ID",
    ],
  },
];

export function ServicesPage() {
  return (
    <div>
      <SeoHead
        title="Medical Services | AL Doha Medical Center Bangladesh"
        description="Complete overseas medical check-up services at AL Doha Medical Center: physical check-up, eye test, digital chest X-ray, blood tests, urine tests, and BOESL Jordan medicals."
        path="/services"
        keywords="overseas medical checkup services Bangladesh, blood test chest x-ray Banani, BOESL Jordan medical test, foreign job medical tests Dhaka"
        jsonLd={buildClinicJsonLd()}
      />

      <PageBanner
        title="Medical Services"
        subtitle="All physical examinations, blood and urine lab tests, and digital chest X-ray done under one roof."
        breadcrumb="Services"
      />

      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid gap-6 md:grid-cols-2">
          {SERVICE_LIST.map((svc, idx) => {
            const Icon = svc.icon;
            return (
              <Reveal key={svc.title} delayMs={idx * 50}>
                <div className="flex h-full flex-col rounded-xl border border-slate-200 bg-white p-6 shadow-2xs">
                  <div className="flex items-center gap-3">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-[#EAF1FB] text-[#0041A2]">
                      <Icon className="h-5 w-5" />
                    </div>
                    <h2 className="text-lg font-extrabold text-[#0B2C5F]">{svc.title}</h2>
                  </div>
                  <p className="mt-3 text-sm text-slate-600">{svc.desc}</p>
                  <ul className="mt-4 space-y-2 border-t border-slate-100 pt-4 text-xs font-medium text-slate-700 sm:text-sm">
                    {svc.items.map((item) => (
                      <li key={item} className="flex items-start gap-2">
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#0B6B3A]" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </Reveal>
            );
          })}
        </div>

        <Reveal className="mt-10">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-6 shadow-2xs">
            <div>
              <h3 className="text-base font-extrabold text-[#0B2C5F]">
                Questions About Your Medical Tests?
              </h3>
              <p className="mt-1 text-xs text-slate-600 sm:text-sm">
                Call our reception desk or check our step-by-step medical procedure before visiting.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <a
                href={`tel:${CLINIC.phoneTel}`}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0041A2] px-5 text-xs font-bold text-white hover:bg-[#00317D]"
              >
                <Phone className="h-3.5 w-3.5" /> Call {CLINIC.phoneRaw}
              </a>
              <Link
                to="/medical-procedure"
                className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 text-xs font-bold text-slate-800 hover:bg-slate-50"
              >
                <span>Medical Procedure</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </Reveal>
      </section>
    </div>
  );
}
