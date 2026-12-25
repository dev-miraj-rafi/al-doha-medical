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
import { Alert, Button, Card, Modal } from "../components/ui/Primitives";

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
      {/* Header + Clear Total / Today + Big Take Photo Button */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3 sm:gap-4">
          <h1 className="text-3xl font-extrabold tracking-tight text-ink">Saudi Final</h1>
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-1.5 text-sm font-semibold text-blue-800">
              <span>Total:</span>
              <strong className="text-base font-extrabold text-blue-950">
                {listQ.data?.overallTotal ?? "..."}
              </strong>
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-1.5 text-sm font-semibold text-emerald-800">
              <span>Today:</span>
              <strong className="text-base font-extrabold text-emerald-950">
                {listQ.data?.todayTotal ?? "..."}
              </strong>
            </span>
          </div>
        </div>

        <Link to="/saudi-final/capture" className="w-full sm:w-auto">
          <Button className="w-full rounded-xl px-7 py-3.5 text-base font-bold shadow-sm sm:w-auto">
            <Camera className="h-5 w-5" />
            Take Photo
          </Button>
        </Link>
      </div>

      {/* 2 Clean Tabs: All Records | Share Photos */}
      <div className="flex flex-wrap gap-2 border-b border-subtle pb-3">
        <button
          type="button"
          onClick={() => {
            setTab("LIST");
            setNotice(null);
          }}
          className={`inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold transition ${
            tab === "LIST"
              ? "bg-accent text-white shadow-sm"
              : "border border-subtle bg-surface text-ink hover:bg-surface-alt"
          }`}
        >
          <List className="h-4 w-4" />
          All Records
        </button>
        <button
          type="button"
          onClick={() => {
            setTab("SHARE");
            setNotice(null);
          }}
          className={`inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold transition ${
            tab === "SHARE"
              ? "bg-emerald-600 text-white shadow-sm"
              : "border border-subtle bg-surface text-ink hover:bg-surface-alt"
          }`}
        >
          <Share2 className="h-4 w-4" />
          Share Photos
        </button>
      </div>

      {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}

      {/* ===================== TAB 1: ALL RECORDS ===================== */}
      {tab === "LIST" && (
        <div className="space-y-4">
          <Card>
            <div className="flex flex-col gap-3 md:flex-row md:items-center">
              <div className="relative min-w-0 flex-1">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-muted" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search by ID, Name, Passport, or REF..."
                  className="h-12 w-full rounded-xl border border-subtle bg-surface pl-11 pr-4 text-[15px] text-ink outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/20"
                />
              </div>

              <input
                type="date"
                aria-label="Filter by Date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="h-12 w-full rounded-xl border border-subtle bg-surface px-3.5 text-sm font-medium text-ink outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/20 md:w-44"
              />

              {hasFilters && (
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    setSearch("");
                    setDate("");
                  }}
                  className="h-12 shrink-0 rounded-xl px-4 text-sm font-semibold"
                >
                  <RotateCcw className="h-4 w-4" />
                  Reset
                </Button>
              )}
            </div>
          </Card>

          {/* Desktop List */}
          <Card className="hidden overflow-hidden p-0 lg:block">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead className="border-b-2 border-blue-200 bg-blue-50/90 text-[13px] font-extrabold uppercase tracking-wider text-[#0f3460]">
                  <tr>
                    <th className="whitespace-nowrap px-4 py-3.5">Date</th>
                    <th className="whitespace-nowrap px-4 py-3.5">ID</th>
                    <th className="px-4 py-3.5">Name</th>
                    <th className="whitespace-nowrap px-4 py-3.5">Passport</th>
                    <th className="px-4 py-3.5">REF</th>
                    <th className="whitespace-nowrap px-4 py-3.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-subtle">
                  {listQ.isLoading && (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-sm text-muted">
                        Loading...
                      </td>
                    </tr>
                  )}
                  {!listQ.isLoading && records.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-sm text-muted">
                        No Saudi Final photos found.
                      </td>
                    </tr>
                  )}
                  {records.map((rec) => (
                    <tr key={rec.id} className="transition-colors hover:bg-surface-alt/60">
                      <td className="whitespace-nowrap px-4 py-3.5 font-mono text-[13.5px] font-medium text-muted">
                        {isoToShortDotDate(rec.capturedDate)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 font-mono text-[14px] font-bold text-ink">
                        {rec.recordCode || "—"}
                      </td>
                      <td className="px-4 py-3.5 text-[14.5px] font-semibold text-ink">
                        {rec.passengerName}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 font-mono text-[15px] font-bold text-accent">
                        {rec.passportNoRaw}
                      </td>
                      <td className="px-4 py-3.5 text-[14px] text-muted">
                        {rec.referenceName || "—"}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5">
                        <div className="flex items-center justify-end gap-2">
                          <Button
                            type="button"
                            variant="secondary"
                            onClick={() => setViewing(rec)}
                            className="rounded-lg px-3.5 py-2 text-sm font-semibold"
                          >
                            <Eye className="h-4 w-4" />
                            View / Retake
                          </Button>
                          <Link to={`/saudi-final/receipt/${rec.id}`} target="_blank">
                            <Button
                              type="button"
                              variant="secondary"
                              className="rounded-lg px-3 py-2 text-sm font-semibold"
                            >
                              <Printer className="h-4 w-4" />
                              Receipt
                            </Button>
                          </Link>
                          <Button
                            type="button"
                            disabled={sharingId === rec.id}
                            onClick={() => void handleSendOne(rec)}
                            className="rounded-lg bg-emerald-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
                          >
                            <Send className="h-4 w-4" />
                            Send
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Mobile & Tablet Cards */}
          <div className="grid gap-3 sm:grid-cols-2 lg:hidden">
            {listQ.isLoading && (
              <Card className="py-6 text-center text-sm text-muted sm:col-span-2">
                Loading...
              </Card>
            )}
            {!listQ.isLoading && records.length === 0 && (
              <Card className="py-6 text-center text-sm text-muted sm:col-span-2">
                No Saudi Final photos found.
              </Card>
            )}
            {records.map((rec) => (
              <Card key={rec.id} className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate text-base font-bold text-ink">{rec.passengerName}</div>
                    <div className="font-mono text-base font-extrabold text-accent">
                      {rec.passportNoRaw}
                    </div>
                  </div>
                  <span className="shrink-0 rounded-lg bg-surface-alt px-2.5 py-1 font-mono text-xs font-semibold text-muted">
                    {isoToShortDotDate(rec.capturedDate)}
                  </span>
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
                  {rec.recordCode && (
                    <span>
                      ID: <strong className="font-mono text-ink">{rec.recordCode}</strong>
                    </span>
                  )}
                  {rec.referenceName && (
                    <span>
                      REF: <strong className="text-ink">{rec.referenceName}</strong>
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => setViewing(rec)}
                    className="flex-1 rounded-lg px-3 py-2 text-sm font-semibold"
                  >
                    <Eye className="h-4 w-4" />
                    View
                  </Button>
                  <Link
                    to={`/saudi-final/receipt/${rec.id}`}
                    target="_blank"
                    className="flex-1"
                  >
                    <Button
                      type="button"
                      variant="secondary"
                      className="w-full rounded-lg px-3 py-2 text-sm font-semibold"
                    >
                      <Printer className="h-4 w-4" />
                      Receipt
                    </Button>
                  </Link>
                  <Button
                    type="button"
                    disabled={sharingId === rec.id}
                    onClick={() => void handleSendOne(rec)}
                    className="flex-1 rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
                  >
                    <Send className="h-4 w-4" />
                    Send
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        </div>
      )}

      {/* ===================== TAB 2: DATE-BASED WHATSAPP SHARE ===================== */}
      {tab === "SHARE" && (
        <div className="space-y-4">
          <Card>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-3">
                <label className="text-sm font-bold text-ink">Select Date:</label>
                <input
                  type="date"
                  aria-label="Share Date"
                  value={shareDate}
                  onChange={(e) => setShareDate(e.target.value)}
                  className="h-11 rounded-xl border border-subtle bg-surface px-3.5 text-sm font-medium text-ink outline-none focus:border-accent"
                />
                <span className="rounded-xl border border-blue-200 bg-blue-50 px-3 py-1.5 text-sm font-bold text-blue-900">
                  {shareQ.isLoading
                    ? "..."
                    : `${shareRecordsList.length} photo(s) on ${isoToShortDotDate(shareDate)}`}
                </span>
              </div>

              <Button
                type="button"
                disabled={sharingAll || shareRecordsList.length === 0}
                onClick={() => void handleSendAllForDate()}
                className="w-full rounded-xl bg-emerald-600 px-6 py-3 text-base font-bold text-white shadow-sm hover:bg-emerald-700 sm:w-auto"
              >
                <Share2 className="h-5 w-5" />
                {sharingAll
                  ? "Preparing..."
                  : `Share All (${shareRecordsList.length}) to WhatsApp`}
              </Button>
            </div>
          </Card>

          {shareQ.isLoading ? (
            <Card className="py-10 text-center text-sm text-muted">Loading photos...</Card>
          ) : shareRecordsList.length === 0 ? (
            <Card className="py-10 text-center text-sm text-muted">
              No Saudi Final photos found on {isoToShortDotDate(shareDate)}.
            </Card>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {shareRecordsList.map((rec) => (
                <Card key={rec.id} className="overflow-hidden p-0">
                  <div className="aspect-[3/4] w-full bg-slate-900">
                    <img
                      src={`/api/saudi-final/records/${rec.id}/photo?t=${encodeURIComponent(rec.updatedAt)}`}
                      alt={rec.passengerName}
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <div className="space-y-2.5 p-3.5">
                    <div>
                      <div className="truncate text-base font-bold text-ink">
                        {rec.passengerName}
                      </div>
                      <div className="font-mono text-base font-extrabold text-accent">
                        {rec.passportNoRaw}
                      </div>
                    </div>
                    <Button
                      type="button"
                      disabled={sharingId === rec.id}
                      onClick={() => void handleSendOne(rec)}
                      className="w-full rounded-lg bg-emerald-600 py-2.5 text-sm font-bold text-white hover:bg-emerald-700"
                    >
                      <Send className="h-4 w-4" />
                      {sharingId === rec.id ? "Preparing..." : "Share to WhatsApp"}
                    </Button>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {/* View / Retake Modal */}
      <Modal
        open={Boolean(viewing)}
        title={viewing ? `${viewing.passengerName} (${viewing.passportNoRaw})` : ""}
        onClose={() => setViewing(null)}
      >
        {viewing && (
          <div className="space-y-4">
            <div className="overflow-hidden rounded-xl border border-subtle bg-slate-900">
              <img
                src={`/api/saudi-final/records/${viewing.id}/photo?t=${encodeURIComponent(viewing.updatedAt)}`}
                alt={viewing.passengerName}
                className="max-h-[60vh] w-full object-contain"
              />
            </div>

            <div className="grid grid-cols-2 gap-2 rounded-lg bg-surface-alt/70 p-3 text-xs">
              <div>
                <span className="text-muted">ID: </span>
                <strong className="font-mono text-ink">{viewing.recordCode || "—"}</strong>
              </div>
              <div>
                <span className="text-muted">Date: </span>
                <strong className="font-mono text-ink">
                  {isoToShortDotDate(viewing.capturedDate)}
                </strong>
              </div>
              <div>
                <span className="text-muted">REF: </span>
                <strong className="text-ink">{viewing.referenceName || "—"}</strong>
              </div>
              <div>
                <span className="text-muted">Amount: </span>
                <strong className="font-mono text-ink">
                  {viewing.amountPaid !== null ? `${viewing.amountPaid} /=` : "—"}
                </strong>
              </div>
            </div>

            <div className="flex flex-wrap justify-between gap-2">
              <Button type="button" variant="secondary" onClick={() => setViewing(null)}>
                Close
              </Button>
              <div className="flex flex-wrap gap-2">
                <Link to={`/saudi-final/receipt/${viewing.id}`} target="_blank">
                  <Button type="button" variant="secondary">
                    <Printer className="h-4 w-4" />
                    A5 Receipt
                  </Button>
                </Link>
                <Button
                  type="button"
                  onClick={() => {
                    const targetId = viewing.id;
                    setViewing(null);
                    navigate(`/saudi-final/capture?retakeId=${targetId}`);
                  }}
                >
                  <Camera className="h-4 w-4" />
                  Retake Photo
                </Button>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
