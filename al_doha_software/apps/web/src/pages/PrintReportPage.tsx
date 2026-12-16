import { useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  REPORT_FORMAT_LABELS,
  type IssuedReportSnapshotV1,
  type ReportFormatCode,
} from "@aldoha/shared";
import { apiFetch } from "../lib/api";
import { Alert, Button } from "../components/ui/Primitives";
import { MoneyReceiptTemplate } from "../components/print/MoneyReceiptTemplate";
import { OnlineReportTemplate } from "../components/print/OnlineReportTemplate";
import { PreTestTemplate } from "../components/print/PreTestTemplate";
import { SingleTestTemplate } from "../components/print/SingleTestTemplate";
import "../components/print/printA4.css";

interface SnapshotResponse {
  id: string;
  caseId: string;
  formatCode: ReportFormatCode;
  templateVersion: number;
  snapshotVersion: number;
  issuedAt: string;
  payload: IssuedReportSnapshotV1;
  printEvents: Array<{ id: string; printedAt: string; isReprint: boolean }>;
}

export function PrintReportPage() {
  const { snapshotId } = useParams<{ snapshotId: string }>();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const [printing, setPrinting] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const snapQ = useQuery({
    queryKey: ["print", "snapshot", snapshotId],
    enabled: Boolean(snapshotId),
    queryFn: () => apiFetch<SnapshotResponse>(`/api/print/snapshots/${snapshotId}`),
  });

  async function handlePrint() {
    if (!snapshotId || !sheetRef.current) return;
    setErr(null);
    setPrinting(true);
    try {
      // Image-load completion guard so slow images never print blank boxes
      const imgs = Array.from(sheetRef.current.querySelectorAll("img"));
      await Promise.all(
        imgs.map((img) => {
          if (img.complete) {
            return typeof img.decode === "function"
              ? img.decode().catch(() => undefined)
              : Promise.resolve();
          }
          return new Promise<void>((resolve) => {
            img.addEventListener("load", () => resolve(), { once: true });
            img.addEventListener("error", () => resolve(), { once: true });
          });
        })
      );

      await apiFetch(`/api/print/snapshots/${snapshotId}/print-events`, {
        method: "POST",
        body: JSON.stringify({}),
      });
      await qc.invalidateQueries({ queryKey: ["cases"] });

      window.print();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to prepare print");
    } finally {
      setPrinting(false);
    }
  }

  const snap = snapQ.data;

  return (
    <div className="print-shell min-h-screen bg-slate-700 py-4">
      <div className="no-print mx-auto mb-4 flex max-w-[210mm] flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-4 py-3 text-sm text-slate-900 shadow">
        <div>
          {snap ? (
            <>
              <strong>{REPORT_FORMAT_LABELS[snap.formatCode]}</strong> &middot;{" "}
              {snap.payload.case.reg_no} &middot; Snapshot v{snap.snapshotVersion}
            </>
          ) : (
            "Loading A4 Print View..."
          )}
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" onClick={() => navigate("/reports")}>
            Back to Reports
          </Button>
          {snap && (
            <Button size="sm" disabled={printing} onClick={() => void handlePrint()}>
              {printing ? "Preparing Images..." : "Print Blank A4"}
            </Button>
          )}
        </div>
      </div>

      {err && (
        <div className="no-print mx-auto mb-3 max-w-[210mm]">
          <Alert tone="danger">{err}</Alert>
        </div>
      )}

      {snapQ.isError && (
        <div className="no-print mx-auto max-w-[210mm]">
          <Alert tone="danger">
            {snapQ.error instanceof Error ? snapQ.error.message : "Failed to load report"}
          </Alert>
        </div>
      )}

      {snap && (
        <div ref={sheetRef} className="a4-sheet">
          {snap.formatCode === "ONLINE_QR" && (
            <OnlineReportTemplate data={snap.payload} withSign={false} />
          )}
          {snap.formatCode === "ONLINE_SIGN" && (
            <OnlineReportTemplate data={snap.payload} withSign={true} />
          )}
          {snap.formatCode === "PRE_TEST" && <PreTestTemplate data={snap.payload} />}
          {snap.formatCode === "SINGLE_TEST" && (
            <SingleTestTemplate data={snap.payload} />
          )}
          {snap.formatCode === "MONEY_RECEIPT" && (
            <MoneyReceiptTemplate data={snap.payload} />
          )}
        </div>
      )}
    </div>
  );
}
