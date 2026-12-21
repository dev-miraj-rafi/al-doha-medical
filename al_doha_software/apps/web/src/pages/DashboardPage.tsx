import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  Database,
  Fingerprint,
  FolderCheck,
  MonitorCheck,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  X,
} from "lucide-react";
import { PERMISSIONS } from "@aldoha/shared";
import { apiFetch } from "../lib/api";
import { useAuth } from "../lib/authContext";
import { Alert, Badge, Button, Card, Input } from "../components/ui/Primitives";

const LOCAL_BRIDGE_BASE = "http://127.0.0.1:47821";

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

interface LookedUpCase {
  id: string;
  regNo: string;
  patientName: string;
  passportNo: string;
  countryName: string;
  regDate: string | null;
  fingerprintStatus: string;
  fingerprintVersionId: string | null;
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

  const [regInput, setRegInput] = useState("");
  const [lookingUp, setLookingUp] = useState(false);
  const [foundCase, setFoundCase] = useState<LookedUpCase | null>(null);
  const [checkedRegNo, setCheckedRegNo] = useState<string | null>(null);
  const [hasStagedFingerprint, setHasStagedFingerprint] = useState(false);
  const [lookupErr, setLookupErr] = useState<string | null>(null);

  const [capturing, setCapturing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState<CapturePreviewData | null>(null);
  const [captureFeedback, setCaptureFeedback] = useState<{
    tone: "success" | "danger" | "info";
    message: string;
  } | null>(null);

  const summaryQuery = useQuery({
    queryKey: ["dashboard", "summary"],
    queryFn: () => apiFetch<DashboardSummary>("/api/dashboard/summary"),
    refetchInterval: 30_000,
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
    retry: false,
  });

  const d = summaryQuery.data;
  const localBridge = localBridgeQuery.data;
  const bridgeOnline = Boolean(localBridge?.status === "ok") || d?.bridgeStatus === "ONLINE";
  const scannerConnected = localBridge?.slk20rConnected ?? Boolean(d?.slk20rConnected);

  const kpis = [
    { label: "Today's Reports", value: d ? String(d.todaysReports) : "—", accent: "text-accent" },
    { label: "This Month", value: d ? String(d.thisMonthReports) : "—", accent: "text-ink" },
    { label: "Total Reports", value: d ? String(d.totalReports) : "—", accent: "text-ink" },
    { label: "Pending", value: d ? String(d.pendingReports) : "—", accent: "text-warning" },
    { label: "Delivered", value: d ? String(d.deliveredReports) : "—", accent: "text-success" },
  ];

  async function discardPreviewIfAny(id: string | undefined) {
    if (!id) return;
    await fetch(`${LOCAL_BRIDGE_BASE}/capture-discard`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ previewId: id }),
    }).catch(() => undefined);
  }

  async function lookupCase(rawRegNo: string, preserveFeedback = false) {
    const trimmed = rawRegNo.trim();
    if (!trimmed) {
      setLookupErr("Please enter a Medical ID (e.g. F-26-2101).");
      return;
    }
    setLookingUp(true);
    setLookupErr(null);
    if (!preserveFeedback) {
      setCaptureFeedback(null);
    }
    if (preview) {
      await discardPreviewIfAny(preview.previewId);
      setPreview(null);
    }

    try {
      const res = await apiFetch<{
        found: boolean;
        regNo?: string;
        stagedFingerprint?: boolean;
        case?: LookedUpCase;
      }>(`/api/cases/lookup-by-reg-no?regNo=${encodeURIComponent(trimmed)}`);
      setHasStagedFingerprint(Boolean(res.stagedFingerprint));
      if (!res.found || !res.case) {
        setFoundCase(null);
        setCheckedRegNo((res.regNo ?? trimmed).toUpperCase());
      } else {
        setFoundCase(res.case);
        setCheckedRegNo(res.case.regNo);
      }
    } catch (err) {
      setFoundCase(null);
      setCheckedRegNo(null);
      setHasStagedFingerprint(false);
      setLookupErr(err instanceof Error ? err.message : "Failed to search Medical ID");
    } finally {
      setLookingUp(false);
    }
  }

  function handleFindSubmit(e: FormEvent) {
    e.preventDefault();
    void lookupCase(regInput);
  }

  const activeRegNo = (regInput.trim() || foundCase?.regNo || checkedRegNo || "").toUpperCase();
  const regNoMatchesFoundCase =
    Boolean(foundCase) &&
    foundCase!.regNo.trim().toUpperCase() === activeRegNo;

  async function startCapturePreview() {
    const targetRegNo = regInput.trim().toUpperCase() || foundCase?.regNo || checkedRegNo || "";
    if (targetRegNo.length < 2) {
      setLookupErr("Please enter a valid Medical ID (at least 2 characters).");
      return;
    }
    if (!/^[A-Z0-9._-]{2,60}$/.test(targetRegNo)) {
      setLookupErr("Invalid Medical ID format (use letters, numbers, -, _, .).");
      return;
    }

    setLookupErr(null);
    setCaptureFeedback(null);
    setCapturing(true);

    if (preview) {
      await discardPreviewIfAny(preview.previewId);
      setPreview(null);
    }

    try {
      const matchedExisting =
        foundCase && foundCase.regNo.trim().toUpperCase() === targetRegNo ? foundCase : null;

      const ticketRes = await apiFetch<{
        captureTicket: string;
        bridgeUrl: string;
        regNo: string;
      }>("/api/bridge/capture-tickets", {
        method: "POST",
        body: JSON.stringify(
          matchedExisting
            ? { caseId: matchedExisting.id, regNo: matchedExisting.regNo }
            : { regNo: targetRegNo }
        ),
      });

      const localRes = await fetch(`${LOCAL_BRIDGE_BASE}/capture-preview`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ captureTicket: ticketRes.captureTicket }),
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

      if (!localRes.ok || !localData.ok || !localData.previewId || !localData.previewBase64Png) {
        throw new Error(localData.error ?? "SLK20R capture failed.");
      }

      setPreview({
        previewId: localData.previewId,
        regNo: localData.regNo ?? ticketRes.regNo ?? targetRegNo,
        widthPx: localData.widthPx ?? 0,
        heightPx: localData.heightPx ?? 0,
        sizeKb: localData.sizeKb ?? 0,
        maxTargetKb: localData.maxTargetKb ?? 55,
        previewBase64Png: localData.previewBase64Png,
      });
    } catch (err) {
      setCaptureFeedback({
        tone: "danger",
        message:
          err instanceof Error
            ? `${err.message} (Check that AL Doha Bridge Service is running & SLK20R is plugged in.)`
            : "Fingerprint capture failed.",
      });
    } finally {
      setCapturing(false);
    }
  }

  async function saveCapturedFingerprint() {
    if (!preview) return;
    setSaving(true);
    setCaptureFeedback(null);
    try {
      const res = await fetch(`${LOCAL_BRIDGE_BASE}/capture-commit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ previewId: preview.previewId }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        synced?: boolean;
        staged?: boolean;
        sizeKb?: number;
        regNo?: string;
        attachmentVersionId?: string | null;
      };

      if (!res.ok || !data.ok) {
        throw new Error(data.error ?? "Failed to save fingerprint.");
      }

      const savedRegNo = data.regNo ?? preview.regNo;
      const savedSizeKb = data.sizeKb ?? preview.sizeKb;
      setPreview(null);
      setCaptureFeedback({
        tone: data.synced ? "success" : "info",
        message: data.staged
          ? `Fingerprint saved securely to storage folder (${savedSizeKb} KB) for ${savedRegNo}. It will auto-attach when the report is created.`
          : data.synced
            ? `Fingerprint saved and attached (${savedSizeKb} KB) for ${savedRegNo}.`
            : `Fingerprint saved to Bridge offline queue for ${savedRegNo}. It will sync automatically.`,
      });

      await lookupCase(savedRegNo, true);
      await qc.invalidateQueries({ queryKey: ["dashboard", "summary"] });
    } catch (err) {
      setCaptureFeedback({
        tone: "danger",
        message: err instanceof Error ? err.message : "Failed to save fingerprint.",
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleCancelPreview() {
    if (!preview) return;
    await discardPreviewIfAny(preview.previewId);
    setPreview(null);
  }

  const fingerprintDone =
    foundCase?.fingerprintStatus === "UPLOADED" || foundCase?.fingerprintStatus === "VERIFIED";

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink">Dashboard</h1>
          <p className="mt-0.5 text-sm text-muted">
            Daily report counts, live fingerprint capture, and system connection status.
          </p>
        </div>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => {
            void summaryQuery.refetch();
            void localBridgeQuery.refetch();
          }}
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </Button>
      </div>

      {/* 5 Clean Operational KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-5">
        {kpis.map((kpi) => (
          <Card key={kpi.label} className="transition-shadow hover:shadow-md">
            <div className="text-xs font-semibold uppercase tracking-wide text-muted">
              {kpi.label}
            </div>
            <div className={`mt-2 text-3xl font-bold ${kpi.accent}`}>{kpi.value}</div>
          </Card>
        ))}
      </div>

      {/* Main Content: Live Fingerprint Capture + System Health */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Live Fingerprint Capture Station */}
        <div className="lg:col-span-2">
          <Card
            title="Fingerprint Capture"
            actions={
              localBridge?.maxFingerprintKb ? (
                <Badge tone="info">Max {localBridge.maxFingerprintKb} KB PNG</Badge>
              ) : (
                <Badge tone="neutral">SLK20R Scanner</Badge>
              )
            }
          >
            {!canCapture ? (
              <Alert tone="info">Your account does not have fingerprint capture permission.</Alert>
            ) : (
              <div className="space-y-5">
                <form
                  onSubmit={handleFindSubmit}
                  className="flex flex-col gap-3 sm:flex-row sm:items-end"
                >
                  <div className="flex-1">
                    <Input
                      label="Medical ID (REG. NO)"
                      value={regInput}
                      onChange={(e) => setRegInput(e.target.value)}
                      placeholder="Enter ID (e.g. F-26-2101)"
                      autoComplete="off"
                    />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="submit"
                      variant="secondary"
                      disabled={lookingUp || capturing || saving}
                    >
                      <Search className="h-4 w-4" />
                      {lookingUp ? "Checking..." : "Check ID"}
                    </Button>
                    <Button
                      type="button"
                      disabled={capturing || saving || regInput.trim().length < 2}
                      onClick={() => void startCapturePreview()}
                    >
                      <Fingerprint className="h-4 w-4" />
                      {capturing ? "Place Finger..." : "Capture Fingerprint"}
                    </Button>
                  </div>
                </form>

                {lookupErr && <Alert tone="danger">{lookupErr}</Alert>}
                {captureFeedback && <Alert tone={captureFeedback.tone}>{captureFeedback.message}</Alert>}

                {(regNoMatchesFoundCase || checkedRegNo || preview) && (
                  <div className="space-y-5 rounded-xl border border-subtle bg-surface-alt/70 p-4 sm:p-5">
                    {/* Target ID Summary */}
                    {regNoMatchesFoundCase && foundCase ? (
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-md bg-accent px-2.5 py-0.5 font-mono text-sm font-bold text-white">
                              {foundCase.regNo}
                            </span>
                            <Badge tone="info">Existing Report</Badge>
                            <Badge tone={fingerprintDone ? "success" : "warning"}>
                              Fingerprint: {fingerprintDone ? "Done" : "Not Available"}
                            </Badge>
                          </div>
                          <div className="text-lg font-bold text-ink">{foundCase.patientName}</div>
                          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
                            <span>
                              Passport: <strong className="font-mono text-ink">{foundCase.passportNo}</strong>
                            </span>
                            <span>
                              Country: <strong className="text-ink">{foundCase.countryName}</strong>
                            </span>
                            {foundCase.regDate && (
                              <span>
                                Date: <strong className="text-ink">{foundCase.regDate}</strong>
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    ) : checkedRegNo ? (
                      <div
                        className={`rounded-lg border px-4 py-3 text-sm ${
                          hasStagedFingerprint
                            ? "border-emerald-200 bg-emerald-50/80 text-emerald-900"
                            : "border-sky-200 bg-sky-50/80 text-sky-950"
                        }`}
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-md bg-accent px-2.5 py-0.5 font-mono text-sm font-bold text-white">
                            {checkedRegNo}
                          </span>
                          <Badge tone={hasStagedFingerprint ? "success" : "info"}>
                            {hasStagedFingerprint ? "Saved in Secure Folder" : "New ID — No Report Yet"}
                          </Badge>
                        </div>
                        <p className="mt-1.5 text-xs">
                          {hasStagedFingerprint
                            ? "Fingerprint is already saved securely in the storage folder. It will auto-attach automatically when the report is created (you can recapture to replace it)."
                            : "No report created yet for this ID. Capture now to save the fingerprint securely in the storage folder — it will auto-attach when the report is created."}
                        </p>
                      </div>
                    ) : null}

                    {/* Preview Box (when freshly captured) */}
                    {preview ? (
                      <div className="space-y-4 rounded-xl border border-accent/30 bg-white p-4 text-center shadow-sm">
                        <div className="flex flex-wrap items-center justify-center gap-2 text-xs font-medium text-muted">
                          <CheckCircle2 className="h-4 w-4 text-success" />
                          <span>Preview Ready for {preview.regNo} — Verify clarity before saving</span>
                          <Badge tone="info">
                            {preview.sizeKb} KB / {preview.maxTargetKb} KB
                          </Badge>
                          <Badge tone="neutral">
                            {preview.widthPx} × {preview.heightPx} px
                          </Badge>
                        </div>

                        <div className="flex justify-center">
                          <div className="rounded-xl border border-subtle bg-white p-3 shadow-inner">
                            <img
                              src={`data:image/png;base64,${preview.previewBase64Png}`}
                              alt={`Fingerprint preview for ${preview.regNo}`}
                              className="h-60 w-44 object-contain"
                            />
                          </div>
                        </div>

                        <div className="flex flex-wrap justify-center gap-3">
                          <Button
                            type="button"
                            disabled={saving || capturing}
                            onClick={() => void saveCapturedFingerprint()}
                          >
                            <Save className="h-4 w-4" />
                            {saving ? "Saving..." : "Save Fingerprint"}
                          </Button>
                          <Button
                            type="button"
                            variant="secondary"
                            disabled={saving || capturing}
                            onClick={() => void startCapturePreview()}
                          >
                            <RotateCcw className="h-4 w-4" />
                            {capturing ? "Scanning..." : "Recapture"}
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            disabled={saving || capturing}
                            onClick={() => void handleCancelPreview()}
                          >
                            <X className="h-4 w-4" />
                            Cancel
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-col items-center gap-4 rounded-xl border border-dashed border-subtle bg-white p-5 sm:flex-row sm:justify-between">
                        <div className="flex items-center gap-4">
                          {regNoMatchesFoundCase && foundCase?.fingerprintVersionId ? (
                            <img
                              src={`/api/attachments/versions/${foundCase.fingerprintVersionId}/content?t=${foundCase.fingerprintStatus}`}
                              alt={`Saved fingerprint for ${foundCase.regNo}`}
                              className="h-20 w-16 rounded-lg border border-subtle bg-white p-1 object-contain"
                            />
                          ) : hasStagedFingerprint ? (
                            <div className="flex h-20 w-16 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-600">
                              <FolderCheck className="h-8 w-8" />
                            </div>
                          ) : (
                            <div className="flex h-20 w-16 items-center justify-center rounded-lg border border-subtle bg-surface-alt text-muted">
                              <Fingerprint className="h-8 w-8 opacity-60" />
                            </div>
                          )}
                          <div>
                            <div className="text-sm font-semibold text-ink">
                              {(regNoMatchesFoundCase && fingerprintDone) || hasStagedFingerprint
                                ? "Fingerprint already saved"
                                : "Ready to capture fingerprint"}
                            </div>
                            <p className="text-xs text-muted">
                              {capturing
                                ? "Place passenger finger firmly on the SLK20R scanner..."
                                : "Click Capture, inspect the clear preview, then click Save."}
                            </p>
                          </div>
                        </div>

                        <Button
                          type="button"
                          disabled={capturing}
                          onClick={() => void startCapturePreview()}
                          className="w-full shrink-0 sm:w-auto"
                        >
                          <Fingerprint className="h-4 w-4" />
                          {capturing
                            ? "Place Finger..."
                            : (regNoMatchesFoundCase && fingerprintDone) || hasStagedFingerprint
                              ? "Recapture Fingerprint"
                              : "Capture Fingerprint"}
                        </Button>
                      </div>
                    )}
                  </div>
                )}

                {!regNoMatchesFoundCase && !checkedRegNo && !preview && !lookupErr && (
                  <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-subtle bg-surface-alt/40 px-4 py-8 text-center">
                    <div className="flex h-12 w-12 items-center justify-center rounded-full bg-accent/10 text-accent">
                      <Fingerprint className="h-6 w-6" />
                    </div>
                    <div className="mt-3 text-sm font-semibold text-ink">
                      Enter any Medical ID to start
                    </div>
                    <p className="mt-1 max-w-sm text-xs text-muted">
                      Type a new or existing Medical ID above and click Capture Fingerprint.
                      Fingerprints for new IDs save securely in the folder and auto-attach when the report is created.
                    </p>
                  </div>
                )}
              </div>
            )}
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
    </div>
  );
}
