import { Link } from "react-router-dom";
import {
  ArrowRight,
  Award,
  CheckCircle2,
  Clock,
  Globe2,
  MapPin,
  Microscope,
  Search,
  ShieldCheck,
  Users,
} from "lucide-react";
import { PageBanner } from "../components/PageBanner";
import { Reveal } from "../components/Reveal";
import { SeoHead } from "../components/SeoHead";
import { buildClinicJsonLd, CLINIC } from "../config/clinic";

const WHY_US = [
  {
    icon: ShieldCheck,
    title: "Government Approved",
    desc: "We follow Bangladesh health standards and give honest, clear medical reports.",
  },
  {
    icon: Award,
    title: "BOESL Approved for Jordan",
    desc: "Officially approved by BOESL for Jordan overseas employment medical check-ups.",
  },
  {
    icon: Globe2,
    title: "All Over Bangladesh & Worldwide",
    desc: "We welcome people from every district of Bangladesh going abroad for work or travel.",
  },
  {
    icon: Microscope,
    title: "In-House Lab & Digital X-Ray",
    desc: "Blood tests, urine tests, and digital chest X-ray are all completed inside our center.",
  },
  {
    icon: Clock,
    title: "Same-Day Check-Up",
    desc: "Simple counter registration and quick testing so visitors do not waste their day waiting.",
  },
  {
    icon: Search,
    title: "Easy Online Report Check",
    desc: "Check your report online anytime using your Passport Number or Medical ID.",
  },
];

export function AboutPage() {
  return (
    <div>
      <SeoHead
        title="About Us | AL Doha Medical Center Bangladesh"
        description="Learn about AL Doha Medical Center, a Government-approved and BOESL (Jordan) approved overseas medical check-up center in Banani, Dhaka serving applicants from all over Bangladesh."
        path="/about"
        keywords="about AL Doha Medical Center, overseas medical center Bangladesh, BOESL Jordan medical center, Banani medical center Dhaka"
        jsonLd={buildClinicJsonLd()}
      />

      <PageBanner
        title="About AL Doha Medical Center"
        subtitle="Overseas medical check-up and diagnostic center serving applicants from all over Bangladesh."
        breadcrumb="About Us"
      />

      {/* Who We Are */}
      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid gap-8 lg:grid-cols-12 lg:items-center">
          <Reveal className="lg:col-span-7">
            <h2 className="text-2xl font-extrabold text-[#0B2C5F] sm:text-3xl">
              Who We Are
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-slate-700 sm:text-[15px]">
              <strong>AL Doha Medical Center</strong> is a Government-approved medical check-up
              center located at Sainik Club, Banani, Dhaka. Every day, we serve workers,
              professionals, and travelers coming from all 64 districts of Bangladesh for their
              overseas medical examinations.
            </p>
            <p className="mt-3 text-sm leading-relaxed text-slate-700 sm:text-[15px]">
              We are officially <strong>BOESL approved for Jordan</strong> employment medicals and
              also conduct overseas health check-ups for people traveling to countries worldwide.
              Our doctors, radiographers, and lab technicians handle every test carefully inside
              one clean facility.
            </p>

            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              {[
                "Experienced MBBS Doctors & Lab Staff",
                "Automated Blood & Urine Laboratory",
                "Digital Chest X-Ray Unit",
                "Online Report Check by Passport or ID",
              ].map((point) => (
                <div
                  key={point}
                  className="flex items-center gap-2.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-800"
                >
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#0B6B3A]" />
                  <span>{point}</span>
                </div>
              ))}
            </div>
          </Reveal>

          <Reveal delayMs={80} className="lg:col-span-5">
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
              <img
                src="/gallery/reception.jpg"
                alt="AL Doha Medical Center Reception"
                className="aspect-[4/3] w-full object-cover"
              />
              <div className="space-y-3 p-5">
                <div className="flex items-center gap-2 text-xs font-bold text-[#0B2C5F]">
                  <Users className="h-4 w-4 text-[#0041A2]" />
                  <span>Serving All Over Bangladesh</span>
                </div>
                <p className="text-xs leading-relaxed text-slate-600 sm:text-sm">
                  Our Banani location near Sainik Club and Kakoli is easy to reach from Airport
                  Road, Mohakhali, and inter-district bus counters across Dhaka.
                </p>
                <div className="flex items-start gap-2 rounded-lg bg-slate-50 p-3 text-xs text-slate-700">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#0041A2]" />
                  <span>{CLINIC.address}</span>
                </div>
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* Why Choose Us */}
      <section className="border-y border-slate-200 bg-white py-12">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <Reveal>
            <h2 className="text-2xl font-extrabold text-[#0B2C5F] sm:text-3xl">
              Why People Choose Us
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Clear testing, honest reports, and polite service from arrival to report delivery.
            </p>
          </Reveal>

          <div className="mt-7 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {WHY_US.map((item, idx) => {
              const Icon = item.icon;
              return (
                <Reveal key={item.title} delayMs={idx * 50}>
                  <div className="h-full rounded-xl border border-slate-200 bg-[#F7F9FC] p-5">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#0041A2] text-white">
                      <Icon className="h-5 w-5" />
                    </div>
                    <h3 className="mt-3.5 text-base font-bold text-slate-900">{item.title}</h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{item.desc}</p>
                  </div>
                </Reveal>
              );
            })}
          </div>
        </div>
      </section>

      {/* Simple Bottom Bar */}
      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-[#0B2C5F] px-6 py-6 text-white sm:px-8">
          <div>
            <h3 className="text-lg font-extrabold">Need to Check Your Medical Report?</h3>
            <p className="mt-1 text-xs text-blue-100 sm:text-sm">
              Enter your Passport Number or Medical ID online, or visit us Sat–Thu (9:00 AM – 6:00
              PM).
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              to="/#report-check"
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-white px-5 text-xs font-bold text-[#0B2C5F] hover:bg-blue-50"
            >
              <Search className="h-4 w-4" /> Check Report
            </Link>
            <Link
              to="/contact"
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-white/30 px-5 text-xs font-bold text-white hover:bg-white/10"
            >
              <span>Contact Us</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
