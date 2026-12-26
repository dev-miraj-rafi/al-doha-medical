import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Fingerprint, RotateCcw, Save } from "lucide-react";
import { PERMISSIONS } from "@aldoha/shared";
import { apiFetch } from "../lib/api";
import { useAuth } from "../lib/authContext";
import { Alert, Badge, Button, Card, Modal } from "../components/ui/Primitives";

const LOCAL_BRIDGE_BASE = "http://127.0.0.1:47821";
const VALID_REG_NO_RE = /^[A-Z0-9._-]{2,60}$/;

interface DashboardSummary {
  todaysReports: number;
  thisMonthReports: number;
  totalReports: number;
  pendingReports: number;
  deliveredReports: number;
  bridgeStatus: string;
  slk20rConnected?: boolean;
  systemHealth: {
    db: string;
  };
}

interface LocalBridgeHealth {
  status: string;
  bridgeVersion: string;
  slk20rConnected: boolean;
  maxFingerprintKb: number;
  pendingQueueCount: number;
}

interface CapturePreviewData {
  previewId: string;
  regNo: string;
  widthPx: number;
  heightPx: number;
  sizeKb: number;
  maxTargetKb: number;
  previewBase64Png: string;
}

function fmtCount(n: number | undefined): string {
  if (n === undefined || n === null) return "—";
  return Number(n).toLocaleString("en-US");
}

