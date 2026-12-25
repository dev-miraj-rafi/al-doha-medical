import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  REPORT_FORMAT_LABELS,
  type CaseStatus,
  type IssuedReportSnapshotV1,
  type ReportFormatCode,
} from "@aldoha/shared";
import { Printer, X } from "lucide-react";
import { apiFetch } from "../lib/api";
import { Alert, Badge, Button } from "../components/ui/Primitives";
import { MoneyReceiptTemplate } from "../components/print/MoneyReceiptTemplate";
import { OnlineReportTemplate } from "../components/print/OnlineReportTemplate";
import { PreTestTemplate } from "../components/print/PreTestTemplate";
import { SingleTestTemplate } from "../components/print/SingleTestTemplate";
import "../components/print/printA4.css";

interface SnapshotResponse {
  id: string;
  caseId: string;
  caseStatus: CaseStatus;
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
  const [imagesReady, setImagesReady] = useState(false);
  const [status, setStatus] = useState<CaseStatus | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const snapQ = useQuery({
    queryKey: ["print", "snapshot", snapshotId],
    enabled: Boolean(snapshotId),
    queryFn: () => apiFetch<SnapshotResponse>(`/api/print/snapshots/${snapshotId}`),
  });

  const snap = snapQ.data;
  const effectiveStatus: CaseStatus = status ?? snap?.caseStatus ?? "PENDING";

  useEffect(() => {
    if (!snap) return;
    const prev = document.title;
    document.title = `${snap.payload.case.reg_no} - ${REPORT_FORMAT_LABELS[snap.formatCode]}`;
    return () => {
      document.title = prev || "AL Doha Medical Center";
    };
  }, [snap]);

  useEffect(() => {
    if (!snap || !sheetRef.current) return;
    let active = true;
    setImagesReady(false);
    const waitForMedia = async () => {
      // Give inline SVG QR/barcode one frame to mount cleanly
      await new Promise((r) => requestAnimationFrame(() => r(undefined)));
      if (!active || !sheetRef.current) return;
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
      if (active) setImagesReady(true);
    };
    void waitForMedia();
    return () => {
      active = false;
    };
  }, [snap]);

  function handleCancel() {
    window.close();
    // Fallback if tab was not opened by script and browser blocked close
    setTimeout(() => {
      if (!window.closed) {
        navigate("/reports");
      }
    }, 80);
  }

  async function handlePrint() {
    if (!snapshotId || !sheetRef.current) return;
    setErr(null);
    setPrinting(true);
    try {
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
      setStatus("DELIVERED");
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["cases"] }),
        qc.invalidateQueries({ queryKey: ["dashboard"] }),
      ]);

      window.print();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to prepare print");
    } finally {
      setPrinting(false);
    }
  }

  return (
    <div className="print-shell min-h-screen bg-slate-800 py-4">
      <div className="no-print mx-auto mb-4 flex max-w-[210mm] flex-wrap items-center justify-between gap-3 rounded-xl border border-subtle bg-surface px-4 py-3 text-sm text-ink shadow-md">
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={handleCancel}
        >
          <X className="h-4 w-4" />
          Cancel
        </Button>

        <div className="flex flex-wrap items-center gap-2 text-center">
          {snap ? (
            <>
              <span className="font-semibold text-ink">
                {REPORT_FORMAT_LABELS[snap.formatCode]}
              </span>
              <span className="text-muted">&middot;</span>
              <span className="font-mono font-semibold text-accent">
                {snap.payload.case.reg_no}
              </span>
              <Badge tone={effectiveStatus === "DELIVERED" ? "success" : "warning"}>
                {effectiveStatus === "DELIVERED" ? "Delivered" : "Pending"}
              </Badge>
            </>
          ) : (
            <span className="text-muted">Loading A4 Print View...</span>
          )}
        </div>

        <Button
          type="button"
          size="sm"
          disabled={!snap || !imagesReady || printing}
          onClick={() => void handlePrint()}
        >
          <Printer className="h-4 w-4" />
          {printing ? "Preparing..." : !imagesReady && snap ? "Loading..." : "Print"}
        </Button>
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
