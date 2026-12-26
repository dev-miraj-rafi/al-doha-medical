import { useState, type FormEvent } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  FileCheck2,
  Loader2,
  MapPin,
  Phone,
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
      className="relative overflow-hidden border-b border-slate-200 bg-gradient-to-br from-[#F2F6FC] via-white to-[#EEF5F2]"
    >
      {/* Subtle Architectural Top Accent Line */}
      <div className="h-1 w-full bg-gradient-to-r from-[#0B2C5F] via-[#0041A2] to-[#0B6B3A] print:hidden" />

      {/* Split Official Hero + Report Search Panel */}
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8 print:hidden">
        <div className="grid items-center gap-8 lg:grid-cols-12 lg:gap-10">
          {/* Left Column: Official Institutional Identity */}
          <div className="lg:col-span-7">
            {/* Official Bangladesh Government Seal Badge */}
            <div className="inline-flex items-center gap-2.5 rounded-full border border-emerald-200/90 bg-white px-3.5 py-1.5 shadow-2xs">
              <img
                src={CLINIC.bdGovtSealUrl}
                alt="Government of the People's Republic of Bangladesh Seal"
                className="h-7 w-7 shrink-0 object-contain"
              />
              <span className="text-xs font-bold tracking-wide text-slate-800 sm:text-[13px]">
                Government Approved Medical Center
              </span>
            </div>

            {/* Official AL Doha Logo + English & Bangla Title */}
            <div className="mt-5 flex flex-col items-start gap-4 sm:flex-row sm:items-center">
              <img
                src={CLINIC.logoUrl}
                alt="AL Doha Medical Center Official Logo"
                className="h-20 w-20 shrink-0 rounded-full bg-white p-1 shadow-sm ring-1 ring-slate-200 sm:h-24 sm:w-24"
              />
              <div>
                <h1 className="text-3xl font-extrabold tracking-tight text-[#0B2C5F] sm:text-4xl">
                  {CLINIC.name}
                </h1>
                <p className="mt-1 font-['Noto_Sans_Bengali',sans-serif] text-2xl font-bold text-[#0B6B3A] sm:text-[26px]">
                  {CLINIC.banglaName}
                </p>
              </div>
            </div>

            <p className="mt-4 text-base font-medium text-slate-700 sm:text-lg">
              Overseas medical check-up center in Bangladesh.
            </p>

            {/* Clean Quick Facts Strip */}
            <div className="mt-6 grid gap-3 border-t border-slate-200/90 pt-5 sm:grid-cols-3">
              <div className="flex items-start gap-2.5">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#0041A2]" />
                <div className="text-xs">
                  <div className="font-bold text-slate-900">Banani, Dhaka</div>
                  <div className="text-slate-500">House-82, Sainik Club</div>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#0B6B3A]" />
                <div className="text-xs">
                  <div className="font-bold text-slate-900">Sat – Thu</div>
                  <div className="text-slate-500">9:00 AM – 6:00 PM</div>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <Phone className="mt-0.5 h-4 w-4 shrink-0 text-[#0041A2]" />
                <div className="text-xs">
                  <div className="font-bold text-slate-900">Help Desk</div>
                  <a
                    href={`tel:${CLINIC.phoneTel}`}
                    className="font-mono font-semibold text-[#0041A2] hover:underline"
                  >
                    {CLINIC.phoneRaw}
                  </a>
                </div>
              </div>
            </div>
          </div>

          {/* Right Column: Official Online Report Search Card */}
          <div className="lg:col-span-5">
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-lg">
              <div className="border-b border-slate-100 bg-[#0B2C5F] px-6 py-4 text-white">
                <div className="flex items-center gap-2.5">
                  <FileCheck2 className="h-5 w-5 text-emerald-300" />
                  <h2 className="text-base font-extrabold tracking-tight sm:text-lg">
                    Online Medical Report Check
                  </h2>
                </div>
                <p className="mt-1 text-xs text-blue-100">
                  Enter your Passport Number or Medical ID to check your status.
                </p>
              </div>

              <div className="p-6">
                <form onSubmit={handleSubmit} className="space-y-3.5">
                  <div>
                    <label
                      htmlFor="public-report-query"
                      className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-700"
                    >
                      Passport Number or Medical ID
                    </label>
                    <div className="relative">
                      <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        id="public-report-query"
                        type="text"
                        autoComplete="off"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="e.g. A08451218 or EM-26-1230"
                        className="h-12 w-full rounded-lg border border-slate-300 bg-slate-50/50 pl-10 pr-3.5 text-sm font-semibold uppercase tracking-wide text-slate-900 placeholder:font-normal placeholder:normal-case placeholder:tracking-normal placeholder:text-slate-400 focus:border-[#0041A2] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0041A2]/20"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-[#0041A2] px-6 text-sm font-bold text-white shadow-sm transition-colors hover:bg-[#00317D] disabled:opacity-60"
                  >
                    {loading ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Checking Report...</span>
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
                  <div className="mt-3.5 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{errorMsg}</span>
                  </div>
                )}

                {notFound && (
                  <div className="mt-3.5 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-900">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                    <span>
                      No report found for this Passport Number or Medical ID. Please check the
                      number carefully or call {CLINIC.phoneRaw}.
                    </span>
                  </div>
                )}

                <p className="mt-4 border-t border-slate-100 pt-3 text-center text-[11px] text-slate-500">
                  Shows your FIT / UNFIT status and full verified medical report online.
                </p>
              </div>
            </div>
          </div>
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