export function DashboardPage() {
  const { hasPermission } = useAuth();
  const qc = useQueryClient();

  const canCapture = hasPermission(PERMISSIONS.ATTACHMENT_UPLOAD);

  const [modalOpen, setModalOpen] = useState(false);
  const [regInput, setRegInput] = useState("");
  const [capturing, setCapturing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState<CapturePreviewData | null>(null);
  const [modalStatus, setModalStatus] = useState<{
    tone: "info" | "success" | "danger";
    text: string;
  } | null>(null);
  const [dashboardNotice, setDashboardNotice] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const previewIdRef = useRef<string | null>(null);
  const lastCapturedRegRef = useRef<string>("");

  previewIdRef.current = preview?.previewId ?? null;

  const summaryQuery = useQuery({
    queryKey: ["dashboard", "summary"],
    queryFn: () => apiFetch<DashboardSummary>("/api/dashboard/summary"),
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
  });

  const localBridgeQuery = useQuery({
    queryKey: ["local-bridge", "health"],
    queryFn: async (): Promise<LocalBridgeHealth | null> => {
      try {
        const res = await fetch(`${LOCAL_BRIDGE_BASE}/health`);
        if (!res.ok) return null;
        return (await res.json()) as LocalBridgeHealth;
      } catch {
        return null;
      }
    },
    refetchInterval: 15_000,
    refetchOnWindowFocus: true,
    retry: false,
  });

  const d = summaryQuery.data;
  const localBridge = localBridgeQuery.data;
  const bridgeOnline = Boolean(localBridge?.status === "ok") || d?.bridgeStatus === "ONLINE";
  const scannerConnected = localBridge?.slk20rConnected ?? Boolean(d?.slk20rConnected);

  const kpis = [
    {
      label: "Today's Reports",
      value: fmtCount(d?.todaysReports),
      topBar: "bg-[#1D6CE0]",
      labelColor: "text-[#1D6CE0]",
      valueColor: "text-[#1D6CE0]",
    },
    {
      label: "This Month",
      value: fmtCount(d?.thisMonthReports),
      topBar: "bg-accent",
      labelColor: "text-accent",
      valueColor: "text-accent",
    },
    {
      label: "Total Reports",
      value: fmtCount(d?.totalReports),
      topBar: "bg-teal",
      labelColor: "text-teal",
      valueColor: "text-teal",
    },
    {
      label: "Pending",
      value: fmtCount(d?.pendingReports),
      topBar: "bg-warning",
      labelColor: "text-warning",
      valueColor: "text-warning",
    },
    {
      label: "Delivered",
      value: fmtCount(d?.deliveredReports),
      topBar: "bg-success",
      labelColor: "text-success",
      valueColor: "text-success",
    },
  ];

  const discardPreviewIfAny = useCallback(async (id: string | null) => {
    if (!id) return;
    await fetch(`${LOCAL_BRIDGE_BASE}/capture-discard`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ previewId: id }),
    }).catch(() => undefined);
  }, []);

  const triggerBridgeCapture = useCallback(
    async (rawRegNo: string, force = false) => {
      const normalized = rawRegNo.trim().toUpperCase();
      if (!normalized) return;
      if (!VALID_REG_NO_RE.test(normalized)) {
        setModalStatus({ tone: "danger", text: "Invalid REG. NO format." });
        return;
      }
      if (!force && lastCapturedRegRef.current === normalized && (previewIdRef.current || capturing)) {
        return;
      }

      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;

      if (previewIdRef.current) {
        const oldId = previewIdRef.current;
        previewIdRef.current = null;
        setPreview(null);
        await discardPreviewIfAny(oldId);
      }

      lastCapturedRegRef.current = normalized;
      setCapturing(true);
      setModalStatus({ tone: "info", text: "Scanning..." });

      try {
        const ticketRes = await apiFetch<{
          captureTicket: string;
          regNo: string;
        }>("/api/bridge/capture-tickets", {
          method: "POST",
          body: JSON.stringify({ regNo: normalized }),
          signal: ctrl.signal,
        });

        const localRes = await fetch(`${LOCAL_BRIDGE_BASE}/capture-preview`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ captureTicket: ticketRes.captureTicket }),
          signal: ctrl.signal,
        });
        const localData = (await localRes.json()) as {
          ok?: boolean;
          error?: string;
          previewId?: string;
          regNo?: string;
          widthPx?: number;
          heightPx?: number;
          sizeKb?: number;
          maxTargetKb?: number;
          previewBase64Png?: string;
        };

        if (ctrl.signal.aborted) {
          if (localData.previewId) await discardPreviewIfAny(localData.previewId);
          return;
        }

        if (!localRes.ok || !localData.ok || !localData.previewId || !localData.previewBase64Png) {
          throw new Error(localData.error ?? "SLK20R capture failed.");
        }

        setPreview({
          previewId: localData.previewId,
          regNo: localData.regNo ?? normalized,
          widthPx: localData.widthPx ?? 0,
          heightPx: localData.heightPx ?? 0,
          sizeKb: localData.sizeKb ?? 0,
          maxTargetKb: localData.maxTargetKb ?? 55,
          previewBase64Png: localData.previewBase64Png,
        });
        setModalStatus({
          tone: "success",
          text: `Ready to Save · ${localData.sizeKb ?? 0} KB`,
        });
      } catch (err) {
        if (ctrl.signal.aborted) return;
        lastCapturedRegRef.current = "";
        setModalStatus({
          tone: "danger",
          text: err instanceof Error ? err.message : "Capture failed. Check Bridge & scanner.",
        });
      } finally {
        if (!ctrl.signal.aborted) {
          setCapturing(false);
        }
      }
    },
    [capturing, discardPreviewIfAny]
  );

  // Auto-trigger Bridge capture 700ms after user enters a valid non-blank REG. NO
  useEffect(() => {
    if (!modalOpen || saving) return;
    const trimmed = regInput.trim().toUpperCase();
    if (!trimmed) {
      abortRef.current?.abort();
      lastCapturedRegRef.current = "";
      setCapturing(false);
      setModalStatus(null);
      if (previewIdRef.current) {
        const old = previewIdRef.current;
        previewIdRef.current = null;
        setPreview(null);
        void discardPreviewIfAny(old);
      }
      return;
    }
    if (!VALID_REG_NO_RE.test(trimmed)) {
      return;
    }
    if (lastCapturedRegRef.current === trimmed) {
      return;
    }

    const timer = window.setTimeout(() => {
      void triggerBridgeCapture(trimmed, false);
    }, 700);
    return () => window.clearTimeout(timer);
  }, [modalOpen, regInput, saving, triggerBridgeCapture, discardPreviewIfAny]);

  function openCaptureModal() {
    setDashboardNotice(null);
    setRegInput("");
    setPreview(null);
    setModalStatus(null);
    setCapturing(false);
    setSaving(false);
    lastCapturedRegRef.current = "";
    setModalOpen(true);
  }

  async function closeCaptureModal() {
    abortRef.current?.abort();
    const oldId = previewIdRef.current;
    previewIdRef.current = null;
    setModalOpen(false);
    setPreview(null);
    setRegInput("");
    setModalStatus(null);
    setCapturing(false);
    setSaving(false);
    lastCapturedRegRef.current = "";
    await discardPreviewIfAny(oldId);
  }

  function handleIdSubmit(e: FormEvent) {
    e.preventDefault();
    if (!regInput.trim()) return;
    void triggerBridgeCapture(regInput, true);
  }

  async function handleSave() {
    if (!preview || saving) return;
    setSaving(true);
    setModalStatus({ tone: "info", text: "Saving..." });
    try {
      const res = await fetch(`${LOCAL_BRIDGE_BASE}/capture-commit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ previewId: preview.previewId }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        regNo?: string;
        sizeKb?: number;
      };
      if (!res.ok || !data.ok) {
        throw new Error(data.error ?? "Failed to save fingerprint.");
      }
      const savedRegNo = data.regNo ?? preview.regNo;
      const savedKb = data.sizeKb ?? preview.sizeKb;
      previewIdRef.current = null;
      setModalOpen(false);
      setPreview(null);
      setRegInput("");
      setModalStatus(null);
      lastCapturedRegRef.current = "";
      setDashboardNotice(`Saved fingerprint for ${savedRegNo} (${savedKb} KB).`);
      void qc.invalidateQueries({ queryKey: ["dashboard", "summary"] });
    } catch (err) {
      setModalStatus({
        tone: "danger",
        text: err instanceof Error ? err.message : "Failed to save fingerprint.",
      });
    } finally {
      setSaving(false);
    }
  }

  function handleRetake() {
    if (!regInput.trim() || saving) return;
    void triggerBridgeCapture(regInput, true);
  }

  const normalizedInput = regInput.trim().toUpperCase();
  const canRetake = normalizedInput.length >= 2 && VALID_REG_NO_RE.test(normalizedInput) && !saving;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-headline text-[24px] leading-8 text-ink">Dashboard</h1>
      </div>

      {/* 5 Static White KPI Cards with Distinct 4px Top Accent Bars & Tabular Numerals */}
      <section
        aria-label="Key Performance Metrics"
        className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5"
      >
        {kpis.map((kpi) => (
          <article
            key={kpi.label}
            className="flex flex-col justify-between overflow-hidden rounded-xl border border-subtle bg-surface shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
          >
            <div className={`h-1 w-full ${kpi.topBar}`} aria-hidden="true" />
            <div className="flex flex-1 flex-col justify-between gap-3 p-5">
              <h2 className={`text-xs font-semibold tracking-[0.01em] ${kpi.labelColor}`}>
                {kpi.label}
              </h2>
              <p
                className={`font-headline text-[30px] leading-9 tabular-nums ${kpi.valueColor}`}
              >
                {kpi.value}
              </p>
            </div>
          </article>
        ))}
      </section>

      {dashboardNotice && <Alert tone="success">{dashboardNotice}</Alert>}

      {/* 2-Column Grid (2/3 Left: Fingerprint Capture Station, 1/3 Right: System Health) */}
      <section
        aria-label="Biometric Capture and System Health"
        className="grid items-stretch gap-6 lg:grid-cols-3"
      >
        <div className="flex flex-col justify-between rounded-xl border border-subtle bg-surface p-6 shadow-[0_1px_2px_rgba(25,27,35,0.04)] lg:col-span-2">
          <div className="flex items-center justify-end">
            <span className="inline-flex h-6 items-center justify-center whitespace-nowrap rounded-full border border-subtle bg-surface-alt px-2.5 font-mono text-xs font-medium text-muted tabular-nums">
              {localBridge?.maxFingerprintKb
                ? `Max ${localBridge.maxFingerprintKb} KB PNG`
                : "SLK20R Scanner"}
            </span>
          </div>

          <div className="flex flex-1 flex-col items-center justify-center gap-5 py-8 text-center">
            <div
              className="flex h-20 w-20 items-center justify-center rounded-full border border-subtle bg-surface-alt text-accent"
              aria-hidden="true"
            >
              <Fingerprint className="h-9 w-9" />
            </div>
            <h2 className="font-headline text-[18px] font-normal leading-6 text-ink">
              Fingerprint Capture
            </h2>
            {!canCapture ? (
              <Alert tone="info">Your account does not have fingerprint capture permission.</Alert>
            ) : (
              <Button type="button" onClick={openCaptureModal} className="h-10 px-5">
                <Fingerprint className="h-4 w-4" />
                <span>Fingerprint Capture</span>
              </Button>
            )}
          </div>
        </div>

        {/* Right Card: System Health (Windows Service + Database ONLY) */}
        <div className="lg:col-span-1">
          <Card title="System Health" className="h-full">
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-3 rounded-xl border border-subtle bg-surface-alt p-4">
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-ink">AL Doha Windows Service</p>
                  <p
                    className={`font-mono text-xs font-medium ${
                      scannerConnected ? "text-success" : "text-warning"
                    }`}
                  >
                    Scanner: {scannerConnected ? "SLK20R Connected" : "Unplugged"}
                  </p>
                </div>
                <Badge tone={bridgeOnline ? "success" : "danger"} pulse={bridgeOnline}>
                  {bridgeOnline ? "Connected" : "Offline"}
                </Badge>
              </div>

              <div className="flex items-start justify-between gap-3 rounded-xl border border-subtle bg-surface-alt p-4">
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-ink">Database Connection</p>
                  <p className="font-mono text-xs text-muted">PostgreSQL Server</p>
                </div>
                <Badge
                  tone={d?.systemHealth.db === "connected" ? "success" : "danger"}
                  pulse={d?.systemHealth.db === "connected"}
                >
                  {d?.systemHealth.db === "connected" ? "Connected" : "Checking"}
                </Badge>
              </div>
            </div>
          </Card>
        </div>
      </section>

      {/* Standalone Auto-Capture Fingerprint Popup */}
      <Modal
        open={modalOpen}
        title="Fingerprint Capture"
        maxWidthClass="max-w-2xl"
        onClose={() => void closeCaptureModal()}
      >
        <div className="grid items-stretch gap-6 md:grid-cols-2">
          {/* Left: REG. NO Input + Status Pill + Green Save / Red Retake */}
          <form onSubmit={handleIdSubmit} className="flex flex-col justify-between gap-5">
            <div className="space-y-3.5">
              <label className="block space-y-1.5">
                <span className="block text-xs font-semibold uppercase tracking-wide text-muted">
                  REG. NO
                </span>
                <input
                  type="text"
                  value={regInput}
                  onChange={(e) => setRegInput(e.target.value.toUpperCase())}
                  placeholder="F-26-2101"
                  autoComplete="off"
                  autoFocus
                  className="h-10 w-full rounded-lg border border-subtle bg-surface-alt px-3.5 font-mono text-sm font-medium uppercase text-ink tabular-nums outline-none transition-colors duration-100 focus:border-accent focus:bg-surface focus:ring-2 focus:ring-accent/20"
                />
              </label>

              {modalStatus && (
                <div>
                  <Badge
                    tone={
                      modalStatus.tone === "success"
                        ? "success"
                        : modalStatus.tone === "danger"
                          ? "danger"
                          : "info"
                    }
                    dot
                  >
                    {modalStatus.text}
                  </Badge>
                </div>
              )}
            </div>

            <div className="flex flex-col gap-2.5 pt-2">
              <Button
                type="button"
                variant="success"
                disabled={!preview || saving || capturing}
                onClick={() => void handleSave()}
                className="h-10 w-full"
              >
                <Save className="h-4 w-4" />
                <span>{saving ? "Saving..." : "Save"}</span>
              </Button>
              <Button
                type="button"
                variant="danger"
                disabled={!canRetake}
                onClick={handleRetake}
                className="h-10 w-full"
              >
                <RotateCcw className="h-4 w-4" />
                <span>Retake</span>
              </Button>
            </div>
          </form>

          {/* Right: Crisp Preview Well */}
          <div className="flex min-h-[260px] items-center justify-center rounded-xl border border-subtle bg-surface-alt p-6">
            {preview ? (
              <div className="flex h-56 w-44 items-center justify-center rounded-lg border border-subtle bg-surface p-3 shadow-inner">
                <img
                  src={`data:image/png;base64,${preview.previewBase64Png}`}
                  alt={`Fingerprint preview for ${preview.regNo}`}
                  className="h-full w-full object-contain"
                />
              </div>
            ) : capturing ? (
              <div className="flex flex-col items-center gap-3.5 text-accent">
                <div className="scan-pulse-ring flex h-24 w-24 items-center justify-center rounded-full border-2 border-accent/40 bg-accent-soft/60">
                  <Fingerprint className="h-12 w-12" />
                </div>
                <span className="text-xs font-semibold">Place finger on scanner</span>
              </div>
            ) : (
              <div className="flex h-52 w-44 items-center justify-center rounded-lg border border-subtle bg-surface p-4 shadow-inner">
                <Fingerprint className="h-14 w-14 text-muted/35" />
              </div>
            )}
          </div>
        </div>
      </Modal>
    </div>
  );
}
