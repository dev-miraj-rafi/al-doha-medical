import { useState, type FormEvent } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileSearch,
  Printer,
  RotateCcw,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { CLINIC } from "../config/clinic";
import { PublicOnlineReport, type PublicReportCheckResponse } from "./PublicOnlineReport";

function statusBannerStyle(medicalStatus: string | undefined) {
  const s = (medicalStatus ?? "").toUpperCase();
  if (s === "FIT") {
    return {
      wrap: "border-emerald-300 bg-emerald-50 text-emerald-950",
      pill: "bg-emerald-600 text-white",
      icon: CheckCircle2,
      iconColor: "text-emerald-600",
      label: "FIT",
    };
  }
  if (s === "UNFIT") {
    return {
      wrap: "border-rose-300 bg-rose-50 text-rose-950",
      pill: "bg-rose-600 text-white",
      icon: XCircle,
      iconColor: "text-rose-600",
      label: "UNFIT",
    };
  }
  if (s.includes("HELD")) {
    return {
      wrap: "border-amber-300 bg-amber-50 text-amber-950",
      pill: "bg-amber-600 text-white",
      icon: AlertTriangle,
      iconColor: "text-amber-600",
      label: "HELD UP",
    };
  }
  return {
    wrap: "border-blue-200 bg-blue-50 text-slate-900",
    pill: "bg-brand-600 text-white",
    icon: Clock,
    iconColor: "text-brand-600",
    label: s || "PENDING",
  };
}

