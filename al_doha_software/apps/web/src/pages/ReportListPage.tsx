import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  PERMISSIONS,
  REPORT_FORMAT_CODES,
  REPORT_FORMAT_LABELS,
  type CaseStatus,
  type ReportFormatCode,
} from "@aldoha/shared";
import { Printer, RotateCcw, Search, UserPlus } from "lucide-react";
import { apiFetch } from "../lib/api";
import { useAuth } from "../lib/authContext";
import { isoToShortDotDate } from "../lib/dateFormat";
import { Alert, Badge, Button, Card } from "../components/ui/Primitives";

interface ReportRow {
  id: string;
  regNo: string;
  patientName: string;
  passportNo: string;
  countryName: string;
  regDate: string;
  reportDate: string;
  caseStatus: CaseStatus;
}

function fmtCount(n: number | undefined): string {
  if (n === undefined || n === null) return "...";
  return Number(n).toLocaleString("en-US");
}

export function ReportListPage() {
  const { hasPermission } = useAuth();
  const qc = useQueryClient();

  const [q, setQ] = useState("");
  const [caseStatus, setCaseStatus] = useState<"" | CaseStatus>("");
  const [date, setDate] = useState("");
  const [formatByRow, setFormatByRow] = useState<Record<string, ReportFormatCode>>({});
  const [printingRowId, setPrintingRowId] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const allowedFormats = useMemo<ReportFormatCode[]>(() => {
    return REPORT_FORMAT_CODES.filter((code) => {
      if (code === "ONLINE_SIGN") return hasPermission(PERMISSIONS.PRINT_SIGNED);
      if (code === "MONEY_RECEIPT") return hasPermission(PERMISSIONS.PRINT_RECEIPT);
      return hasPermission(PERMISSIONS.PRINT_STANDARD);
    });
  }, [hasPermission]);

  const defaultFormat: ReportFormatCode = allowedFormats.includes("ONLINE_QR")
    ? "ONLINE_QR"
    : (allowedFormats[0] ?? "ONLINE_QR");

  // Refresh list when user switches back from the print tab so Delivered updates live
  useEffect(() => {
    function onFocus() {
      void qc.invalidateQueries({ queryKey: ["cases"] });
    }
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [qc]);

  const casesQ = useQuery({
    queryKey: ["cases", q, caseStatus, date],
    queryFn: () => {
      const p = new URLSearchParams();
      if (q.trim()) p.set("q", q.trim());
      if (caseStatus) p.set("caseStatus", caseStatus);
      if (date) p.set("date", date);
      return apiFetch<{
        total: number;
        overallTotal?: number;
        todayTotal?: number;
        items: ReportRow[];
      }>(`/api/cases?${p.toString()}`);
    },
  });

  const hasFilters = Boolean(q.trim() || caseStatus || date);

  async function handlePrint(row: ReportRow) {
    setErr(null);
    const formatCode = formatByRow[row.id] ?? defaultFormat;
    const printTab = window.open("", "_blank");
    setPrintingRowId(row.id);
    try {
      const snap = await apiFetch<{ id: string }>(`/api/print/cases/${row.id}/snapshots`, {
        method: "POST",
        body: JSON.stringify({ formatCode }),
      });
      const url = `/print/snapshots/${snap.id}`;
      if (printTab && !printTab.closed) {
        printTab.location.href = url;
      } else {
        window.open(url, "_blank");
      }
    } catch (e) {
      if (printTab && !printTab.closed) printTab.close();
      setErr(e instanceof Error ? e.message : "Failed to open print view");
    } finally {
      setPrintingRowId(null);
    }
  }

  const rows = casesQ.data?.items ?? [];
  const totalCount = casesQ.data?.overallTotal ?? casesQ.data?.total;
  const todayCount = casesQ.data?.todayTotal;

  return (
    <div className="space-y-5">
      {/* Header Row: Reports Title + Summary Pills + Add Patient CTA */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="font-headline text-[24px] font-normal leading-8 tracking-tight text-ink">
            Reports
          </h1>
          <Badge tone="neutral">Total: {fmtCount(totalCount)}</Badge>
          <Badge tone="info" dot={false}>
            Today: {fmtCount(todayCount)}
          </Badge>
        </div>

        {hasPermission(PERMISSIONS.CASE_CREATE) && (
          <Link to="/patients/new" className="w-full sm:w-auto">
            <Button className="w-full sm:w-auto">
              <UserPlus className="h-4 w-4" />
              <span>Add Patient</span>
            </Button>
          </Link>
        )}
      </div>

      {err && <Alert tone="danger">{err}</Alert>}

      {/* Unified 38px Single-Line Filter Bar: Search, Status, Date, Reset */}
      <div className="rounded-xl border border-subtle bg-surface p-4 shadow-[0_1px_2px_rgba(25,27,35,0.04)]">
        <div className="flex flex-col gap-3 md:flex-row md:items-center">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search by ID, Name, or Passport..."
              className="h-[38px] w-full rounded-lg border border-subtle bg-surface pl-9 pr-3.5 text-sm text-ink placeholder:text-muted/65 outline-none transition-colors duration-100 focus:border-accent focus:ring-2 focus:ring-accent/20"
            />
          </div>

          <select
            aria-label="Status Filter"
            value={caseStatus}
            onChange={(e) => setCaseStatus(e.target.value as "" | CaseStatus)}
            className="h-[38px] w-full rounded-lg border border-subtle bg-surface px-3 text-sm text-ink outline-none transition-colors duration-100 focus:border-accent focus:ring-2 focus:ring-accent/20 md:w-44"
          >
            <option value="">All Statuses</option>
            <option value="PENDING">Pending</option>
            <option value="DELIVERED">Delivered</option>
          </select>

          <input
            type="date"
            aria-label="Date Filter"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="h-[38px] w-full rounded-lg border border-subtle bg-surface px-3 text-sm text-ink tabular-nums outline-none transition-colors duration-100 focus:border-accent focus:ring-2 focus:ring-accent/20 md:w-44"
          />

          <Button
            type="button"
            variant="secondary"
            disabled={!hasFilters}
            onClick={() => {
              setQ("");
              setCaseStatus("");
              setDate("");
            }}
            className="shrink-0"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset</span>
          </Button>
        </div>
      </div>

      {/* Desktop 6-Column Table (lg+) — Stitch Table Specification */}
      <Card noPadding className="hidden lg:block">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead className="border-b border-subtle bg-surface-alt">
              <tr>
                <th className="whitespace-nowrap px-4 py-3 text-xs font-semibold tracking-[0.01em] text-muted">
                  ID
                </th>
                <th className="px-4 py-3 text-xs font-semibold tracking-[0.01em] text-muted">
                  Name
                </th>
                <th className="whitespace-nowrap px-4 py-3 text-xs font-semibold tracking-[0.01em] text-muted">
                  Passport
                </th>
                <th className="whitespace-nowrap px-4 py-3 text-xs font-semibold tracking-[0.01em] text-muted">
                  Report Date
                </th>
                <th className="whitespace-nowrap px-4 py-3 text-xs font-semibold tracking-[0.01em] text-muted">
                  Status
                </th>
                <th className="whitespace-nowrap px-4 py-3 text-right text-xs font-semibold tracking-[0.01em] text-muted">
                  Action
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-subtle/70">
              {casesQ.isLoading && (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-sm text-muted">
                    Loading reports...
                  </td>
                </tr>
              )}
              {!casesQ.isLoading && rows.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-sm text-muted">
                    No reports found.
                  </td>
                </tr>
              )}
              {rows.map((r) => {
                const selectedFormat = formatByRow[r.id] ?? defaultFormat;
                const isDelivered = r.caseStatus === "DELIVERED";
                return (
                  <tr
                    key={r.id}
                    className="transition-colors duration-100 hover:bg-surface-alt/70"
                  >
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-[13px] font-medium text-accent tabular-nums">
                      {r.regNo}
                    </td>
                    <td className="px-4 py-3 text-sm font-medium text-ink">
                      {r.patientName}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-[13px] font-medium text-muted tabular-nums">
                      {r.passportNo}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-[13px] font-medium text-muted tabular-nums">
                      {isoToShortDotDate(r.reportDate)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <Badge tone={isDelivered ? "success" : "warning"}>
                        {isDelivered ? "Delivered" : "Pending"}
                      </Badge>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      <div className="inline-flex items-center justify-end gap-2">
                        <Link to={`/reports/${r.id}/edit`}>
                          <Button variant="secondary" size="sm">
                            Edit
                          </Button>
                        </Link>
                        {allowedFormats.length > 0 && (
                          <div className="inline-flex h-8 items-center overflow-hidden rounded-lg border border-subtle bg-surface">
                            <select
                              aria-label={`Print format for ${r.regNo}`}
                              value={selectedFormat}
                              onChange={(e) =>
                                setFormatByRow((prev) => ({
                                  ...prev,
                                  [r.id]: e.target.value as ReportFormatCode,
                                }))
                              }
                              className="h-8 bg-transparent px-2.5 text-xs font-semibold text-ink outline-none"
                            >
                              {allowedFormats.map((code) => (
                                <option key={code} value={code}>
                                  {REPORT_FORMAT_LABELS[code]}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              disabled={printingRowId === r.id}
                              onClick={() => void handlePrint(r)}
                              className="inline-flex h-8 items-center justify-center gap-1.5 border-l border-subtle bg-accent px-3 text-xs font-semibold text-accent-fg transition-colors duration-100 hover:bg-accent-hover disabled:opacity-50"
                            >
                              <Printer className="h-3.5 w-3.5" />
                              <span>{printingRowId === r.id ? "..." : "Print"}</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Mobile & Tablet Responsive Card List (< lg) */}
      <div className="grid gap-3 sm:grid-cols-2 lg:hidden">
        {casesQ.isLoading && (
          <Card className="text-center text-sm text-muted sm:col-span-2">
            Loading reports...
          </Card>
        )}
        {!casesQ.isLoading && rows.length === 0 && (
          <Card className="text-center text-sm text-muted sm:col-span-2">
            No reports found.
          </Card>
        )}
        {rows.map((r) => {
          const selectedFormat = formatByRow[r.id] ?? defaultFormat;
          const isDelivered = r.caseStatus === "DELIVERED";
          return (
            <div
              key={r.id}
              className="space-y-3 rounded-xl border border-subtle bg-surface p-4 shadow-[0_1px_2px_rgba(25,27,35,0.04)]"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-mono text-[13px] font-medium text-accent tabular-nums">
                    {r.regNo}
                  </div>
                  <div className="truncate text-sm font-semibold text-ink">{r.patientName}</div>
                </div>
                <Badge tone={isDelivered ? "success" : "warning"}>
                  {isDelivered ? "Delivered" : "Pending"}
                </Badge>
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
                <span>
                  Passport:{" "}
                  <strong className="font-mono font-medium text-ink tabular-nums">
                    {r.passportNo}
                  </strong>
                </span>
                <span>
                  Date:{" "}
                  <strong className="font-mono font-medium text-ink tabular-nums">
                    {isoToShortDotDate(r.reportDate)}
                  </strong>
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Link to={`/reports/${r.id}/edit`}>
                  <Button variant="secondary" size="sm">
                    Edit
                  </Button>
                </Link>
                {allowedFormats.length > 0 && (
                  <div className="inline-flex h-8 flex-1 items-center overflow-hidden rounded-lg border border-subtle bg-surface">
                    <select
                      aria-label={`Print format for ${r.regNo}`}
                      value={selectedFormat}
                      onChange={(e) =>
                        setFormatByRow((prev) => ({
                          ...prev,
                          [r.id]: e.target.value as ReportFormatCode,
                        }))
                      }
                      className="h-8 min-w-0 flex-1 bg-transparent px-2.5 text-xs font-semibold text-ink outline-none"
                    >
                      {allowedFormats.map((code) => (
                        <option key={code} value={code}>
                          {REPORT_FORMAT_LABELS[code]}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={printingRowId === r.id}
                      onClick={() => void handlePrint(r)}
                      className="inline-flex h-8 shrink-0 items-center justify-center gap-1.5 border-l border-subtle bg-accent px-3 text-xs font-semibold text-accent-fg transition-colors duration-100 hover:bg-accent-hover disabled:opacity-50"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      <span>{printingRowId === r.id ? "..." : "Print"}</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
