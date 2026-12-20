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
      return apiFetch<{ total: number; items: ReportRow[] }>(`/api/cases?${p.toString()}`);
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

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h1 className="text-xl font-bold text-ink">Reports</h1>
          <span className="rounded-full border border-subtle bg-surface px-2.5 py-0.5 text-xs font-semibold text-muted">
            {casesQ.data ? `${casesQ.data.total} total` : "..."}
          </span>
        </div>
        {hasPermission(PERMISSIONS.CASE_CREATE) && (
          <Link to="/patients/new">
            <Button>
              <Plus className="h-4 w-4" />
              Add Patient
            </Button>
          </Link>
        )}
      </div>

      {err && <Alert tone="danger">{err}</Alert>}

      {/* Single-line Filter Bar: Search, Status, Date */}
      <Card>
        <div className="flex flex-col gap-3 md:flex-row md:items-center">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search by ID, Name, or Passport..."
              className="w-full rounded-lg border border-subtle bg-surface py-2 pl-9 pr-3 text-sm text-ink outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/20"
            />
          </div>

          <select
            aria-label="Status Filter"
            value={caseStatus}
            onChange={(e) => setCaseStatus(e.target.value as "" | CaseStatus)}
            className="w-full rounded-lg border border-subtle bg-surface px-3 py-2 text-sm text-ink outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/20 md:w-44"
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
            className="w-full rounded-lg border border-subtle bg-surface px-3 py-2 text-sm text-ink outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/20 md:w-44"
          />

          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={!hasFilters}
            onClick={() => {
              setQ("");
              setCaseStatus("");
              setDate("");
            }}
            className="shrink-0"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </Button>
        </div>
      </Card>

      {/* Desktop 6-Column Table */}
      <Card className="hidden overflow-hidden p-0 md:block">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead className="border-b border-subtle bg-surface-alt text-xs font-semibold uppercase tracking-wide text-muted">
              <tr>
                <th className="whitespace-nowrap px-4 py-3">ID</th>
                <th className="px-4 py-3">Name</th>
                <th className="whitespace-nowrap px-4 py-3">Passport</th>
                <th className="whitespace-nowrap px-4 py-3">Report Date</th>
                <th className="whitespace-nowrap px-4 py-3">Status</th>
                <th className="whitespace-nowrap px-4 py-3 text-right">Action</th>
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
                  <tr
                    key={r.id}
                    className="transition-colors hover:bg-surface-alt/60"
                  >
                    <td className="whitespace-nowrap px-4 py-3 font-mono font-semibold text-accent">
                      {r.regNo}
                    </td>
                    <td className="px-4 py-3 font-medium text-ink">
                      {r.patientName}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-ink">
                      {r.passportNo}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-muted">
                      {r.reportDate}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <Badge tone={isDelivered ? "success" : "warning"}>
                        {isDelivered ? "Delivered" : "Pending"}
                      </Badge>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <div className="flex items-center justify-end gap-2">
                        <Link to={`/reports/${r.id}/edit`}>
                          <Button size="sm" variant="secondary">
                            <Pencil className="h-3.5 w-3.5" />
                            Edit
                          </Button>
                        </Link>
                        {allowedFormats.length > 0 && (
                          <div className="flex items-center overflow-hidden rounded-lg border border-accent/30 bg-surface">
                            <select
                              aria-label={`Print format for ${r.regNo}`}
                              value={selectedFormat}
                              onChange={(e) =>
                                setFormatByRow((prev) => ({
                                  ...prev,
                                  [r.id]: e.target.value as ReportFormatCode,
                                }))
                              }
                              className="bg-surface px-2 py-1.5 text-xs font-medium text-ink outline-none"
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
                              className="inline-flex items-center gap-1.5 bg-accent px-3 py-1.5 text-xs font-semibold text-accent-fg transition hover:bg-accent-hover disabled:opacity-50"
                            >
                              <Printer className="h-3.5 w-3.5" />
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

      {/* Mobile Responsive Card List */}
      <div className="space-y-3 md:hidden">
        {casesQ.isLoading && (
          <Card className="py-6 text-center text-sm text-muted">Loading reports...</Card>
        )}
        {!casesQ.isLoading && rows.length === 0 && (
          <Card className="py-6 text-center text-sm text-muted">No reports found.</Card>
        )}
        {rows.map((r) => {
          const selectedFormat = formatByRow[r.id] ?? defaultFormat;
          const isDelivered = r.caseStatus === "DELIVERED";
          return (
            <Card key={r.id} className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-mono text-sm font-bold text-accent">{r.regNo}</div>
                  <div className="truncate text-sm font-semibold text-ink">{r.patientName}</div>
                </div>
                <Badge tone={isDelivered ? "success" : "warning"}>
                  {isDelivered ? "Delivered" : "Pending"}
                </Badge>
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
                <span>
                  Passport: <strong className="font-mono text-ink">{r.passportNo}</strong>
                </span>
                <span>
                  Date: <strong className="text-ink">{r.reportDate}</strong>
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Link to={`/reports/${r.id}/edit`}>
                  <Button size="sm" variant="secondary">
                    <Pencil className="h-3.5 w-3.5" />
                    Edit
                  </Button>
                </Link>
                {allowedFormats.length > 0 && (
                  <div className="flex flex-1 items-center overflow-hidden rounded-lg border border-accent/30 bg-surface">
                    <select
                      aria-label={`Print format for ${r.regNo}`}
                      value={selectedFormat}
                      onChange={(e) =>
                        setFormatByRow((prev) => ({
                          ...prev,
                          [r.id]: e.target.value as ReportFormatCode,
                        }))
                      }
                      className="min-w-0 flex-1 bg-surface px-2 py-1.5 text-xs font-medium text-ink outline-none"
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
                      className="inline-flex shrink-0 items-center gap-1.5 bg-accent px-3 py-1.5 text-xs font-semibold text-accent-fg transition hover:bg-accent-hover disabled:opacity-50"
                    >
                      <Printer className="h-3.5 w-3.5" />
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
