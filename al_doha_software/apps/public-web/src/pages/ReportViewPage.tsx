import { useEffect, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { AlertCircle, ArrowLeft, Loader2 } from "lucide-react";
import {
  PublicOnlineReport,
  type PublicReportCheckResponse,
} from "../components/PublicOnlineReport";
import { SeoHead } from "../components/SeoHead";
import { CLINIC } from "../config/clinic";

interface ReportViewLocationState {
  prefetchedResult?: PublicReportCheckResponse;
}

export function ReportViewPage({ mode }: { mode: "search" | "verify" }) {
  const { query, token } = useParams<{ query?: string; token?: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const prefetched = (location.state as ReportViewLocationState | null)?.prefetchedResult ?? null;

  const [loading, setLoading] = useState(!prefetched);
  const [result, setResult] = useState<PublicReportCheckResponse | null>(prefetched);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (prefetched) {
      setResult(prefetched);
      setLoading(false);
      return;
    }

    let active = true;

    async function load() {
      setLoading(true);
      setErrorMsg(null);
      try {
        let res: Response;
        if (mode === "verify") {
          const cleanToken = (token ?? "").trim();
          if (!cleanToken) {
            if (active) setResult({ found: false, status: "NOT_FOUND" });
            return;
          }
          res = await fetch(`/api/public/verify/${encodeURIComponent(cleanToken)}`);
        } else {
          const cleanQuery = (query ?? "").trim();
          if (!cleanQuery) {
            if (active) setResult({ found: false, status: "NOT_FOUND" });
            return;
          }
          res = await fetch("/api/public/report-check", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ query: cleanQuery }),
          });
        }

        const data = (await res.json()) as PublicReportCheckResponse & { error?: string };
        if (!res.ok) {
          if (active) setErrorMsg(data?.error || "Unable to load report. Please try again.");
          return;
        }
        if (active) setResult(data);
      } catch {
        if (active) setErrorMsg("Unable to load report right now. Please try again.");
      } finally {
        if (active) setLoading(false);
      }
    }

    void load();
    return () => {
      active = false;
    };
  }, [mode, query, token, prefetched]);

  function handleBack() {
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate("/");
    }
  }

  return (
    <div className="min-h-screen bg-slate-100 print:bg-white">
      <SeoHead
        title="Medical Report | AL Doha Medical Center"
        description={`Online medical report view — ${CLINIC.name}`}
        path={mode === "verify" ? `/verify/${token ?? ""}` : `/report/${query ?? ""}`}
      />

      {/* Clean Minimal Top Bar: ONLY Back Button (No Print Option, No Extra Text) */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white print:hidden">
        <div className="mx-auto flex h-14 max-w-5xl items-center px-4 sm:px-6">
          <button
            type="button"
            onClick={handleBack}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-bold text-slate-800 transition-colors hover:bg-slate-50"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back</span>
          </button>
        </div>
      </header>

      {/* Report Body Only */}
      <main className="mx-auto max-w-5xl px-3 py-6 sm:px-6 print:max-w-none print:p-0">
        {loading && (
          <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-white py-20 text-slate-500">
            <Loader2 className="h-7 w-7 animate-spin text-[#0041A2]" />
            <p className="mt-3 text-sm font-semibold">Loading medical report...</p>
          </div>
        )}

        {!loading && errorMsg && (
          <div className="mx-auto max-w-lg rounded-xl border border-red-200 bg-red-50 p-6 text-center text-sm font-semibold text-red-800">
            <AlertCircle className="mx-auto mb-2 h-6 w-6 text-red-600" />
            {errorMsg}
          </div>
        )}

        {!loading && !errorMsg && result && !result.found && (
          <div className="mx-auto max-w-lg rounded-xl border border-amber-200 bg-amber-50 p-6 text-center text-sm font-semibold text-amber-900">
            <AlertCircle className="mx-auto mb-2 h-6 w-6 text-amber-600" />
            No medical report found. Please check your Passport Number or Medical ID.
          </div>
        )}

        {!loading && !errorMsg && result?.found && result.status === "REVOKED" && (
          <div className="mx-auto max-w-lg rounded-xl border border-red-200 bg-red-50 p-6 text-center text-sm font-semibold text-red-800">
            <AlertCircle className="mx-auto mb-2 h-6 w-6 text-red-600" />
            This report ({result.reg_no}) is no longer valid.
          </div>
        )}

        {!loading && !errorMsg && result?.found && result.status !== "REVOKED" && result.report && result.media && (
          <PublicOnlineReport
            report={result.report}
            media={result.media}
            withSign={result.reportFormat === "ONLINE_SIGN"}
          />
        )}
      </main>
    </div>
  );
}
