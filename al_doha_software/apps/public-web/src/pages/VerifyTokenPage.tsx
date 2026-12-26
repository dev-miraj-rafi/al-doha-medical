import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Loader2, ShieldCheck } from "lucide-react";
import type { PublicReportCheckResponse } from "../components/PublicOnlineReport";
import { VerifiedReportResultView } from "../components/ReportCheckSection";
import { SeoHead } from "../components/SeoHead";
import { CLINIC } from "../config/clinic";

export function VerifyTokenPage() {
  const { token } = useParams<{ token: string }>();
  const [loading, setLoading] = useState(true);
  const [result, setResult] = useState<PublicReportCheckResponse | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      if (!token) {
        setResult({ found: false, status: "NOT_FOUND" });
        setLoading(false);
        return;
      }
      setLoading(true);
      setErr(null);
      try {
        const res = await fetch(`/api/public/verify/${encodeURIComponent(token)}`);
        const data = (await res.json()) as PublicReportCheckResponse;
        if (active) setResult(data);
      } catch {
        if (active) setErr("Unable to verify this report right now. Please try again.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [token]);

  return (
    <section className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
      <SeoHead
        title="Verify Medical Report"
        description={`Official QR medical report verification portal for ${CLINIC.name}, Banani, Dhaka.`}
        path={`/verify/${token ?? ""}`}
      />

      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="flex items-center gap-2.5">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-600 text-white">
            <ShieldCheck className="h-5 w-5" />
          </span>
          <div>
            <h1 className="text-xl font-extrabold text-slate-900">
              Official QR Report Verification
            </h1>
            <p className="text-xs text-slate-500">{CLINIC.name} &middot; {CLINIC.shortAddress}</p>
          </div>
        </div>
        <Link
          to="/"
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Home
        </Link>
      </div>

      {loading && (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white py-16 text-slate-500 shadow-sm">
          <Loader2 className="h-7 w-7 animate-spin text-brand-600" />
          <p className="mt-3 text-sm font-semibold">Verifying medical report...</p>
        </div>
      )}

      {err && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-center text-sm font-semibold text-rose-800">
          {err}
        </div>
      )}

      {!loading && !err && result && <VerifiedReportResultView result={result} />}
    </section>
  );
}
