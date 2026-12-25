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
import { Pencil, Plus, Printer, RotateCcw, Search } from "lucide-react";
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
    // Open tab synchronously before async call so popup blocker allows it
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
      {/* Header + Clear Total/Today Stats + Prominent Add Patient */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3 sm:gap-4">
          <h1 className="text-3xl font-extrabold tracking-tight text-ink">Reports</h1>
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-1.5 text-sm font-semibold text-blue-800">
              <span>Total:</span>
              <strong className="text-base font-extrabold text-blue-950">
                {totalCount ?? "..."}
              </strong>
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-1.5 text-sm font-semibold text-emerald-800">
              <span>Today:</span>
              <strong className="text-base font-extrabold text-emerald-950">
                {todayCount ?? "..."}
              </strong>
            </span>
          </div>
        </div>
        {hasPermission(PERMISSIONS.CASE_CREATE) && (
          <Link to="/patients/new" className="w-full sm:w-auto">
            <Button className="w-full min-w-[190px] rounded-xl px-7 py-3 text-base font-bold shadow-sm sm:w-auto">
              <Plus className="h-5 w-5" />
              Add Patient
            </Button>
          </Link>
        )}
      </div>

      {err && <Alert tone="danger">{err}</Alert>}

      {/* Taller Single-Line Filter Bar: Search, Status, Date */}
      <Card>
        <div className="flex flex-col gap-3 md:flex-row md:items-center">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-muted" />
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search by ID, Name, or Passport..."
              className="h-12 w-full rounded-xl border border-subtle bg-surface pl-11 pr-4 text-[15px] text-ink outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/20"
            />
          </div>

          <select
            aria-label="Status Filter"
            value={caseStatus}
            onChange={(e) => setCaseStatus(e.target.value as "" | CaseStatus)}
            className="h-12 w-full rounded-xl border border-subtle bg-surface px-3.5 text-sm font-medium text-ink outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/20 md:w-44"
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
            className="h-12 w-full rounded-xl border border-subtle bg-surface px-3.5 text-sm font-medium text-ink outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/20 md:w-44"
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
            className="h-12 shrink-0 rounded-xl px-4 text-sm font-semibold"
          >
            <RotateCcw className="h-4 w-4" />
            Reset
          </Button>
        </div>
      </Card>

      {/* Desktop 6-Column Table (lg+) */}
      <Card className="hidden overflow-hidden p-0 lg:block">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead className="border-b-2 border-blue-200 bg-blue-50/90 text-[13px] font-extrabold uppercase tracking-wider text-[#0f3460]">
              <tr>
                <th className="whitespace-nowrap px-4 py-3.5">ID</th>
                <th className="px-4 py-3.5">Name</th>
                <th className="whitespace-nowrap px-4 py-3.5">Passport</th>
                <th className="whitespace-nowrap px-4 py-3.5">Report Date</th>
                <th className="whitespace-nowrap px-4 py-3.5">Status</th>
                <th className="whitespace-nowrap px-4 py-3.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-subtle">
              {casesQ.isLoading && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-sm text-muted">
                    Loading reports...
                  </td>
                </tr>
              )}
              {!casesQ.isLoading && rows.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-sm text-muted">
                    No reports found.
                  </td>
                </tr>
              )}
              {rows.map((r) => {
                const selectedFormat = formatByRow[r.id] ?? defaultFormat;
                const isDelivered = r.caseStatus === "DELIVERED";
                return (
                  <tr key={r.id} className="transition-colors hover:bg-surface-alt/60">
                    <td className="whitespace-nowrap px-4 py-3.5 font-mono text-[14px] font-bold text-accent">
                      {r.regNo}
                    </td>
                    <td className="px-4 py-3.5 text-[14px] font-semibold text-ink">
                      {r.patientName}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 font-mono text-[14px] font-medium text-ink">
                      {r.passportNo}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 font-mono text-[13.5px] font-medium text-muted">
                      {isoToShortDotDate(r.reportDate)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5">
                      <Badge tone={isDelivered ? "success" : "warning"}>
                        {isDelivered ? "Delivered" : "Pending"}
                      </Badge>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5">
                      <div className="flex items-center justify-end gap-2.5">
                        <Link to={`/reports/${r.id}/edit`}>
                          <Button
                            variant="secondary"
                            className="rounded-lg px-3.5 py-2 text-sm font-semibold"
                          >
                            <Pencil className="h-4 w-4" />
                            Edit
                          </Button>
                        </Link>
                        {allowedFormats.length > 0 && (
                          <div className="flex items-center overflow-hidden rounded-lg border border-accent/40 bg-surface shadow-sm">
                            <select
                              aria-label={`Print format for ${r.regNo}`}
                              value={selectedFormat}
                              onChange={(e) =>
                                setFormatByRow((prev) => ({
                                  ...prev,
                                  [r.id]: e.target.value as ReportFormatCode,
                                }))
                              }
                              className="bg-surface px-2.5 py-2 text-sm font-medium text-ink outline-none"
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
                              className="inline-flex items-center gap-1.5 bg-accent px-4 py-2 text-sm font-semibold text-accent-fg transition hover:bg-accent-hover disabled:opacity-50"
                            >
                              <Printer className="h-4 w-4" />
                              {printingRowId === r.id ? "..." : "Print"}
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
          <Card className="py-6 text-center text-sm text-muted sm:col-span-2">
            Loading reports...
          </Card>
        )}
        {!casesQ.isLoading && rows.length === 0 && (
          <Card className="py-6 text-center text-sm text-muted sm:col-span-2">
            No reports found.
          </Card>
        )}
        {rows.map((r) => {
          const selectedFormat = formatByRow[r.id] ?? defaultFormat;
          const isDelivered = r.caseStatus === "DELIVERED";
          return (
            <Card key={r.id} className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-mono text-base font-bold text-accent">{r.regNo}</div>
                  <div className="truncate text-[15px] font-semibold text-ink">{r.patientName}</div>
                </div>
                <Badge tone={isDelivered ? "success" : "warning"}>
                  {isDelivered ? "Delivered" : "Pending"}
                </Badge>
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
                <span>
                  Passport: <strong className="font-mono text-ink">{r.passportNo}</strong>
                </span>
                <span>
                  Date:{" "}
                  <strong className="font-mono text-ink">{isoToShortDotDate(r.reportDate)}</strong>
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Link to={`/reports/${r.id}/edit`}>
                  <Button variant="secondary" className="rounded-lg px-3.5 py-2 text-sm font-semibold">
                    <Pencil className="h-4 w-4" />
                    Edit
                  </Button>
                </Link>
                {allowedFormats.length > 0 && (
                  <div className="flex flex-1 items-center overflow-hidden rounded-lg border border-accent/40 bg-surface shadow-sm">
                    <select
                      aria-label={`Print format for ${r.regNo}`}
                      value={selectedFormat}
                      onChange={(e) =>
                        setFormatByRow((prev) => ({
                          ...prev,
                          [r.id]: e.target.value as ReportFormatCode,
                        }))
                      }
                      className="min-w-0 flex-1 bg-surface px-2.5 py-2 text-sm font-medium text-ink outline-none"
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
                      className="inline-flex shrink-0 items-center gap-1.5 bg-accent px-4 py-2 text-sm font-semibold text-accent-fg transition hover:bg-accent-hover disabled:opacity-50"
                    >
                      <Printer className="h-4 w-4" />
                      {printingRowId === r.id ? "..." : "Print"}
                    </button>
                  </div>
                )}
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
