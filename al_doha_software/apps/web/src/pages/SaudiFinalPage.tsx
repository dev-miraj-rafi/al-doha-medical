import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Camera,
  Eye,
  RotateCcw,
  Search,
  Send,
  Share2,
} from "lucide-react";
import { apiFetch } from "../lib/api";
import { Alert, Button, Card, Modal } from "../components/ui/Primitives";

interface SaudiFinalItem {
  id: string;
  passengerName: string;
  passportNoRaw: string;
  passportNoNorm: string;
  capturedAt: string;
  capturedDate: string;
  updatedAt: string;
  shareFilename: string;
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

  const [search, setSearch] = useState("");
  const [date, setDate] = useState("");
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
      return apiFetch<{ records: SaudiFinalItem[] }>(
        `/api/saudi-final/records?${p.toString()}`
      );
    },
  });

  const records = listQ.data?.records ?? [];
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
    if (!date || records.length === 0) return;
    setSharingAll(true);
    try {
      const captionLines = records.map(
        (r, i) => `${i + 1}. ${r.passengerName} - ${r.passportNoRaw}`
      );
      await shareRecords(
        records,
        `Saudi Final (${date})`,
        `Saudi Final (${date})\n${captionLines.join("\n")}`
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
    <div className="space-y-4">
      {/* Header + Big Take Photo Button */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h1 className="text-xl font-bold text-ink">Saudi Final</h1>
          <span className="rounded-full border border-subtle bg-surface px-2.5 py-0.5 text-xs font-semibold text-muted">
            {listQ.data ? `${records.length} photo(s)` : "..."}
          </span>
        </div>

        <Link to="/saudi-final/capture" className="w-full sm:w-auto">
          <Button className="w-full py-3 text-base sm:w-auto sm:px-7">
            <Camera className="h-5 w-5" />
            Take Photo
          </Button>
        </Link>
      </div>

      {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}

      {/* Single-line Filter Bar: Search, Specific Date, Send All */}
      <Card>
        <div className="flex flex-col gap-3 md:flex-row md:items-center">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by Name or Passport..."
              className="w-full rounded-lg border border-subtle bg-surface py-2 pl-9 pr-3 text-sm text-ink outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/20"
            />
          </div>

          <input
            type="date"
            aria-label="Filter by Date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="w-full rounded-lg border border-subtle bg-surface px-3 py-2 text-sm text-ink outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/20 md:w-44"
          />

          {hasFilters && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                setSearch("");
                setDate("");
              }}
              className="shrink-0"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </Button>
          )}

          {date && records.length > 0 && (
            <Button
              type="button"
              size="sm"
              disabled={sharingAll}
              onClick={() => void handleSendAllForDate()}
              className="shrink-0 bg-emerald-600 text-white hover:bg-emerald-700"
            >
              <Share2 className="h-4 w-4" />
              {sharingAll ? "Preparing..." : `Send All (${records.length})`}
            </Button>
          )}
        </div>
      </Card>

      {/* Desktop List: Name, Passport, Action */}
      <Card className="hidden overflow-hidden p-0 md:block">
        <table className="w-full border-collapse text-left text-sm">
          <thead className="border-b border-subtle bg-surface-alt text-xs font-semibold uppercase tracking-wide text-muted">
            <tr>
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3">Passport</th>
              <th className="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-subtle">
            {listQ.isLoading && (
              <tr>
                <td colSpan={3} className="px-4 py-8 text-center text-sm text-muted">
                  Loading...
                </td>
              </tr>
            )}
            {!listQ.isLoading && records.length === 0 && (
              <tr>
                <td colSpan={3} className="px-4 py-8 text-center text-sm text-muted">
                  No Saudi Final photos found.
                </td>
              </tr>
            )}
            {records.map((rec) => (
              <tr key={rec.id} className="transition-colors hover:bg-surface-alt/60">
                <td className="px-4 py-3 font-medium text-ink">{rec.passengerName}</td>
                <td className="px-4 py-3 font-mono font-semibold text-accent">
                  {rec.passportNoRaw}
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center justify-end gap-2">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => setViewing(rec)}
                    >
                      <Eye className="h-3.5 w-3.5" />
                      View / Retake
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      disabled={sharingId === rec.id}
                      onClick={() => void handleSendOne(rec)}
                      className="bg-emerald-600 text-white hover:bg-emerald-700"
                    >
                      <Send className="h-3.5 w-3.5" />
                      {sharingId === rec.id ? "..." : "Send"}
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      {/* Mobile Cards */}
      <div className="space-y-3 md:hidden">
        {listQ.isLoading && (
          <Card className="py-6 text-center text-sm text-muted">Loading...</Card>
        )}
        {!listQ.isLoading && records.length === 0 && (
          <Card className="py-6 text-center text-sm text-muted">
            No Saudi Final photos found.
          </Card>
        )}
        {records.map((rec) => (
          <Card key={rec.id} className="space-y-3">
            <div>
              <div className="text-base font-semibold text-ink">{rec.passengerName}</div>
              <div className="font-mono text-sm font-semibold text-accent">
                {rec.passportNoRaw}
              </div>
            </div>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="flex-1"
                onClick={() => setViewing(rec)}
              >
                <Eye className="h-3.5 w-3.5" />
                View / Retake
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={sharingId === rec.id}
                onClick={() => void handleSendOne(rec)}
                className="flex-1 bg-emerald-600 text-white hover:bg-emerald-700"
              >
                <Send className="h-3.5 w-3.5" />
                {sharingId === rec.id ? "..." : "Send"}
              </Button>
            </div>
          </Card>
        ))}
      </div>

      {/* View / Retake Modal */}
      <Modal
        open={Boolean(viewing)}
        title={viewing ? viewing.passengerName : ""}
        onClose={() => setViewing(null)}
      >
        {viewing && (
          <div className="space-y-4">
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted">Passport</span>
              <span className="font-mono font-bold text-accent">
                {viewing.passportNoRaw}
              </span>
            </div>

            <div className="overflow-hidden rounded-xl border border-subtle bg-slate-950">
              <img
                src={`/api/saudi-final/records/${viewing.id}/photo?t=${encodeURIComponent(viewing.updatedAt)}`}
                alt={viewing.passengerName}
                className="mx-auto max-h-[60vh] w-full object-contain"
              />
            </div>

            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setViewing(null)}>
                Close
              </Button>
              <Button
                type="button"
                onClick={() => navigate(`/saudi-final/capture?retakeId=${viewing.id}`)}
              >
                <Camera className="h-4 w-4" />
                Retake Photo
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
