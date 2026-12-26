import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Camera,
  Eye,
  List,
  Printer,
  RotateCcw,
  Search,
  Send,
  Share2,
} from "lucide-react";
import { apiFetch } from "../lib/api";
import { isoToShortDotDate, todayDhakaIso } from "../lib/dateFormat";
import { Alert, Badge, Button, Card, Modal } from "../components/ui/Primitives";

interface SaudiFinalItem {
  id: string;
  recordCode: string | null;
  passengerName: string;
  passportNoRaw: string;
  passportNoNorm: string;
  dateOfBirth: string | null;
  referenceName: string | null;
  amountPaid: number | null;
  capturedAt: string;
  capturedDate: string;
  updatedAt: string;
  shareFilename: string;
}

interface ListResponse {
  overallTotal: number;
  todayTotal: number;
  todayDhaka: string;
  records: SaudiFinalItem[];
}

function fmtCount(n: number | undefined): string {
  if (n === undefined || n === null) return "...";
  return Number(n).toLocaleString("en-US");
}

function canMobileShareFiles(files: File[]): boolean {
  if (typeof navigator === "undefined") return false;
  if (typeof navigator.share !== "function") return false;
  if (typeof navigator.canShare !== "function") return false;
  try {
    return navigator.canShare({ files });
  } catch {
    return false;
  }
}

