import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  Database,
  Fingerprint,
  MonitorCheck,
  RotateCcw,
  Save,
} from "lucide-react";
import { PERMISSIONS } from "@aldoha/shared";
import { apiFetch } from "../lib/api";
import { useAuth } from "../lib/authContext";
import { Alert, Badge, Button, Card, Input, Modal } from "../components/ui/Primitives";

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
      value: d ? String(d.todaysReports) : "—",
      card: "border-blue-200 bg-gradient-to-br from-blue-50 to-sky-100/80",
      labelColor: "text-blue-700",
      valueColor: "text-blue-900",
    },
    {
      label: "This Month",
      value: d ? String(d.thisMonthReports) : "—",
      card: "border-indigo-200 bg-gradient-to-br from-indigo-50 to-blue-100/70",
      labelColor: "text-indigo-700",
      valueColor: "text-indigo-900",
    },
    {
      label: "Total Reports",
      value: d ? String(d.totalReports) : "—",
      card: "border-teal-200 bg-gradient-to-br from-teal-50 to-cyan-100/70",
      labelColor: "text-teal-700",
      valueColor: "text-teal-900",
    },
    {
      label: "Pending",
      value: d ? String(d.pendingReports) : "—",
      card: "border-amber-200 bg-gradient-to-br from-amber-50 to-orange-100/80",
      labelColor: "text-amber-800",
      valueColor: "text-amber-950",
    },
    {
      label: "Delivered",
      value: d ? String(d.deliveredReports) : "—",
      card: "border-emerald-200 bg-gradient-to-br from-emerald-50 to-green-100/80",
      labelColor: "text-emerald-700",
      valueColor: "text-emerald-900",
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
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-ink">Dashboard</h1>
      </div>

      {/* 5 Distinct Color-Coded KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-5">
        {kpis.map((kpi) => (
          <div
            key={kpi.label}
            className={`rounded-xl border p-4 shadow-sm transition-shadow hover:shadow-md sm:p-5 ${kpi.card}`}
          >
            <div className={`text-xs font-bold uppercase tracking-wide ${kpi.labelColor}`}>
              {kpi.label}
            </div>
            <div className={`mt-2 text-3xl font-extrabold ${kpi.valueColor}`}>{kpi.value}</div>
          </div>
        ))}
      </div>

      {dashboardNotice && <Alert tone="success">{dashboardNotice}</Alert>}

      {/* Main Content: Standalone Fingerprint Capture Launcher + System Health */}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Card
            actions={
              localBridge?.maxFingerprintKb ? (
                <Badge tone="info">Max {localBridge.maxFingerprintKb} KB PNG</Badge>
              ) : (
                <Badge tone="neutral">SLK20R Scanner</Badge>
              )
            }
          >
            <div className="flex flex-col items-center justify-center py-8 text-center sm:py-10">
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-blue-100 text-accent shadow-sm">
                <Fingerprint className="h-9 w-9" />
              </div>
              <h2 className="mt-4 text-2xl font-extrabold tracking-tight text-ink">
                Fingerprint Capture
              </h2>
              {!canCapture ? (
                <div className="mt-4">
                  <Alert tone="info">Your account does not have fingerprint capture permission.</Alert>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={openCaptureModal}
                  className="mt-6 inline-flex items-center gap-3 rounded-xl bg-gradient-to-r from-[#1d63dc] to-[#0284c7] px-8 py-4 text-lg font-bold text-white shadow-md transition-all hover:scale-[1.01] hover:shadow-lg focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent/30"
                >
                  <Fingerprint className="h-6 w-6" />
                  Fingerprint Capture
                </button>
              )}
            </div>
          </Card>
        </div>

        {/* Minimal System Health Card (Windows Service + Database ONLY) */}
        <div className="lg:col-span-1">
          <Card title="System Health">
            <div className="space-y-4">
              <div className="rounded-xl border border-subtle bg-surface-alt/50 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent/10 text-accent">
                      <MonitorCheck className="h-5 w-5" />
                    </div>
                    <div>
                      <div className="text-sm font-semibold text-ink">AL Doha Windows Service</div>
                      <div className="text-xs text-muted">
                        Scanner: {scannerConnected ? "SLK20R Connected" : "Unplugged"}
                      </div>
                    </div>
                  </div>
                  <Badge tone={bridgeOnline ? "success" : "danger"}>
                    {bridgeOnline ? "Connected" : "Offline"}
                  </Badge>
                </div>
              </div>

              <div className="rounded-xl border border-subtle bg-surface-alt/50 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent/10 text-accent">
                      <Database className="h-5 w-5" />
                    </div>
                    <div>
                      <div className="text-sm font-semibold text-ink">Database Connection</div>
                      <div className="text-xs text-muted">PostgreSQL Server</div>
                    </div>
                  </div>
                  <Badge tone={d?.systemHealth.db === "connected" ? "success" : "danger"}>
                    {d?.systemHealth.db === "connected" ? "Connected" : "Checking"}
                  </Badge>
                </div>
              </div>
            </div>
          </Card>
        </div>
      </div>

      {/* Standalone Auto-Capture Fingerprint Popup */}
      <Modal
        open={modalOpen}
        title="Fingerprint Capture"
        maxWidthClass="max-w-3xl"
        onClose={() => void closeCaptureModal()}
      >
        <div className="grid items-stretch gap-6 md:grid-cols-2">
          {/* Left: REG. NO Input + Green Save / Red Retake */}
          <form onSubmit={handleIdSubmit} className="flex flex-col justify-between gap-5">
            <div className="space-y-3">
              <Input
                label="REG. NO"
                value={regInput}
                onChange={(e) => setRegInput(e.target.value.toUpperCase())}
                placeholder="F-26-2101"
                autoComplete="off"
                autoFocus
                className="py-3 font-mono text-lg font-semibold uppercase tracking-wide"
              />

              {modalStatus && (
                <div
                  className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium ${
                    modalStatus.tone === "success"
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                      : modalStatus.tone === "danger"
                        ? "border-red-200 bg-red-50 text-red-700"
                        : "border-blue-200 bg-blue-50 text-blue-700"
                  }`}
                >
                  {modalStatus.tone === "success" && <CheckCircle2 className="h-4 w-4 shrink-0" />}
                  <span>{modalStatus.text}</span>
                </div>
              )}
            </div>

            <div className="flex flex-col gap-3">
              <Button
                type="button"
                disabled={!preview || saving || capturing}
                onClick={() => void handleSave()}
                className="w-full rounded-xl bg-emerald-600 py-3 text-base font-bold text-white hover:bg-emerald-700"
              >
                <Save className="h-5 w-5" />
                {saving ? "Saving..." : "Save"}
              </Button>
              <Button
                type="button"
                disabled={!canRetake}
                onClick={handleRetake}
                className="w-full rounded-xl bg-red-600 py-3 text-base font-bold text-white hover:bg-red-700"
              >
                <RotateCcw className="h-5 w-5" />
                Retake
              </Button>
            </div>
          </form>

          {/* Right: Large Preview Box */}
          <div className="flex min-h-[320px] items-center justify-center rounded-xl border-2 border-dashed border-blue-200 bg-slate-50/80 p-4">
            {preview ? (
              <img
                src={`data:image/png;base64,${preview.previewBase64Png}`}
                alt={`Fingerprint preview for ${preview.regNo}`}
                className="h-72 w-56 rounded-lg border border-subtle bg-white p-2 object-contain shadow-sm"
              />
            ) : capturing ? (
              <div className="flex flex-col items-center gap-3 text-accent">
                <Fingerprint className="h-20 w-20 animate-pulse" />
                <span className="text-sm font-semibold">Place finger on scanner</span>
              </div>
            ) : (
              <Fingerprint className="h-20 w-20 text-blue-200" />
            )}
          </div>
        </div>
      </Modal>
    </div>
  );
}
