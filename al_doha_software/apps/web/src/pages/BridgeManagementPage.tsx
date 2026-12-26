import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Archive,
  Check,
  Copy,
  Cpu,
  Download,
  Fingerprint,
  FolderCog,
  FolderSync,
  Globe,
  HardDrive,
  Laptop,
  Network,
  PauseCircle,
  PlayCircle,
  Plus,
  Power,
  PowerOff,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { PERMISSIONS } from "@aldoha/shared";
import { apiFetch } from "../lib/api";
import { useAuth } from "../lib/authContext";
import { Alert, Badge, Button, Card, Input, Modal } from "../components/ui/Primitives";

const LOCAL_BRIDGE_BASE = "http://127.0.0.1:47821";

interface BridgeAlertEntry {
  level: string;
  message: string;
  createdAt: string;
}

interface BridgeRow {
  id: string;
  workstationName: string;
  hostName?: string | null;
  localIp?: string | null;
  publicIp?: string | null;
  osVersion?: string | null;
  status: "ACTIVE" | "REVOKED";
  online: boolean;
  slk20rConnected: boolean;
  lastHeartbeatAt: string | null;
  bridgeVersion?: string;
  watchedPhotoDir?: string | null;
  watchedXrayDir?: string | null;
  watchedBackupDir?: string | null;
  watcherPaused?: boolean;
  pendingScanRequestedAt?: string | null;
  pendingQueueCount?: number;
  lastProcessedFile?: string | null;
  lastProcessedAt?: string | null;
  recentAlerts?: BridgeAlertEntry[];
  lastError?: string | null;
}

interface LocalHealth {
  status: string;
  disabledByAdmin?: boolean;
  bridgeVersion: string;
  hostName?: string;
  localIp?: string | null;
  slk20rConnected: boolean;
  maxFingerprintKb?: number;
  pendingQueueCount: number;
  photoFolderActive: boolean;
  xrayFolderActive: boolean;
  watchedPhotoDir?: string | null;
  watchedXrayDir?: string | null;
  watchedBackupDir?: string | null;
  watcherPaused?: boolean;
  lastProcessedFile?: string | null;
  lastProcessedAt?: string | null;
  recentAlerts?: Array<{ id: number; level: string; message: string; createdAt: string }>;
}

function fmtRelativeTime(iso: string | null | undefined): string {
  if (!iso) return "Never";
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return new Date(iso).toLocaleString();
}