export function SaudiFinalPage() {
  const navigate = useNavigate();

  const [tab, setTab] = useState<"LIST" | "SHARE">("LIST");
  const [search, setSearch] = useState("");
  const [date, setDate] = useState("");
  const [shareDate, setShareDate] = useState(() => todayDhakaIso());
  const [viewing, setViewing] = useState<SaudiFinalItem | null>(null);
  const [sharingId, setSharingId] = useState<string | null>(null);
  const [sharingAll, setSharingAll] = useState(false);
  const [notice, setNotice] = useState<{ tone: "info" | "danger"; text: string } | null>(null);

  const listQ = useQuery({
    queryKey: ["saudi-final", "list", search, date],
    queryFn: () => {
      const p = new URLSearchParams();
      if (search.trim()) p.set("search", search.trim());
      if (date) p.set("date", date);
      return apiFetch<ListResponse>(`/api/saudi-final/records?${p.toString()}`);
    },
  });

  const shareQ = useQuery({
    queryKey: ["saudi-final", "share", shareDate],
    enabled: tab === "SHARE" && Boolean(shareDate),
    queryFn: () =>
      apiFetch<ListResponse>(
        `/api/saudi-final/records?date=${encodeURIComponent(shareDate)}`
      ),
  });

  const records = listQ.data?.records ?? [];
  const shareRecordsList = shareQ.data?.records ?? [];
  const hasFilters = Boolean(search.trim() || date);

  async function buildImageFile(rec: SaudiFinalItem): Promise<File> {
    const res = await fetch(
      `/api/saudi-final/records/${rec.id}/photo?t=${encodeURIComponent(rec.updatedAt)}`,
      { credentials: "include" }
    );
    if (!res.ok) {
      throw new Error(`Could not load photo for ${rec.passengerName}`);
    }
    const blob = await res.blob();
    return new File([blob], rec.shareFilename, { type: "image/jpeg" });
  }

  async function shareRecords(targets: SaudiFinalItem[], title: string, text: string) {
    setNotice(null);
    if (targets.length === 0) return;

    if (typeof navigator === "undefined" || typeof navigator.share !== "function") {
      setNotice({
        tone: "info",
        text: "WhatsApp direct photo sharing works on mobile browsers only. Open this page on your phone to share.",
      });
      return;
    }

    const files: File[] = [];
    for (const rec of targets) {
      files.push(await buildImageFile(rec));
    }

    if (!canMobileShareFiles(files)) {
      setNotice({
        tone: "info",
        text: "WhatsApp direct photo sharing works on mobile browsers only. Open this page on your phone to share.",
      });
      return;
    }

    try {
      await navigator.share({ files, title, text });
    } catch (e) {
      if (e instanceof Error && e.name === "AbortError") return;
      throw e;
    }
  }

  async function handleSendOne(rec: SaudiFinalItem) {
    setSharingId(rec.id);
    try {
      await shareRecords(
        [rec],
        rec.passengerName,
        `Name: ${rec.passengerName}\nPassport: ${rec.passportNoRaw}`
      );
    } catch (e) {
      setNotice({
        tone: "danger",
        text: e instanceof Error ? e.message : "Failed to share photo",
      });
    } finally {
      setSharingId(null);
    }
  }

  async function handleSendAllForDate() {
    if (!shareDate || shareRecordsList.length === 0) return;
    setSharingAll(true);
    try {
      const captionLines = shareRecordsList.map(
        (r, i) => `${i + 1}. ${r.passengerName} - ${r.passportNoRaw}`
      );
      await shareRecords(
        shareRecordsList,
        `Saudi Final (${isoToShortDotDate(shareDate)})`,
        `Saudi Final (${isoToShortDotDate(shareDate)})\n${captionLines.join("\n")}`
      );
    } catch (e) {
      setNotice({
        tone: "danger",
        text: e instanceof Error ? e.message : "Failed to share photos",
      });
    } finally {
      setSharingAll(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Header Row: Title + Summary Pills + Take Photo CTA */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="font-headline text-[24px] leading-8 text-ink">Saudi Final</h1>
          <Badge tone="neutral">Total: {fmtCount(listQ.data?.overallTotal)}</Badge>
          <Badge tone="info" dot={false}>
            Today: {fmtCount(listQ.data?.todayTotal)}
          </Badge>
        </div>

        <Link to="/saudi-final/capture" className="w-full sm:w-auto">
          <Button className="h-11 w-full px-5 sm:h-10 sm:w-auto">
            <Camera className="h-4 w-4" />
            <span>Take Photo</span>
          </Button>
        </Link>
      </div>

      {/* Unified 2-Tab Bar: All Records | Share Photos */}
      <div className="grid grid-cols-2 gap-2 border-b border-subtle pb-3 sm:flex sm:flex-wrap">
        <button
          type="button"
          onClick={() => {
            setTab("LIST");
            setNotice(null);
          }}
          className={`inline-flex h-10 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold transition-all duration-150 active:scale-[0.98] sm:h-[38px] ${
            tab === "LIST"
              ? "bg-accent text-accent-fg shadow-[0_2px_8px_rgba(0,71,171,0.24)]"
              : "border border-subtle bg-surface text-ink hover:bg-surface-alt"
          }`}
        >
          <List className="h-4 w-4" aria-hidden="true" />
          <span>All Records</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setTab("SHARE");
            setNotice(null);
          }}
          className={`inline-flex h-10 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold transition-all duration-150 active:scale-[0.98] sm:h-[38px] ${
            tab === "SHARE"
              ? "bg-success text-white shadow-[0_2px_8px_rgba(5,122,85,0.24)]"
              : "border border-subtle bg-surface text-ink hover:bg-surface-alt"
          }`}
        >
          <Share2 className="h-4 w-4" aria-hidden="true" />
          <span>Share Photos</span>
        </button>
      </div>

      {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}

      {/* ===================== TAB 1: ALL RECORDS ===================== */}
      {tab === "LIST" && (
        <div className="space-y-4">
          {/* Unified Filter Bar */}
          <div className="rounded-xl border border-subtle bg-surface p-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:p-4">
            <div className="flex flex-col gap-3 md:flex-row md:items-center">
              <div className="relative min-w-0 flex-1">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search by ID, Name, Passport, or REF..."
                  className="h-[38px] w-full rounded-lg border border-subtle bg-surface pl-9 pr-3.5 text-sm text-ink placeholder:text-muted/65 outline-none transition-colors duration-150 focus:border-accent focus:ring-2 focus:ring-accent/20"
                />
              </div>

              <div className="flex items-center gap-2 md:w-auto">
                <input
                  type="date"
                  aria-label="Filter by Date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="h-[38px] min-w-0 flex-1 rounded-lg border border-subtle bg-surface px-3 text-sm text-ink tabular-nums outline-none transition-colors duration-150 focus:border-accent focus:ring-2 focus:ring-accent/20 md:w-44"
                />

                <Button
                  type="button"
                  variant="secondary"
                  disabled={!hasFilters}
                  onClick={() => {
                    setSearch("");
                    setDate("");
                  }}
                  className="shrink-0"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Reset</span>
                </Button>
              </div>
            </div>
          </div>

          {/* Desktop 6-Column Table (lg+) */}
          <Card noPadding className="hidden lg:block">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead className="border-b border-subtle bg-surface-alt">
                  <tr>
                    <th className="whitespace-nowrap px-4 py-3 text-xs font-semibold tracking-[0.01em] text-muted">
                      Date
                    </th>
                    <th className="whitespace-nowrap px-4 py-3 text-xs font-semibold tracking-[0.01em] text-muted">
                      ID
                    </th>
                    <th className="px-4 py-3 text-xs font-semibold tracking-[0.01em] text-muted">
                      Name
                    </th>
                    <th className="whitespace-nowrap px-4 py-3 text-xs font-semibold tracking-[0.01em] text-muted">
                      Passport
                    </th>
                    <th className="px-4 py-3 text-xs font-semibold tracking-[0.01em] text-muted">
                      REF
                    </th>
                    <th className="whitespace-nowrap px-4 py-3 text-right text-xs font-semibold tracking-[0.01em] text-muted">
                      Action
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-subtle/70">
                  {listQ.isLoading && (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-sm text-muted">
                        Loading...
                      </td>
                    </tr>
                  )}
                  {!listQ.isLoading && records.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-sm text-muted">
                        No Saudi Final photos found.
                      </td>
                    </tr>
                  )}
                  {records.map((rec) => (
                    <tr
                      key={rec.id}
                      className="transition-colors duration-100 hover:bg-surface-alt/70"
                    >
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-[13px] font-medium text-muted tabular-nums">
                        {isoToShortDotDate(rec.capturedDate)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-[13px] font-medium text-ink tabular-nums">
                        {rec.recordCode || "—"}
                      </td>
                      <td className="px-4 py-3 text-sm font-semibold text-ink">
                        {rec.passengerName}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-[13px] font-semibold text-accent tabular-nums">
                        {rec.passportNoRaw}
                      </td>
                      <td className="px-4 py-3 text-sm text-muted">
                        {rec.referenceName || "—"}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        <div className="inline-flex items-center justify-end gap-2">
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => setViewing(rec)}
                          >
                            <Eye className="h-3.5 w-3.5" />
                            <span>View / Retake</span>
                          </Button>
                          <Link to={`/saudi-final/receipt/${rec.id}`} target="_blank">
                            <Button type="button" variant="secondary" size="sm">
                              <Printer className="h-3.5 w-3.5" />
                              <span>Receipt</span>
                            </Button>
                          </Link>
                          <Button
                            type="button"
                            variant="success"
                            size="sm"
                            disabled={sharingId === rec.id}
                            onClick={() => void handleSendOne(rec)}
                          >
                            <Send className="h-3.5 w-3.5" />
                            <span>Send</span>
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Mobile & Tablet Cards (< lg) — Clean Touch Targets */}
          <div className="grid gap-3 sm:grid-cols-2 lg:hidden">
            {listQ.isLoading && (
              <Card className="text-center text-sm text-muted sm:col-span-2">Loading...</Card>
            )}
            {!listQ.isLoading && records.length === 0 && (
              <Card className="text-center text-sm text-muted sm:col-span-2">
                No Saudi Final photos found.
              </Card>
            )}
            {records.map((rec) => (
              <div
                key={rec.id}
                className="space-y-3 rounded-xl border border-subtle bg-surface p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-bold text-ink">{rec.passengerName}</div>
                    <div className="mt-0.5 font-mono text-[13px] font-semibold text-accent tabular-nums">
                      {rec.passportNoRaw}
                    </div>
                  </div>
                  <Badge tone="neutral">{isoToShortDotDate(rec.capturedDate)}</Badge>
                </div>

                {(rec.recordCode || rec.referenceName) && (
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
                    {rec.recordCode && (
                      <span>
                        ID:{" "}
                        <strong className="font-mono font-semibold text-ink tabular-nums">
                          {rec.recordCode}
                        </strong>
                      </span>
                    )}
                    {rec.referenceName && (
                      <span>
                        REF: <strong className="font-semibold text-ink">{rec.referenceName}</strong>
                      </span>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-3 gap-2 pt-1">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => setViewing(rec)}
                    className="h-10 w-full px-2 text-xs"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>View</span>
                  </Button>
                  <Link
                    to={`/saudi-final/receipt/${rec.id}`}
                    target="_blank"
                    className="block"
                  >
                    <Button
                      type="button"
                      variant="secondary"
                      className="h-10 w-full px-2 text-xs"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      <span>Receipt</span>
                    </Button>
                  </Link>
                  <Button
                    type="button"
                    variant="success"
                    disabled={sharingId === rec.id}
                    onClick={() => void handleSendOne(rec)}
                    className="h-10 w-full px-2 text-xs"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>Send</span>
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ===================== TAB 2: DATE-BASED WHATSAPP SHARE ===================== */}
      {tab === "SHARE" && (
        <div className="space-y-4">
          <div className="rounded-xl border border-subtle bg-surface p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="text-xs font-bold uppercase tracking-[0.04em] text-muted">
                  Date
                </span>
                <input
                  type="date"
                  aria-label="Share Date"
                  value={shareDate}
                  onChange={(e) => setShareDate(e.target.value)}
                  className="h-[38px] min-w-[150px] flex-1 rounded-lg border border-subtle bg-surface px-3 text-sm text-ink tabular-nums outline-none transition-colors duration-150 focus:border-accent focus:ring-2 focus:ring-accent/20 sm:flex-none"
                />
                <Badge tone="info" dot={false}>
                  {shareQ.isLoading
                    ? "..."
                    : `${shareRecordsList.length} photo${shareRecordsList.length === 1 ? "" : "s"}`}
                </Badge>
              </div>

              <Button
                type="button"
                variant="success"
                disabled={sharingAll || shareRecordsList.length === 0}
                onClick={() => void handleSendAllForDate()}
                className="h-10 w-full sm:h-[38px] sm:w-auto"
              >
                <Share2 className="h-4 w-4" />
                <span>
                  {sharingAll
                    ? "Preparing..."
                    : `Share All (${shareRecordsList.length}) to WhatsApp`}
                </span>
              </Button>
            </div>
          </div>

          {shareQ.isLoading ? (
            <Card className="text-center text-sm text-muted">Loading photos...</Card>
          ) : shareRecordsList.length === 0 ? (
            <Card className="text-center text-sm text-muted">
              No Saudi Final photos found on {isoToShortDotDate(shareDate)}.
            </Card>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {shareRecordsList.map((rec) => (
                <div
                  key={rec.id}
                  className="flex flex-col overflow-hidden rounded-xl border border-subtle bg-surface shadow-[0_1px_3px_rgba(15,23,42,0.05)]"
                >
                  {/* Balanced Uncropped Studio Preview Frame (Fits Both Portrait & Landscape Cleanly on 390px Mobile) */}
                  <button
                    type="button"
                    onClick={() => setViewing(rec)}
                    className="group relative flex h-56 w-full items-center justify-center overflow-hidden bg-slate-950 p-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent"
                  >
                    <img
                      src={`/api/saudi-final/records/${rec.id}/photo?t=${encodeURIComponent(rec.updatedAt)}`}
                      alt={rec.passengerName}
                      className="h-full w-full object-contain transition-transform duration-200 group-hover:scale-[1.02]"
                    />
                  </button>

                  <div className="flex flex-1 flex-col justify-between gap-3 p-3.5">
                    <div className="min-w-0">
                      <div className="truncate text-sm font-bold text-ink">
                        {rec.passengerName}
                      </div>
                      <div className="mt-0.5 font-mono text-[13px] font-semibold text-accent tabular-nums">
                        {rec.passportNoRaw}
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="success"
                      disabled={sharingId === rec.id}
                      onClick={() => void handleSendOne(rec)}
                      className="h-10 w-full sm:h-9"
                    >
                      <Send className="h-3.5 w-3.5" />
                      <span>
                        {sharingId === rec.id ? "Preparing..." : "Share to WhatsApp"}
                      </span>
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* View / Retake Modal (Portaled & Mobile-Balanced) */}
      <Modal
        open={Boolean(viewing)}
        maxWidthClass="max-w-lg"
        title={viewing ? `${viewing.passengerName} (${viewing.passportNoRaw})` : ""}
        onClose={() => setViewing(null)}
      >
        {viewing && (
          <div className="space-y-4">
            <div className="flex items-center justify-center overflow-hidden rounded-xl border border-subtle bg-slate-950 p-2">
              <img
                src={`/api/saudi-final/records/${viewing.id}/photo?t=${encodeURIComponent(viewing.updatedAt)}`}
                alt={viewing.passengerName}
                className="max-h-[44vh] w-full object-contain sm:max-h-[50vh]"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-subtle bg-surface-alt p-3.5 text-xs">
              <div>
                <span className="text-muted">ID: </span>
                <strong className="font-mono font-semibold text-ink tabular-nums">
                  {viewing.recordCode || "—"}
                </strong>
              </div>
              <div>
                <span className="text-muted">Date: </span>
                <strong className="font-mono font-semibold text-ink tabular-nums">
                  {isoToShortDotDate(viewing.capturedDate)}
                </strong>
              </div>
              <div>
                <span className="text-muted">REF: </span>
                <strong className="font-semibold text-ink">{viewing.referenceName || "—"}</strong>
              </div>
              <div>
                <span className="text-muted">Amount: </span>
                <strong className="font-mono font-semibold text-ink tabular-nums">
                  {viewing.amountPaid !== null ? `${viewing.amountPaid} /=` : "—"}
                </strong>
              </div>
            </div>

            <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:items-center sm:justify-between">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setViewing(null)}
                className="w-full sm:w-auto"
              >
                Close
              </Button>
              <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
                <Link
                  to={`/saudi-final/receipt/${viewing.id}`}
                  target="_blank"
                  className="block"
                >
                  <Button type="button" variant="secondary" className="w-full">
                    <Printer className="h-4 w-4" />
                    <span>A5 Receipt</span>
                  </Button>
                </Link>
                <Button
                  type="button"
                  onClick={() => {
                    const targetId = viewing.id;
                    setViewing(null);
                    navigate(`/saudi-final/capture?retakeId=${targetId}`);
                  }}
                  className="w-full sm:w-auto"
                >
                  <Camera className="h-4 w-4" />
                  <span>Retake Photo</span>
                </Button>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
