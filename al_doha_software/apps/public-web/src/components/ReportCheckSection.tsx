import { useState, type FormEvent } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Loader2,
  Printer,
  RotateCcw,
  Search,
  XCircle,
} from "lucide-react";
import { CLINIC } from "../config/clinic";
import {
  PublicOnlineReport,
  type PublicReportCheckResponse,
} from "./PublicOnlineReport";

function getStatusBannerStyle(medicalStatus?: string) {
  const s = (medicalStatus ?? "").toUpperCase();
  if (s === "FIT") {
    return {
      bg: "bg-emerald-50 border-emerald-300 text-emerald-950",
      pill: "bg-emerald-600 text-white",
      icon: CheckCircle2,
      label: "FIT",
    };
  }
  if (s === "UNFIT") {
    return {
      bg: "bg-red-50 border-red-300 text-red-950",
      pill: "bg-red-600 text-white",
      icon: XCircle,
      label: "UNFIT",
    };
  }
  if (s.includes("HELD")) {
    return {
      bg: "bg-amber-50 border-amber-300 text-amber-950",
      pill: "bg-amber-600 text-white",
      icon: AlertCircle,
      label: "HELD UP",
    };
  }
  return {
    bg: "bg-blue-50 border-blue-300 text-blue-950",
    pill: "bg-[#0041A2] text-white",
    icon: Clock,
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
  if (!result.found) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-center text-sm font-semibold text-amber-900">
        No medical report found. Please check your Passport Number or Medical ID, or call{" "}
        {CLINIC.phoneRaw}.
      </div>
    );
  }

  if (result.status === "REVOKED") {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-5 text-center text-sm font-semibold text-red-800">
        This report ({result.reg_no}) has been revoked. Please contact {CLINIC.name} at{" "}
        {CLINIC.phoneRaw}.
      </div>
    );
  }

  const statusMeta = getStatusBannerStyle(result.medical_status);

  return (
    <div>
      {/* 1-Line Fitness Status Banner */}
      <div
        className={`mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border px-5 py-4 shadow-sm print:hidden ${statusMeta.bg}`}
      >
        <div className="flex flex-wrap items-center gap-3">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-sm font-extrabold tracking-wide ${statusMeta.pill}`}
          >
            <statusMeta.icon className="h-4 w-4" />
            <span>{statusMeta.label}</span>
          </span>
          <div className="text-sm font-bold">
            <span>{result.patient_name}</span>
            {result.reg_no && (
              <>
                <span className="mx-2 opacity-40">&middot;</span>
                <span className="font-mono">{result.reg_no}</span>
              </>
            )}
            {result.passport_no && (
              <>
                <span className="mx-2 opacity-40">&middot;</span>
                <span className="font-mono">Passport: {result.passport_no}</span>
              </>
            )}
            {result.destination_country && (
              <>
                <span className="mx-2 opacity-40">&middot;</span>
                <span>{result.destination_country}</span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 text-xs font-bold text-white hover:bg-slate-800"
          >
            <Printer className="h-3.5 w-3.5" /> Print Report
          </button>
          {onReset && (
            <button
              type="button"
              onClick={onReset}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              <RotateCcw className="h-3.5 w-3.5" /> New Search
            </button>
          )}
        </div>
      </div>

      {/* Full Blank-A4 Online HTML Report */}
      {result.report && result.media && (
        <PublicOnlineReport
          report={result.report}
          media={result.media}
          withSign={result.reportFormat === "ONLINE_SIGN"}
        />
      )}
    </div>
  );
}

export function ReportCheckSection() {
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [result, setResult] = useState<PublicReportCheckResponse | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const cleaned = query.trim();
    if (!cleaned) {
      setErrorMsg("Please enter your Passport Number or Medical ID.");
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    setNotFound(false);
    setResult(null);

    try {
      const res = await fetch("/api/public/report-check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: cleaned }),
      });
      const data = (await res.json()) as PublicReportCheckResponse & { error?: string };
      if (!res.ok) {
        setErrorMsg(data?.error || "Could not check the report right now. Please try again.");
        return;
      }
      if (!data.found) {
        setNotFound(true);
        return;
      }
      setResult(data);
    } catch {
      setErrorMsg("Network error. Please check your internet connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  function handleReset() {
    setQuery("");
    setResult(null);
    setNotFound(false);
    setErrorMsg(null);
  }

  return (
    <section
      id="report-check"
      className="border-b border-slate-200 bg-gradient-to-b from-[#EDF3FA] via-[#F7FAFE] to-white"
    >
      {/* Official Institutional Header + Single-Box Report Search */}
      <div className="mx-auto max-w-5xl px-4 pb-12 pt-8 sm:px-6 sm:pb-14 sm:pt-10 lg:px-8 print:hidden">
        {/* Official Clinic Masthead */}
        <div className="flex flex-col items-center text-center">
          <div className="flex flex-col items-center gap-3 sm:flex-row sm:gap-4">
            <img
              src={CLINIC.logoUrl}
              alt="AL Doha Medical Center Official Logo"
              className="h-20 w-20 rounded-full bg-white p-1 shadow-sm ring-1 ring-slate-200 sm:h-[84px] sm:w-[84px]"
            />
            <div className="text-center sm:text-left">
              <h1 className="text-2xl font-extrabold tracking-tight text-[#0B2C5F] sm:text-3xl lg:text-4xl">
                {CLINIC.name}
              </h1>
              <p className="mt-1 font-['Noto_Sans_Bengali',sans-serif] text-xl font-bold text-[#0B6B3A] sm:text-2xl">
                {CLINIC.banglaName}
              </p>
            </div>
          </div>

          {/* Official Government Approved Seal */}
          <div className="mt-4 inline-flex items-center gap-2.5 rounded-full border border-emerald-200 bg-white px-4 py-1.5 shadow-2xs">
            <img
              src={CLINIC.bdGovtSealUrl}
              alt="Government of the People's Republic of Bangladesh Seal"
              className="h-7 w-7 shrink-0 object-contain"
            />
            <span className="text-xs font-bold text-slate-800 sm:text-sm">
              Government Approved Medical Center
            </span>
          </div>

          <p className="mt-3 max-w-xl text-sm text-slate-600">
            Overseas medical check-up center in Banani, Dhaka serving applicants from all over
            Bangladesh.
          </p>
        </div>

        {/* Single-Box Online Medical Report Search */}
        <div className="mx-auto mt-7 max-w-2xl rounded-xl border border-slate-200 bg-white p-5 shadow-md sm:p-6">
          <div className="text-center sm:text-left">
            <h2 className="text-base font-bold text-slate-900 sm:text-lg">
              Online Medical Report Check
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 sm:text-sm">
              Enter your Passport Number or Medical ID to view your medical status and report.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="public-report-query"
                type="text"
                autoComplete="off"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Enter Passport Number or Medical ID"
                aria-label="Passport Number or Medical ID"
                className="h-12 w-full rounded-lg border border-slate-300 bg-white pl-10 pr-3.5 text-sm font-semibold uppercase tracking-wide text-slate-900 placeholder:font-normal placeholder:normal-case placeholder:tracking-normal placeholder:text-slate-400 focus:border-[#0041A2] focus:outline-none focus:ring-2 focus:ring-[#0041A2]/20"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-lg bg-[#0041A2] px-6 text-sm font-bold text-white transition-colors hover:bg-[#00317D] disabled:opacity-60"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Checking...</span>
                </>
              ) : (
                <>
                  <Search className="h-4 w-4" />
                  <span>Check Report</span>
                </>
              )}
            </button>
          </form>

          {errorMsg && (
            <div className="mt-3 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {notFound && (
            <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-900">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <span>
                No report found for this Passport Number or Medical ID. Please check the number
                carefully or call {CLINIC.phoneRaw}.
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Live Result Area: 1-Line Status Banner + Full Blank-A4 HTML Report Below */}
      {result && (
        <div className="border-t border-slate-200 bg-slate-100 py-8 print:border-0 print:bg-white print:py-0">
          <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 print:max-w-none print:px-0">
            <VerifiedReportResultView result={result} onReset={handleReset} />
          </div>
        </div>
      )}
    </section>
  );
}