export function BridgeManagementPage() {
  const { hasPermission } = useAuth();
  const qc = useQueryClient();
  const canConfigure = hasPermission(PERMISSIONS.SYSTEM_HEALTH_CONFIGURE);

  const [feedback, setFeedback] = useState<{ tone: "success" | "danger"; message: string } | null>(
    null
  );
  const [regOpen, setRegOpen] = useState(false);
  const [installGuideOpen, setInstallGuideOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<BridgeRow | null>(null);

  const [wsName, setWsName] = useState("");
  const [photoDir, setPhotoDir] = useState("");
  const [xrayDir, setXrayDir] = useState("");
  const [backupDir, setBackupDir] = useState("");

  const [createdCreds, setCreatedCreds] = useState<{
    workstationName: string;
    rawApiToken: string;
    captureSecret: string;
    pairingCode: string;
    watchedPhotoDir: string | null;
    watchedXrayDir: string | null;
    watchedBackupDir: string | null;
  } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [editTarget, setEditTarget] = useState<BridgeRow | null>(null);
  const [editPhotoDir, setEditPhotoDir] = useState("");
  const [editXrayDir, setEditXrayDir] = useState("");
  const [editBackupDir, setEditBackupDir] = useState("");

  const listQ = useQuery({
    queryKey: ["bridge", "installations"],
    queryFn: () => apiFetch<{ items: BridgeRow[] }>("/api/bridge/installations"),
    refetchInterval: 15_000,
  });

  const installerInfoQ = useQuery({
    queryKey: ["bridge", "installer-info"],
    enabled: canConfigure,
    queryFn: () =>
      apiFetch<{
        available: boolean;
        filename: string;
        sizeBytes: number;
        updatedAt: string | null;
      }>("/api/bridge/installer/info"),
  });

  const localHealthQ = useQuery({
    queryKey: ["local-bridge", "admin-health"],
    queryFn: async (): Promise<LocalHealth | null> => {
      try {
        const res = await fetch(`${LOCAL_BRIDGE_BASE}/health`);
        if (!res.ok) return null;
        return (await res.json()) as LocalHealth;
      } catch {
        return null;
      }
    },
    refetchInterval: 10_000,
    retry: false,
  });

  const registerMut = useMutation({
    mutationFn: () =>
      apiFetch<{
        workstationName: string;
        rawApiToken: string;
        captureSecret: string;
        pairingCode: string;
        watchedPhotoDir: string | null;
        watchedXrayDir: string | null;
        watchedBackupDir: string | null;
      }>("/api/bridge/installations", {
        method: "POST",
        body: JSON.stringify({
          workstationName: wsName,
          watchedPhotoDir: photoDir || null,
          watchedXrayDir: xrayDir || null,
          watchedBackupDir: backupDir || null,
        }),
      }),
    onSuccess: (res) => {
      setFeedback({
        tone: "success",
        message: `Workstation "${res.workstationName}" registered. Copy the Pairing Code into the Bridge First-Run Setup Wizard.`,
      });
      setRegOpen(false);
      setWsName("");
      setPhotoDir("");
      setXrayDir("");
      setBackupDir("");
      setCreatedCreds(res);
      void qc.invalidateQueries({ queryKey: ["bridge", "installations"] });
    },
    onError: (e: Error) => setFeedback({ tone: "danger", message: e.message }),
  });

  const updateMut = useMutation({
    mutationFn: (payload: {
      id: string;
      status?: "ACTIVE" | "REVOKED";
      watcherPaused?: boolean;
      watchedPhotoDir?: string | null;
      watchedXrayDir?: string | null;
      watchedBackupDir?: string | null;
    }) =>
      apiFetch(`/api/bridge/installations/${payload.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          ...(payload.status !== undefined ? { status: payload.status } : {}),
          ...(payload.watcherPaused !== undefined
            ? { watcherPaused: payload.watcherPaused }
            : {}),
          ...(payload.watchedPhotoDir !== undefined
            ? { watchedPhotoDir: payload.watchedPhotoDir }
            : {}),
          ...(payload.watchedXrayDir !== undefined
            ? { watchedXrayDir: payload.watchedXrayDir }
            : {}),
          ...(payload.watchedBackupDir !== undefined
            ? { watchedBackupDir: payload.watchedBackupDir }
            : {}),
        }),
      }),
    onSuccess: () => {
      setEditTarget(null);
      setFeedback({
        tone: "success",
        message: "Workstation settings updated — synced to PC on next 15s heartbeat.",
      });
      void qc.invalidateQueries({ queryKey: ["bridge", "installations"] });
    },
    onError: (e: Error) => setFeedback({ tone: "danger", message: e.message }),
  });

  const remoteScanMut = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/api/bridge/installations/${id}/scan-now`, { method: "POST" }),
    onSuccess: () => {
      setFeedback({
        tone: "success",
        message: "Remote Scan Now queued — PC will sweep & upload within 15 seconds.",
      });
      void qc.invalidateQueries({ queryKey: ["bridge", "installations"] });
    },
    onError: (e: Error) => setFeedback({ tone: "danger", message: e.message }),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/api/bridge/installations/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      setDeleteTarget(null);
      setFeedback({ tone: "success", message: "Bridge workstation removed." });
      void qc.invalidateQueries({ queryKey: ["bridge", "installations"] });
    },
    onError: (e: Error) => {
      setDeleteTarget(null);
      setFeedback({ tone: "danger", message: e.message });
    },
  });

  async function callLocalControl(endpoint: string, label: string) {
    setFeedback(null);
    try {
      const res = await fetch(`${LOCAL_BRIDGE_BASE}${endpoint}`, { method: "POST" });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(body.error ?? `${label} failed`);
      setFeedback({ tone: "success", message: `${label} completed on this PC.` });
      await localHealthQ.refetch();
    } catch (e) {
      setFeedback({
        tone: "danger",
        message: e instanceof Error ? e.message : `${label} failed`,
      });
    }
  }

  async function copyText(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((c) => (c === key ? null : c)), 1800);
    } catch {
      setFeedback({ tone: "danger", message: "Clipboard copy blocked by browser." });
    }
  }

  function onRegisterSubmit(e: FormEvent) {
    e.preventDefault();
    registerMut.mutate();
  }

  function onEditSubmit(e: FormEvent) {
    e.preventDefault();
    if (!editTarget) return;
    updateMut.mutate({
      id: editTarget.id,
      watchedPhotoDir: editPhotoDir || null,
      watchedXrayDir: editXrayDir || null,
      watchedBackupDir: editBackupDir || null,
    });
  }

  const items = listQ.data?.items ?? [];
  const onlineCount = items.filter((b) => b.online).length;
  const slkReadyCount = items.filter((b) => b.online && b.slk20rConnected).length;
  const activeWatchersCount = items.filter(
    (b) => b.status === "ACTIVE" && b.online && !b.watcherPaused
  ).length;
  const totalQueued = items.reduce((s, b) => s + Number(b.pendingQueueCount ?? 0), 0);
  const totalAlerts = items.reduce((s, b) => s + (b.recentAlerts?.length ?? 0), 0);

  const lh = localHealthQ.data;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-[24px] leading-8 tracking-tight text-slate-100">
            Windows Bridge &amp; Folder Sync Fleet
          </h1>
          <p className="mt-1 text-[13px] text-slate-400">
            Monitor connected clinic PCs, IP addresses, SLK20R scanners, watched Photo/X-Ray &amp;
            Backup paths, and remote disable controls.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canConfigure && installerInfoQ.data?.available && (
            <a
              href="/api/bridge/installer/download"
              download={installerInfoQ.data.filename}
              className="inline-flex h-[38px] items-center justify-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3.5 text-sm font-semibold text-emerald-300 transition-colors hover:bg-emerald-500/25"
            >
              <Download className="h-4 w-4" />
              <span>
                Download Setup ({(installerInfoQ.data.sizeBytes / (1024 * 1024)).toFixed(1)} MB)
              </span>
            </a>
          )}
          <Button variant="secondary" onClick={() => setInstallGuideOpen(true)}>
            <Download className="h-4 w-4" /> Setup Steps
          </Button>
          {canConfigure && (
            <Button onClick={() => setRegOpen(true)}>
              <Plus className="h-4 w-4" /> Add Bridge PC
            </Button>
          )}
        </div>
      </div>

      {/* Top 4 Fleet KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-cyan-500/30 bg-gradient-to-br from-[#0c2638] via-[#0e1e34] to-[#0f172a] p-5 shadow-lg">
          <div className="flex items-start justify-between">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-cyan-300">
                Online PCs
              </div>
              <div className="mt-2 font-mono text-[26px] font-bold text-white tabular-nums">
                {onlineCount}
                <span className="mx-1.5 text-lg font-normal text-slate-500">/</span>
                <span className="text-cyan-200">{items.length}</span>
              </div>
            </div>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-cyan-400/25 bg-cyan-500/15 text-cyan-300">
              <Laptop className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3 border-t border-cyan-500/15 pt-2 text-[11px] text-slate-400">
            15s live telemetry sync
          </div>
        </div>

        <div className="rounded-2xl border border-emerald-500/30 bg-gradient-to-br from-[#0a2c26] via-[#0d2224] to-[#0f172a] p-5 shadow-lg">
          <div className="flex items-start justify-between">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-emerald-300">
                SLK20R Scanners
              </div>
              <div className="mt-2 font-mono text-[26px] font-bold text-white tabular-nums">
                {slkReadyCount}
              </div>
            </div>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-400/25 bg-emerald-500/15 text-emerald-300">
              <Fingerprint className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3 border-t border-emerald-500/15 pt-2 text-[11px] text-slate-400">
            USB biometric readers ready
          </div>
        </div>

        <div className="rounded-2xl border border-indigo-500/30 bg-gradient-to-br from-[#191d42] via-[#131a35] to-[#0f172a] p-5 shadow-lg">
          <div className="flex items-start justify-between">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-indigo-300">
                Active Watchers
              </div>
              <div className="mt-2 font-mono text-[26px] font-bold text-white tabular-nums">
                {activeWatchersCount}
              </div>
            </div>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-indigo-400/25 bg-indigo-500/15 text-indigo-300">
              <FolderSync className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3 border-t border-indigo-500/15 pt-2 text-[11px] text-slate-400">
            Zero-click auto-upload to VPS
          </div>
        </div>

        <div
          className={`rounded-2xl border p-5 shadow-lg ${
            totalQueued > 0 || totalAlerts > 0
              ? "border-amber-500/35 bg-gradient-to-br from-[#2d210b] via-[#1f1a18] to-[#0f172a]"
              : "border-teal-500/30 bg-gradient-to-br from-[#0b2a2f] via-[#0e1f2b] to-[#0f172a]"
          }`}
        >
          <div className="flex items-start justify-between">
            <div>
              <div
                className={`text-xs font-semibold uppercase tracking-wider ${
                  totalQueued > 0 || totalAlerts > 0 ? "text-amber-300" : "text-teal-300"
                }`}
              >
                Queue / Alerts
              </div>
              <div className="mt-2 font-mono text-[26px] font-bold text-white tabular-nums">
                {totalQueued}
                <span className="mx-1.5 text-lg font-normal text-slate-500">/</span>
                <span className="text-amber-200">{totalAlerts}</span>
              </div>
            </div>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-amber-400/25 bg-amber-500/15 text-amber-300">
              <AlertTriangle className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3 border-t border-white/10 pt-2 text-[11px] text-slate-400">
            Pending uploads / quarantined files
          </div>
        </div>
      </div>

      {feedback && (
        <Alert tone={feedback.tone}>
          <div className="flex items-center justify-between gap-4">
            <span>{feedback.message}</span>
            <button
              type="button"
              className="text-xs font-semibold underline"
              onClick={() => setFeedback(null)}
            >
              Dismiss
            </button>
          </div>
        </Alert>
      )}

      {/* Newly Registered Pairing Credentials — Simple 3-Step Flow */}
      {createdCreds && (
        <div className="rounded-2xl border border-cyan-500/40 bg-gradient-to-br from-cyan-950/50 via-slate-900 to-slate-900 p-5 shadow-xl">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="font-headline text-base text-cyan-300">
                PC Ready to Connect — {createdCreds.workstationName}
              </div>
              <p className="mt-1 text-xs text-slate-300">
                Follow these 3 simple steps on that clinic Windows PC (takes under 1 minute):
              </p>
            </div>
            <Button size="sm" variant="ghost" onClick={() => setCreatedCreds(null)}>
              Done
            </Button>
          </div>

          <div className="mt-4 grid gap-3 md:grid-cols-3">
            <div className="rounded-xl border border-slate-700/80 bg-slate-950/80 p-3.5">
              <div className="font-mono text-[11px] font-bold uppercase text-cyan-400">
                Step 1 · Download
              </div>
              <p className="mt-1 text-xs text-slate-300">
                Download &amp; extract the Bridge Setup ZIP on that PC.
              </p>
              {installerInfoQ.data?.available ? (
                <a
                  href="/api/bridge/installer/download"
                  download={installerInfoQ.data.filename}
                  className="mt-2.5 inline-flex h-8 items-center gap-1.5 rounded-lg bg-emerald-500/20 px-3 text-xs font-semibold text-emerald-300 ring-1 ring-emerald-500/40 hover:bg-emerald-500/30"
                >
                  <Download className="h-3.5 w-3.5" /> Download Setup (.zip)
                </a>
              ) : (
                <div className="mt-2 text-[11px] text-amber-300">
                  Build ZIP once with Build-BridgeInstaller.ps1
                </div>
              )}
            </div>

            <div className="rounded-xl border border-slate-700/80 bg-slate-950/80 p-3.5">
              <div className="font-mono text-[11px] font-bold uppercase text-cyan-400">
                Step 2 · Double-Click Install
              </div>
              <p className="mt-1 text-xs text-slate-300">
                Double-click <strong className="font-mono text-white">Install-Bridge.bat</strong>{" "}
                &rarr; click <strong>Yes</strong>. It installs the always-on Windows Service and
                opens the Quick Setup window.
              </p>
            </div>

            <div className="rounded-xl border border-slate-700/80 bg-slate-950/80 p-3.5">
              <div className="font-mono text-[11px] font-bold uppercase text-cyan-400">
                Step 3 · Paste Code &amp; Pick Folders
              </div>
              <p className="mt-1 text-xs text-slate-300">
                Paste the Pairing Code below and pick Photo, X-Ray, and Backup folders.
              </p>
              <Button
                size="sm"
                className="mt-2.5"
                onClick={() => void copyText("pairing", createdCreds.pairingCode)}
              >
                {copiedKey === "pairing" ? (
                  <>
                    <Check className="h-3.5 w-3.5" /> Pairing Code Copied!
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" /> Copy Pairing Code
                  </>
                )}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Registered Workstations Fleet Cards */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-300">
            Registered Bridge Workstations ({items.length})
          </h2>
          <span className="font-mono text-[11px] text-slate-500">Auto-refreshes every 15s</span>
        </div>

        {items.length === 0 && (
          <Card>
            <div className="py-8 text-center text-sm text-muted">
              No bridge workstations registered yet. Click{" "}
              <strong className="text-ink">Register Bridge PC</strong> to pair a clinic Windows
              computer.
            </div>
          </Card>
        )}

        {items.map((b) => {
          const isRevoked = b.status === "REVOKED";
          const isPaused = Boolean(b.watcherPaused);
          const alerts = b.recentAlerts ?? [];

          return (
            <div
              key={b.id}
              className={`rounded-2xl border bg-surface p-5 shadow-md transition-colors ${
                isRevoked
                  ? "border-rose-500/35 bg-rose-950/10"
                  : b.online
                    ? "border-slate-700/90 hover:border-cyan-500/40"
                    : "border-slate-800"
              }`}
            >
              {/* PC Card Header */}
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-800 pb-4">
                <div className="flex items-start gap-3">
                  <div
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${
                      isRevoked
                        ? "border-rose-500/35 bg-rose-500/15 text-rose-300"
                        : b.online
                          ? "border-cyan-500/35 bg-cyan-500/15 text-cyan-300"
                          : "border-slate-700 bg-slate-800/80 text-slate-400"
                    }`}
                  >
                    <Cpu className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-headline text-[17px] text-white">{b.workstationName}</h3>
                      <Badge dot tone={b.online ? "success" : "neutral"}>
                        {b.online ? "ONLINE" : "OFFLINE"}
                      </Badge>
                      <Badge dot tone={isRevoked ? "danger" : "info"}>
                        {isRevoked ? "DISABLED" : "ACTIVE"}
                      </Badge>
                      {!isRevoked && (
                        <Badge dot tone={isPaused ? "warning" : "success"}>
                          {isPaused ? "WATCHER PAUSED" : "WATCHING"}
                        </Badge>
                      )}
                      {b.bridgeVersion && (
                        <span className="rounded-md border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono text-[11px] text-slate-300">
                          v{b.bridgeVersion}
                        </span>
                      )}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-xs text-slate-400">
                      <span>Host: {b.hostName || "Not connected yet"}</span>
                      {b.osVersion && (
                        <>
                          <span>&middot;</span>
                          <span className="truncate max-w-[320px]">{b.osVersion}</span>
                        </>
                      )}
                      <span>&middot;</span>
                      <span>Seen: {fmtRelativeTime(b.lastHeartbeatAt)}</span>
                    </div>
                  </div>
                </div>

                {/* Remote Control Buttons */}
                {canConfigure && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {!isRevoked && (
                      <>
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={remoteScanMut.isPending}
                          onClick={() => remoteScanMut.mutate(b.id)}
                          title="Queue an immediate folder sweep & upload on next 15s heartbeat"
                        >
                          <FolderSync className="h-3.5 w-3.5" />
                          {b.pendingScanRequestedAt ? "Scan Queued" : "Scan Now"}
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={updateMut.isPending}
                          onClick={() =>
                            updateMut.mutate({ id: b.id, watcherPaused: !isPaused })
                          }
                        >
                          {isPaused ? (
                            <>
                              <PlayCircle className="h-3.5 w-3.5 text-emerald-400" /> Resume
                            </>
                          ) : (
                            <>
                              <PauseCircle className="h-3.5 w-3.5 text-amber-400" /> Pause
                            </>
                          )}
                        </Button>
                      </>
                    )}

                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setEditTarget(b);
                        setEditPhotoDir(b.watchedPhotoDir ?? "");
                        setEditXrayDir(b.watchedXrayDir ?? "");
                        setEditBackupDir(b.watchedBackupDir ?? "");
                      }}
                    >
                      <FolderCog className="h-3.5 w-3.5" /> Paths
                    </Button>

                    {isRevoked ? (
                      <Button
                        size="sm"
                        disabled={updateMut.isPending}
                        onClick={() => updateMut.mutate({ id: b.id, status: "ACTIVE" })}
                      >
                        <Power className="h-3.5 w-3.5" /> Enable PC
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="danger"
                        disabled={updateMut.isPending}
                        onClick={() => updateMut.mutate({ id: b.id, status: "REVOKED" })}
                      >
                        <PowerOff className="h-3.5 w-3.5" /> Stop / Disable
                      </Button>
                    )}

                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={`Delete ${b.workstationName}`}
                      title="Delete workstation permanently"
                      onClick={() => setDeleteTarget(b)}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-rose-400" />
                    </Button>
                  </div>
                )}
              </div>

              {/* Network & Hardware Telemetry Grid */}
              <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-5">
                <div className="rounded-xl border border-slate-800 bg-slate-900/70 px-3.5 py-2.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    <Network className="h-3.5 w-3.5 text-cyan-400" /> LAN IP
                  </div>
                  <div className="mt-1 font-mono text-xs font-semibold text-slate-100">
                    {b.localIp ?? "—"}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-800 bg-slate-900/70 px-3.5 py-2.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    <Globe className="h-3.5 w-3.5 text-indigo-400" /> Public / Client IP
                  </div>
                  <div className="mt-1 font-mono text-xs font-semibold text-slate-100">
                    {b.publicIp ?? "—"}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-800 bg-slate-900/70 px-3.5 py-2.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    <Fingerprint className="h-3.5 w-3.5 text-emerald-400" /> SLK20R Reader
                  </div>
                  <div className="mt-1">
                    <Badge dot tone={b.slk20rConnected ? "success" : "neutral"}>
                      {b.slk20rConnected ? "Connected" : "Unplugged"}
                    </Badge>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-800 bg-slate-900/70 px-3.5 py-2.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    <HardDrive className="h-3.5 w-3.5 text-amber-400" /> Pending Queue
                  </div>
                  <div className="mt-1 font-mono text-sm font-bold text-slate-100 tabular-nums">
                    {b.pendingQueueCount ?? 0} files
                  </div>
                </div>

                <div className="col-span-2 rounded-xl border border-slate-800 bg-slate-900/70 px-3.5 py-2.5 lg:col-span-1">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Last Synced File
                  </div>
                  <div
                    className="mt-1 truncate font-mono text-xs text-cyan-200"
                    title={b.lastProcessedFile ?? "None yet"}
                  >
                    {b.lastProcessedFile ?? "None yet"}
                  </div>
                </div>
              </div>

              {/* 3 Controlled Folder Paths */}
              {canConfigure && (
                <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-3">
                  <div className="rounded-xl border border-slate-800/90 bg-surface-alt/60 px-3.5 py-2.5">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-cyan-300/90">
                      1. Photo Watched Folder
                    </div>
                    <div className="mt-1 truncate font-mono text-xs text-slate-200" title={b.watchedPhotoDir ?? ""}>
                      {b.watchedPhotoDir ?? "Not configured"}
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-800/90 bg-surface-alt/60 px-3.5 py-2.5">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-indigo-300/90">
                      2. X-Ray Watched Folder
                    </div>
                    <div className="mt-1 truncate font-mono text-xs text-slate-200" title={b.watchedXrayDir ?? ""}>
                      {b.watchedXrayDir ?? "Not configured"}
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-800/90 bg-surface-alt/60 px-3.5 py-2.5">
                    <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-300/90">
                      <Archive className="h-3 w-3" /> 3. Backup Root (Photos\ &amp; XRays\)
                    </div>
                    <div className="mt-1 truncate font-mono text-xs text-slate-200" title={b.watchedBackupDir ?? ""}>
                      {b.watchedBackupDir ?? "Not configured (stays in watched folder)"}
                    </div>
                  </div>
                </div>
              )}

              {/* Last Error / Recent Alerts */}
              {(b.lastError || alerts.length > 0) && (
                <div className="mt-3 rounded-xl border border-amber-500/25 bg-amber-950/15 p-3 text-xs">
                  {b.lastError && (
                    <div className="mb-1.5 font-mono text-[11px] text-rose-300">
                      <strong>Last Error:</strong> {b.lastError}
                    </div>
                  )}
                  {alerts.length > 0 && (
                    <div className="space-y-1">
                      <div className="font-semibold text-amber-300">
                        Recent Watcher Alerts ({alerts.length})
                      </div>
                      {alerts.slice(0, 4).map((a, idx) => (
                        <div
                          key={`${a.createdAt}-${idx}`}
                          className="flex flex-wrap justify-between gap-2 font-mono text-[11px] text-slate-300"
                        >
                          <span>
                            <strong className="text-amber-300">[{a.level}]</strong> {a.message}
                          </span>
                          <span className="text-slate-500 tabular-nums">
                            {new Date(a.createdAt).toLocaleString()}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Local PC Service Direct Controls (When Browsing From a Bridge PC) */}
      <Card
        title="This PC Local Bridge Service (127.0.0.1:47821)"
        actions={
          lh ? (
            <Badge
              dot
              tone={lh.disabledByAdmin ? "danger" : lh.watcherPaused ? "warning" : "success"}
            >
              {lh.disabledByAdmin ? "DISABLED BY ADMIN" : lh.watcherPaused ? "PAUSED" : "RUNNING"}
            </Badge>
          ) : (
            <Badge tone="neutral">NOT INSTALLED ON THIS PC</Badge>
          )
        }
      >
        {lh ? (
          <div className="flex flex-wrap items-center justify-between gap-4 text-xs">
            <div className="space-y-1 text-slate-300">
              <div>
                Service <span className="font-mono text-cyan-300">v{lh.bridgeVersion}</span>{" "}
                &middot; Host <span className="font-mono">{lh.hostName ?? "Local"}</span> &middot;
                LAN IP <span className="font-mono">{lh.localIp ?? "—"}</span> &middot; Queue:{" "}
                <span className="font-mono font-semibold">{lh.pendingQueueCount}</span>
              </div>
              <div className="text-slate-400">
                Strict rules active: <span className="font-mono text-slate-200">&lt;REG_NO&gt;.ext</span>{" "}
                only, per-file concurrency dedup lock, local compression (Photo 600&times;720, X-Ray
                1600&times;1600, FP &le; {lh.maxFingerprintKb ?? 55} KB), auto-move to Backup{" "}
                <span className="font-mono text-emerald-300">Photos\</span> &amp;{" "}
                <span className="font-mono text-emerald-300">XRays\</span> after VPS confirmation.
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                disabled={lh.disabledByAdmin}
                onClick={() => void callLocalControl("/watcher/scan-now", "Scan Folders Now")}
              >
                <FolderSync className="h-3.5 w-3.5" /> Scan Now
              </Button>
              {lh.watcherPaused ? (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={lh.disabledByAdmin}
                  onClick={() => void callLocalControl("/watcher/resume", "Resume Watcher")}
                >
                  <PlayCircle className="h-3.5 w-3.5" /> Resume
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={lh.disabledByAdmin}
                  onClick={() => void callLocalControl("/watcher/pause", "Pause Watcher")}
                >
                  <PauseCircle className="h-3.5 w-3.5" /> Pause
                </Button>
              )}
              <Button
                size="sm"
                variant="secondary"
                disabled={lh.disabledByAdmin}
                onClick={() => void callLocalControl("/retry-sync", "Retry Outbox Queue")}
              >
                <RefreshCw className="h-3.5 w-3.5" /> Retry Queue
              </Button>
            </div>
          </div>
        ) : (
          <div className="text-xs text-slate-400">
            No local AL Doha Bridge service detected on this browser&apos;s PC (
            <span className="font-mono">127.0.0.1:47821</span>). Remote controls on every registered
            PC card above work from any browser anywhere.
          </div>
        )}
      </Card>

      {/* Simple 1-Field Add Bridge PC Modal */}
      <Modal
        open={regOpen}
        title="Add Bridge PC"
        onClose={() => setRegOpen(false)}
      >
        <form onSubmit={onRegisterSubmit} className="space-y-4">
          <Input
            label="PC Name *"
            placeholder="e.g. Reception-PC-1 or IT-PC-2"
            value={wsName}
            onChange={(e) => setWsName(e.target.value)}
            required
          />
          <p className="text-xs leading-relaxed text-slate-400">
            That&apos;s all you need here. You&apos;ll get a one-click{" "}
            <strong className="text-slate-200">Pairing Code</strong> and download button — then pick
            the Photo, X-Ray, and Backup folders right on that PC using normal Windows Browse
            buttons.
          </p>
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="secondary" onClick={() => setRegOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={registerMut.isPending}>
              {registerMut.isPending ? "Creating..." : "Create & Get Pairing Code"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Edit Watched & Backup Folders Modal */}
      <Modal
        open={Boolean(editTarget)}
        title={`Remote Folder Paths — ${editTarget?.workstationName ?? ""}`}
        onClose={() => setEditTarget(null)}
      >
        <form onSubmit={onEditSubmit} className="space-y-4">
          <Input
            label="1. Photo Watched Folder"
            placeholder="e.g. D:\AlDoha_Scans\Photos"
            value={editPhotoDir}
            onChange={(e) => setEditPhotoDir(e.target.value)}
          />
          <Input
            label="2. X-Ray Watched Folder"
            placeholder="e.g. D:\AlDoha_Scans\XRays"
            value={editXrayDir}
            onChange={(e) => setEditXrayDir(e.target.value)}
          />
          <Input
            label="3. Local Backup Root (auto-creates Photos\ & XRays\)"
            placeholder="e.g. D:\AlDoha_Backup"
            value={editBackupDir}
            onChange={(e) => setEditBackupDir(e.target.value)}
          />
          <p className="text-xs text-slate-400">
            All 3 paths must be separate (not identical or nested). Changes apply automatically on
            the PC within 15 seconds without restarting Windows.
          </p>
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="secondary" onClick={() => setEditTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={updateMut.isPending}>
              {updateMut.isPending ? "Saving..." : "Push Paths to PC"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete Bridge PC Confirmation Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        title="Delete Bridge Workstation"
        onClose={() => setDeleteTarget(null)}
      >
        {deleteTarget && (
          <div className="space-y-4">
            <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-3.5 text-sm text-rose-200">
              Remove <span className="font-semibold text-white">{deleteTarget.workstationName}</span>{" "}
              from Admin Control?
            </div>
            <p className="text-xs text-slate-400">
              This revokes its token immediately. All previously uploaded photos, X-rays, and
              fingerprints remain safely stored on the VPS.
            </p>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setDeleteTarget(null)}>
                Cancel
              </Button>
              <Button
                type="button"
                variant="danger"
                disabled={deleteMut.isPending}
                onClick={() => deleteMut.mutate(deleteTarget.id)}
              >
                <Trash2 className="h-3.5 w-3.5" />
                {deleteMut.isPending ? "Deleting..." : "Delete PC"}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Always-On Windows Install Guide Modal */}
      <Modal
        open={installGuideOpen}
        title="Install AL Doha Bridge (Always-On Background Service)"
        onClose={() => setInstallGuideOpen(false)}
      >
        <div className="space-y-4 text-xs leading-relaxed text-slate-300">
          <div className="rounded-xl border border-cyan-500/30 bg-cyan-500/10 p-3.5 text-cyan-200">
            <strong>Zero VPS Bottleneck:</strong> All photo/X-ray/fingerprint compression happens
            locally on the clinic Windows PC. Heartbeats use ~300 bytes every 15 seconds.
          </div>

          <ol className="list-decimal space-y-2.5 pl-4">
            <li>
              Click <strong className="text-white">Add Bridge PC</strong>, enter the PC name (e.g.{" "}
              <span className="font-mono text-cyan-300">Reception-PC-1</span>), and copy the{" "}
              <strong className="text-cyan-300">Pairing Code</strong>.
            </li>
            <li>
              Click <strong className="text-emerald-300">Download Setup (.zip)</strong> and extract
              the ZIP on that clinic Windows 11 PC.
            </li>
            <li>
              Double-click <strong className="font-mono text-white">Install-Bridge.bat</strong> and
              click <strong>Yes</strong> on the Windows Administrator prompt. It automatically
              installs <strong className="text-white">AL Doha Bridge</strong> as an always-on
              background Windows Service (auto-starts on every reboot + auto-restarts on crash) and
              adds the System Tray app to Windows Startup.
            </li>
            <li>
              The <strong className="text-white">Quick Setup</strong> window opens automatically:
              paste the <strong className="text-cyan-300">Pairing Code</strong>, click{" "}
              <strong>Browse...</strong> to pick your{" "}
              <strong className="text-white">Photo</strong>,{" "}
              <strong className="text-white">X-Ray</strong>, and{" "}
              <strong className="text-white">Backup Root</strong> folders (auto-creates{" "}
              <span className="font-mono text-emerald-300">Photos\</span> &amp;{" "}
              <span className="font-mono text-emerald-300">XRays\</span>), and click{" "}
              <strong className="text-cyan-300">Save &amp; Start</strong>.
            </li>
          </ol>

          <div className="flex justify-end pt-1">
            <Button variant="secondary" onClick={() => setInstallGuideOpen(false)}>
              Close
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