export function VerifiedReportResultView({
  result,
  onReset,
}: {
  result: PublicReportCheckResponse;
  onReset?: () => void;
}) {
  if (!result.found || result.status === "NOT_FOUND") {
    return (
      <div className="mt-6 rounded-2xl border border-rose-200 bg-rose-50/90 p-5 text-center shadow-sm">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-rose-100 text-rose-600">
          <XCircle className="h-6 w-6" />
        </div>
        <h3 className="mt-3 text-base font-bold text-rose-950">Medical Report Not Found</h3>
        <p className="mx-auto mt-1 max-w-lg text-sm text-rose-800">
          No active medical report matched that Passport Number and Medical ID. Please check both
          entries carefully or call{" "}
          <a href={`tel:${CLINIC.phoneTel}`} className="font-bold underline">
            {CLINIC.phoneRaw}
          </a>
          .
        </p>
      </div>
    );
  }

  if (result.status === "REVOKED") {
    return (
      <div className="mt-6 rounded-2xl border border-rose-300 bg-rose-50 p-5 text-center shadow-sm">
        <h3 className="text-base font-bold text-rose-900">Report Revoked</h3>
        <p className="mt-1 text-sm text-rose-800">
          Report <span className="font-mono font-bold">{result.reg_no}</span> has been revoked by{" "}
          {result.center_name ?? CLINIC.name}.
        </p>
      </div>
    );
  }

  const banner = statusBannerStyle(result.medical_status);
  const StatusIcon = banner.icon;
  const withSign = result.reportFormat === "ONLINE_SIGN";

  return (
    <div className="mt-7 space-y-5">
      {/* 1-Line Instant Status Banner */}
      <div
        className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-5 py-4 shadow-sm print:hidden ${banner.wrap}`}
      >
        <div className="flex flex-wrap items-center gap-3">
          <StatusIcon className={`h-6 w-6 shrink-0 ${banner.iconColor}`} />
          <span
            className={`inline-flex items-center rounded-full px-3.5 py-1 text-xs font-extrabold tracking-wider ${banner.pill}`}
          >
            {banner.label}
          </span>
          <div className="text-sm font-semibold">
            <span>{result.patient_name}</span>
            <span className="mx-2 opacity-40">&middot;</span>
            <span className="font-mono text-xs">{result.reg_no}</span>
            <span className="mx-2 opacity-40">&middot;</span>
            <span className="font-mono text-xs">Passport: {result.passport_no}</span>
            {result.destination_country && (
              <>
                <span className="mx-2 opacity-40">&middot;</span>
                <span>{result.destination_country}</span>
              </>
            )}
          </div>
          {result.status === "EXPIRED" && (
            <span className="rounded-full bg-slate-800 px-2.5 py-0.5 text-[11px] font-bold text-white">
              EXPIRED ({result.expiry_date})
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 text-xs font-bold text-white shadow-sm transition-colors hover:bg-slate-800"
          >
            <Printer className="h-3.5 w-3.5" /> Print Report
          </button>
          {onReset && (
            <button
              type="button"
              onClick={onReset}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <RotateCcw className="h-3.5 w-3.5" /> New Search
            </button>
          )}
        </div>
      </div>

      {/* Full Official HTML Medical Report (Exact Internal A4 Format) */}
      {result.report && result.media && (
        <PublicOnlineReport report={result.report} media={result.media} withSign={withSign} />
      )}
    </div>
  );
}

export function ReportCheckSection() {
  const [passportNo, setPassportNo] = useState("");
  const [regNo, setRegNo] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<PublicReportCheckResponse | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    const p = passportNo.trim();
    const r = regNo.trim();
    if (!p || !r) {
      setErrorMsg("Please enter both your Passport Number and Medical ID.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/public/report-check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ passportNo: p, regNo: r }),
      });
      const body = (await res.json()) as PublicReportCheckResponse;
      if (!res.ok) {
        setErrorMsg(body.error ?? "Unable to check report right now. Please try again.");
        setResult(null);
        return;
      }
      setResult(body);
    } catch {
      setErrorMsg("Network error while checking report. Please try again.");
      setResult(null);
    } finally {
      setLoading(false);
    }
  }

  return (
    <section
      id="report-check"
      className="relative overflow-hidden border-b border-slate-200/80 bg-gradient-to-b from-[#071a3c] via-[#0a2a66] to-[#0d3b8c] pb-14 pt-12 text-white sm:pb-16 sm:pt-14"
    >
      {/* Subtle architectural background glow */}
      <div
        className="pointer-events-none absolute inset-0 opacity-20"
        style={{
          backgroundImage:
            "radial-gradient(circle at 20% 20%, rgba(56, 189, 248, 0.35), transparent 45%), radial-gradient(circle at 80% 15%, rgba(16, 185, 129, 0.3), transparent 40%)",
        }}
      />

      <div className="relative mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-3xl text-center">
          <div className="inline-flex flex-wrap items-center justify-center gap-2 rounded-full border border-white/15 bg-white/10 px-4 py-1.5 text-xs font-semibold text-blue-100 backdrop-blur">
            <ShieldCheck className="h-4 w-4 text-emerald-300" />
            <span>Government Approved &middot; BOESL Approved (Jordan) &middot; Worldwide Medicals</span>
          </div>

          <h1 className="mt-5 text-3xl font-extrabold tracking-tight text-white sm:text-4xl lg:text-[42px] lg:leading-[1.15]">
            AL Doha Medical Center
            <span className="mt-1 block text-lg font-semibold text-blue-200 sm:text-xl">
              Overseas &amp; Foreign Employment Health Check-Up Center — Banani, Dhaka
            </span>
          </h1>

          <p className="mx-auto mt-3 max-w-2xl text-sm leading-relaxed text-blue-100/90 sm:text-[15px]">
            Verify your official medical fitness status and view your complete digital medical
            report instantly using your Passport Number and Medical ID.
          </p>
        </div>

        {/* Report Check Search Card */}
        <div className="mx-auto mt-8 max-w-3xl rounded-2xl border border-white/15 bg-white p-5 text-slate-900 shadow-2xl sm:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
                <FileSearch className="h-4 w-4" />
              </span>
              <div>
                <h2 className="text-base font-extrabold text-slate-900">
                  Online Medical Report Check
                </h2>
                <p className="text-xs text-slate-500">
                  Enter both Passport Number and Medical ID to verify your report
                </p>
              </div>
            </div>
            <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700 ring-1 ring-emerald-200">
              24/7 Instant Verification
            </span>
          </div>

          <form onSubmit={(e) => void handleSubmit(e)} className="grid gap-3 sm:grid-cols-12">
            <div className="sm:col-span-5">
              <label
                htmlFor="rc-passport"
                className="mb-1 block text-xs font-bold uppercase tracking-wide text-slate-600"
              >
                Passport Number *
              </label>
              <input
                id="rc-passport"
                type="text"
                value={passportNo}
                onChange={(e) => setPassportNo(e.target.value)}
                autoComplete="off"
                required
                className="h-11 w-full rounded-xl border border-slate-300 bg-slate-50/70 px-3.5 font-mono text-sm font-semibold uppercase text-slate-900 outline-none transition-all focus:border-brand-600 focus:bg-white focus:ring-2 focus:ring-brand-600/20"
              />
            </div>

            <div className="sm:col-span-4">
              <label
                htmlFor="rc-regno"
                className="mb-1 block text-xs font-bold uppercase tracking-wide text-slate-600"
              >
                Medical ID *
              </label>
              <input
                id="rc-regno"
                type="text"
                value={regNo}
                onChange={(e) => setRegNo(e.target.value)}
                autoComplete="off"
                required
                className="h-11 w-full rounded-xl border border-slate-300 bg-slate-50/70 px-3.5 font-mono text-sm font-semibold uppercase text-slate-900 outline-none transition-all focus:border-brand-600 focus:bg-white focus:ring-2 focus:ring-brand-600/20"
              />
            </div>

            <div className="flex items-end sm:col-span-3">
              <button
                type="submit"
                disabled={loading}
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 text-sm font-bold text-white shadow-md transition-all hover:bg-brand-700 active:scale-[0.98] disabled:opacity-60"
              >
                <FileSearch className="h-4 w-4" />
                <span>{loading ? "Checking..." : "Check Report"}</span>
              </button>
            </div>
          </form>

          {errorMsg && (
            <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800">
              {errorMsg}
            </div>
          )}
        </div>

        {/* Full Verified Report Output Container */}
        {result && (
          <div className="mx-auto mt-6 max-w-5xl rounded-2xl bg-white/95 p-4 text-slate-900 shadow-2xl sm:p-6">
            <VerifiedReportResultView
              result={result}
              onReset={() => {
                setResult(null);
                setPassportNo("");
                setRegNo("");
              }}
            />
          </div>
        )}
      </div>
    </section>
  );
}
