import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  AlertTriangle,
  Archive,
  CheckCircle2,
  Cpu,
  Database,
  HardDrive,
  Lock,
  Play,
  Server,
  ShieldAlert,
  ShieldOff,
  Unlock,
  Users,
} from "lucide-react";
import { Alert, Badge, Button, Card } from "../components/ui/Primitives";
import { apiFetch } from "../lib/api";

function fmtBytes(bytes: number | undefined | null): string {
  const b = Number(bytes ?? 0);
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  if (b < 1024 * 1024 * 1024) return `${(b / (1024 * 1024)).toFixed(2)} MB`;
  return `${(b / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function fmtUptime(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (h === 0) return `${m}m`;
  return `${h}h ${m}m`;
}

function eventTone(eventType: string): "danger" | "warning" | "success" | "info" | "neutral" {
  if (
    eventType.includes("FAILED") ||
    eventType.includes("LOCKED") ||
    eventType.includes("DELETED") ||
    eventType.includes("REVOKED") ||
    eventType.includes("DISABLED")
  ) {
    return "danger";
  }
  if (eventType.includes("PASSWORD") || eventType.includes("RESET") || eventType.includes("PURGED")) {
    return "warning";
  }
  if (eventType.includes("CREATED") || eventType.includes("BACKUP") || eventType.includes("UNLOCKED")) {
    return "success";
  }
  return "info";
}

// ============================================================
// 1. ADMIN OVERVIEW (HEALTH, ACTIVE SESSIONS & LOCKOUTS)
// ============================================================

interface AdminOverviewResponse {
  runtime: {
    apiUptimeSeconds: number;
    memoryRssMb: number;
    memoryHeapUsedMb: number;
    nodeVersion: string;
    dbSizeBytes: number;
  };
  counts: {
    activeUsers: number;
    disabledUsers: number;
    lockedUsers: number;
    activeSessions: number;
    pendingPasswordResets: number;
    recentErrors24h: number;
    bridgeOnline: number;
    bridgeTotal: number;
    pendingBridgeQueue: number;
  };
  lockedAccounts: Array<{
    id: string;
    username: string;
    fullName: string;
    roleName: string;
    failedLoginCount: number;
    lockedUntil: string;
  }>;
  recentSecurityEvents: Array<{
    id: string;
    eventType: string;
    actorUsername: string | null;
    actorRole: string;
    ipAddress: string | null;
    createdAt: string;
  }>;
}

interface AdminSessionItem {
  id: string;
  username: string;
  fullName: string;
  roleName: string;
  ipAddress: string | null;
  lastSeenAt: string;
  isCurrent: boolean;
}

export function AdminOverviewPage() {
  const qc = useQueryClient();
  const [feedback, setFeedback] = useState<{ tone: "success" | "danger"; message: string } | null>(
    null
  );

  const overviewQ = useQuery({
    queryKey: ["admin", "overview"],
    queryFn: () => apiFetch<AdminOverviewResponse>("/api/admin/overview"),
  });

  const sessionsQ = useQuery({
    queryKey: ["admin", "sessions"],
    queryFn: () => apiFetch<{ items: AdminSessionItem[] }>("/api/admin/sessions"),
  });

  const revokeSessionMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/admin/sessions/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      setFeedback({ tone: "success", message: "User session revoked and logged." });
      void qc.invalidateQueries({ queryKey: ["admin"] });
    },
    onError: (err: Error) => setFeedback({ tone: "danger", message: err.message }),
  });

  const unlockUserMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/admin/users/${id}/unlock`, { method: "POST" }),
    onSuccess: () => {
      setFeedback({ tone: "success", message: "Locked account cleared." });
      void qc.invalidateQueries({ queryKey: ["admin"] });
    },
    onError: (err: Error) => setFeedback({ tone: "danger", message: err.message }),
  });

  const o = overviewQ.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-headline text-[24px] leading-8 tracking-tight text-slate-100">
            System Health &amp; Security Events
          </h1>
          <p className="mt-1 text-[13px] text-slate-400">
            Live VPS runtime telemetry, active session control, account lockouts, and security audit
            feed.
          </p>
        </div>
        {o && (
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 font-mono text-xs text-emerald-300">
            <span className="h-2 w-2 rounded-full bg-emerald-400" />
            <span>API {o.runtime.nodeVersion} &middot; Up {fmtUptime(o.runtime.apiUptimeSeconds)}</span>
          </div>
        )}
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

      {o && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className="relative overflow-hidden rounded-2xl border border-cyan-500/30 bg-gradient-to-br from-[#0c2638] via-[#0e1e34] to-[#0f172a] p-5 shadow-lg">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-cyan-300/90">
                  Node RSS Memory
                </div>
                <div className="mt-2 font-mono text-[28px] font-bold leading-none text-white tabular-nums">
                  {o.runtime.memoryRssMb} <span className="text-sm font-semibold text-cyan-300">MB</span>
                </div>
              </div>
              <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-cyan-400/25 bg-cyan-500/15 text-cyan-300">
                <Server className="h-5 w-5" />
              </div>
            </div>
            <div className="mt-3.5 flex items-center justify-between border-t border-cyan-500/15 pt-2.5 font-mono text-[11px] text-slate-300 tabular-nums">
              <span>Heap: {o.runtime.memoryHeapUsedMb} MB</span>
              <span>DB: {fmtBytes(o.runtime.dbSizeBytes)}</span>
            </div>
          </div>

          <div className="relative overflow-hidden rounded-2xl border border-indigo-500/30 bg-gradient-to-br from-[#191d42] via-[#131a35] to-[#0f172a] p-5 shadow-lg">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-indigo-300/90">
                  Active Sessions / Users
                </div>
                <div className="mt-2 font-mono text-[28px] font-bold leading-none text-white tabular-nums">
                  {o.counts.activeSessions}
                  <span className="mx-1.5 text-lg font-normal text-slate-500">/</span>
                  <span className="text-indigo-200">{o.counts.activeUsers}</span>
                </div>
              </div>
              <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-indigo-400/25 bg-indigo-500/15 text-indigo-300">
                <Users className="h-5 w-5" />
              </div>
            </div>
            <div className="mt-3.5 flex items-center justify-between border-t border-indigo-500/15 pt-2.5 font-mono text-[11px] text-slate-300 tabular-nums">
              <span>Resets: {o.counts.pendingPasswordResets}</span>
              <span className={o.counts.lockedUsers > 0 ? "text-rose-300 font-semibold" : ""}>
                Locked: {o.counts.lockedUsers}
              </span>
            </div>
          </div>

          <div className="relative overflow-hidden rounded-2xl border border-emerald-500/30 bg-gradient-to-br from-[#0a2c26] via-[#0d2224] to-[#0f172a] p-5 shadow-lg">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-emerald-300/90">
                  Bridge Workstations
                </div>
                <div className="mt-2 font-mono text-[28px] font-bold leading-none text-white tabular-nums">
                  {o.counts.bridgeOnline}
                  <span className="mx-1.5 text-lg font-normal text-slate-500">/</span>
                  <span className="text-emerald-200">{o.counts.bridgeTotal}</span>
                </div>
              </div>
              <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-emerald-400/25 bg-emerald-500/15 text-emerald-300">
                <Cpu className="h-5 w-5" />
              </div>
            </div>
            <div className="mt-3.5 flex items-center justify-between border-t border-emerald-500/15 pt-2.5 font-mono text-[11px] text-slate-300 tabular-nums">
              <span>Status: {o.counts.bridgeOnline > 0 ? "ONLINE" : "IDLE"}</span>
              <span>Queue: {o.counts.pendingBridgeQueue}</span>
            </div>
          </div>

          <div
            className={`relative overflow-hidden rounded-2xl border p-5 shadow-lg ${
              o.counts.recentErrors24h > 0
                ? "border-rose-500/35 bg-gradient-to-br from-[#35111b] via-[#221220] to-[#0f172a]"
                : "border-teal-500/30 bg-gradient-to-br from-[#0b2a2f] via-[#0e1f2b] to-[#0f172a]"
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div
                  className={`text-xs font-semibold uppercase tracking-wider ${
                    o.counts.recentErrors24h > 0 ? "text-rose-300" : "text-teal-300"
                  }`}
                >
                  Errors (24h)
                </div>
                <div className="mt-2 font-mono text-[28px] font-bold leading-none text-white tabular-nums">
                  {o.counts.recentErrors24h}
                </div>
              </div>
              <div
                className={`flex h-10 w-10 items-center justify-center rounded-xl border ${
                  o.counts.recentErrors24h > 0
                    ? "border-rose-400/25 bg-rose-500/15 text-rose-300"
                    : "border-teal-400/25 bg-teal-500/15 text-teal-300"
                }`}
              >
                {o.counts.recentErrors24h > 0 ? (
                  <ShieldAlert className="h-5 w-5" />
                ) : (
                  <Activity className="h-5 w-5" />
                )}
              </div>
            </div>
            <div className="mt-3.5 border-t border-white/10 pt-2.5 font-mono text-[11px] text-slate-300">
              {o.counts.recentErrors24h === 0 ? "All services nominal" : "Inspect Application Errors"}
            </div>
          </div>
        </div>
      )}

      {(o?.lockedAccounts ?? []).length > 0 && (
        <Card
          title="Locked User Accounts"
          actions={
            <Badge dot tone="danger">
              {o!.lockedAccounts.length} Locked
            </Badge>
          }
          noPadding
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-subtle bg-surface-alt font-semibold uppercase tracking-wider text-muted">
                <tr>
                  <th className="px-4 py-3">Username</th>
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Failed Attempts</th>
                  <th className="px-4 py-3">Locked Until</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-subtle/70">
                {o!.lockedAccounts.map((u) => (
                  <tr key={u.id} className="hover:bg-surface-alt/50">
                    <td className="px-4 py-3 font-mono font-semibold text-rose-300">
                      <span className="inline-flex items-center gap-1.5">
                        <Lock className="h-3.5 w-3.5" />
                        {u.username}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-ink">{u.fullName}</td>
                    <td className="px-4 py-3 font-mono tabular-nums">{u.failedLoginCount}</td>
                    <td className="px-4 py-3 font-mono text-muted tabular-nums">
                      {new Date(u.lockedUntil).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={unlockUserMut.isPending}
                        onClick={() => unlockUserMut.mutate(u.id)}
                      >
                        <Unlock className="h-3.5 w-3.5" /> Unlock
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <Card
          title="Active Authenticated Sessions"
          actions={
            <Badge tone="info">{(sessionsQ.data?.items ?? []).length} Active</Badge>
          }
          noPadding
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-subtle bg-surface-alt font-semibold uppercase tracking-wider text-muted">
                <tr>
                  <th className="px-4 py-3">User</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">IP &amp; Activity</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-subtle/70">
                {(sessionsQ.data?.items ?? []).map((s) => (
                  <tr key={s.id} className="hover:bg-surface-alt/50">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-ink">{s.fullName}</div>
                      <div className="font-mono text-[11px] text-cyan-300">@{s.username}</div>
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone="neutral">{s.roleName}</Badge>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-mono text-ink">{s.ipAddress ?? "-"}</div>
                      <div className="font-mono text-[11px] text-muted tabular-nums">
                        {new Date(s.lastSeenAt).toLocaleString()}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {s.isCurrent ? (
                        <Badge dot tone="success">
                          Current
                        </Badge>
                      ) : (
                        <Button
                          size="sm"
                          variant="danger"
                          disabled={revokeSessionMut.isPending}
                          onClick={() => revokeSessionMut.mutate(s.id)}
                        >
                          <ShieldOff className="h-3.5 w-3.5" /> Revoke
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <Card
          title="Recent Security Events"
          actions={
            <Badge tone="neutral">{(o?.recentSecurityEvents ?? []).length} Recent</Badge>
          }
          noPadding
        >
          <div className="max-h-[420px] overflow-auto">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 border-b border-subtle bg-surface-alt font-semibold uppercase tracking-wider text-muted">
                <tr>
                  <th className="px-4 py-3">Event</th>
                  <th className="px-4 py-3">Actor</th>
                  <th className="px-4 py-3 text-right">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-subtle/70">
                {(o?.recentSecurityEvents ?? []).map((e) => (
                  <tr key={e.id} className="hover:bg-surface-alt/50">
                    <td className="px-4 py-3">
                      <Badge tone={eventTone(e.eventType)}>{e.eventType}</Badge>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-ink">{e.actorUsername ?? e.actorRole}</div>
                      <div className="font-mono text-[11px] text-muted">{e.ipAddress ?? "-"}</div>
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-[11px] text-muted tabular-nums">
                      {new Date(e.createdAt).toLocaleString()}
                    </td>
                  </tr>
                ))}
                {(o?.recentSecurityEvents ?? []).length === 0 && (
                  <tr>
                    <td colSpan={3} className="px-4 py-8 text-center text-muted">
                      No security events logged yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </div>
  );
}

// ============================================================
// 2. APPLICATION ERRORS VIEWER (SANITIZED, ZERO PII)
// ============================================================

export function AdminErrorsPage() {
  const [sourceFilter, setSourceFilter] = useState<string>("");

  const errorsQ = useQuery({
    queryKey: ["admin", "errors", sourceFilter],
    queryFn: () => {
      const qs = sourceFilter ? `?source=${encodeURIComponent(sourceFilter)}` : "";
      return apiFetch<{
        items: Array<{
          id: string;
          severity: string;
          source: string;
          errorCode: string;
          sanitizedMessage: string;
          requestId: string | null;
          createdAt: string;
        }>;
      }>(`/api/admin/errors${qs}`);
    },
  });

  const items = errorsQ.data?.items ?? [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-headline text-[24px] leading-8 tracking-tight text-slate-100">
            Application Errors Log
          </h1>
          <p className="mt-1 text-[13px] text-slate-400">
            Sanitized runtime diagnostics from API, Web, and Bridge (zero patient PII stored).
          </p>
        </div>

        <div className="inline-flex rounded-xl border border-slate-800 bg-slate-900/80 p-1">
          {["", "API", "WEB", "BRIDGE"].map((src) => (
            <button
              key={src || "ALL"}
              type="button"
              onClick={() => setSourceFilter(src)}
              className={`rounded-lg px-3 py-1.5 font-mono text-xs font-semibold transition-colors ${
                sourceFilter === src
                  ? "bg-cyan-500/20 text-cyan-300"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              {src || "ALL"}
            </button>
          ))}
        </div>
      </div>

      <Card
        title="Recent Errors"
        actions={
          <Badge dot tone={items.length > 0 ? "danger" : "success"}>
            {items.length} Recorded
          </Badge>
        }
        noPadding
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-subtle bg-surface-alt font-semibold uppercase tracking-wider text-muted">
              <tr>
                <th className="px-4 py-3">Time</th>
                <th className="px-4 py-3">Severity</th>
                <th className="px-4 py-3">Source</th>
                <th className="px-4 py-3">Code</th>
                <th className="px-4 py-3">Sanitized Message</th>
                <th className="px-4 py-3">Request ID</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-subtle/70">
              {items.map((err) => (
                <tr key={err.id} className="hover:bg-surface-alt/50">
                  <td className="px-4 py-3 font-mono text-muted tabular-nums">
                    {new Date(err.createdAt).toLocaleString()}
                  </td>
                  <td className="px-4 py-3">
                    <Badge dot tone={err.severity === "CRITICAL" ? "danger" : "warning"}>
                      {err.severity}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 font-mono text-ink">{err.source}</td>
                  <td className="px-4 py-3 font-mono font-semibold text-cyan-300">
                    {err.errorCode}
                  </td>
                  <td className="px-4 py-3 text-ink">{err.sanitizedMessage}</td>
                  <td className="px-4 py-3 font-mono text-muted">{err.requestId ?? "-"}</td>
                </tr>
              ))}
              {items.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center">
                    <div className="inline-flex flex-col items-center gap-2 text-slate-400">
                      <CheckCircle2 className="h-7 w-7 text-emerald-400" />
                      <span className="text-sm font-medium text-slate-200">
                        Zero application errors recorded
                      </span>
                      <span className="text-xs text-slate-500">
                        All API, Web, and Bridge handlers are operating cleanly.
                      </span>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

// ============================================================
// 3. STORAGE TELEMETRY & BACKUP CONTROL
// ============================================================

export function AdminBackupsPage() {
  const qc = useQueryClient();
  const [feedback, setFeedback] = useState<{ tone: "success" | "danger"; message: string } | null>(
    null
  );

  const backupsQ = useQuery({
    queryKey: ["admin", "backups"],
    queryFn: () =>
      apiFetch<{
        dbSizeBytes: number;
        storageStats: {
          vpsPrivate: { fileCount: number; totalBytes: number };
          r2SaudiFinal: { fileCount: number; totalBytes: number };
          r2Backups: { fileCount: number; totalBytes: number };
        };
        runs: Array<{
          id: string;
          backupType: string;
          dbSizeBytes: number;
          mediaSizeBytes: number;
          r2ObjectKey: string | null;
          status: string;
          startedAt: string;
        }>;
      }>("/api/admin/backups"),
  });

  const runBackupMut = useMutation({
    mutationFn: () => apiFetch("/api/admin/backups/run", { method: "POST" }),
    onSuccess: () => {
      setFeedback({ tone: "success", message: "Backup snapshot manifest saved to R2 backups." });
      void qc.invalidateQueries({ queryKey: ["admin", "backups"] });
    },
    onError: (err: Error) => setFeedback({ tone: "danger", message: err.message }),
  });

  const b = backupsQ.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-[24px] leading-8 tracking-tight text-slate-100">
            Storage &amp; Backup Control
          </h1>
          <p className="mt-1 text-[13px] text-slate-400">
            PostgreSQL footprint, VPS private disk &amp; R2 bucket utilization, and backup snapshot
            history.
          </p>
        </div>
        <Button disabled={runBackupMut.isPending} onClick={() => runBackupMut.mutate()}>
          <Play className="h-4 w-4" />
          {runBackupMut.isPending ? "Running Snapshot..." : "Run Backup Snapshot"}
        </Button>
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

      {b && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-2xl border border-cyan-500/30 bg-gradient-to-br from-[#0c2638] via-[#0e1e34] to-[#0f172a] p-5 shadow-lg">
            <div className="flex items-start justify-between">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-cyan-300">
                  PostgreSQL DB
                </div>
                <div className="mt-2 font-mono text-[24px] font-bold text-white tabular-nums">
                  {fmtBytes(b.dbSizeBytes)}
                </div>
              </div>
              <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-cyan-400/25 bg-cyan-500/15 text-cyan-300">
                <Database className="h-4 w-4" />
              </div>
            </div>
            <div className="mt-3 border-t border-cyan-500/15 pt-2 text-[11px] text-slate-400">
              Active relational cluster
            </div>
          </div>

          <div className="rounded-2xl border border-teal-500/30 bg-gradient-to-br from-[#0b2a2f] via-[#0e1f2b] to-[#0f172a] p-5 shadow-lg">
            <div className="flex items-start justify-between">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-teal-300">
                  VPS Private Media
                </div>
                <div className="mt-2 font-mono text-[24px] font-bold text-white tabular-nums">
                  {fmtBytes(b.storageStats.vpsPrivate.totalBytes)}
                </div>
              </div>
              <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-teal-400/25 bg-teal-500/15 text-teal-300">
                <HardDrive className="h-4 w-4" />
              </div>
            </div>
            <div className="mt-3 border-t border-teal-500/15 pt-2 font-mono text-[11px] text-slate-300 tabular-nums">
              {b.storageStats.vpsPrivate.fileCount} files stored
            </div>
          </div>

          <div className="rounded-2xl border border-amber-500/30 bg-gradient-to-br from-[#2d210b] via-[#1f1a18] to-[#0f172a] p-5 shadow-lg">
            <div className="flex items-start justify-between">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-amber-300">
                  Saudi Final R2
                </div>
                <div className="mt-2 font-mono text-[24px] font-bold text-white tabular-nums">
                  {fmtBytes(b.storageStats.r2SaudiFinal.totalBytes)}
                </div>
              </div>
              <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-amber-400/25 bg-amber-500/15 text-amber-300">
                <AlertTriangle className="h-4 w-4" />
              </div>
            </div>
            <div className="mt-3 border-t border-amber-500/15 pt-2 font-mono text-[11px] text-slate-300 tabular-nums">
              {b.storageStats.r2SaudiFinal.fileCount} photos (3-mo purge)
            </div>
          </div>

          <div className="rounded-2xl border border-emerald-500/30 bg-gradient-to-br from-[#0a2c26] via-[#0d2224] to-[#0f172a] p-5 shadow-lg">
            <div className="flex items-start justify-between">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-emerald-300">
                  R2 Backup Snapshots
                </div>
                <div className="mt-2 font-mono text-[24px] font-bold text-white tabular-nums">
                  {fmtBytes(b.storageStats.r2Backups.totalBytes)}
                </div>
              </div>
              <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-400/25 bg-emerald-500/15 text-emerald-300">
                <Archive className="h-4 w-4" />
              </div>
            </div>
            <div className="mt-3 border-t border-emerald-500/15 pt-2 font-mono text-[11px] text-slate-300 tabular-nums">
              {b.storageStats.r2Backups.fileCount} snapshots archived
            </div>
          </div>
        </div>
      )}

      <Card title="Backup Run History" noPadding>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-subtle bg-surface-alt font-semibold uppercase tracking-wider text-muted">
              <tr>
                <th className="px-4 py-3">Started</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">DB Size</th>
                <th className="px-4 py-3 text-right">Media Size</th>
                <th className="px-4 py-3">Object Key</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-subtle/70">
              {(b?.runs ?? []).map((r) => (
                <tr key={r.id} className="hover:bg-surface-alt/50">
                  <td className="px-4 py-3 font-mono text-muted tabular-nums">
                    {new Date(r.startedAt).toLocaleString()}
                  </td>
                  <td className="px-4 py-3 font-semibold text-ink">{r.backupType}</td>
                  <td className="px-4 py-3">
                    <Badge dot tone={r.status === "SUCCESS" ? "success" : "danger"}>
                      {r.status}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-ink tabular-nums">
                    {fmtBytes(r.dbSizeBytes)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-ink tabular-nums">
                    {fmtBytes(r.mediaSizeBytes)}
                  </td>
                  <td className="px-4 py-3 font-mono text-cyan-300">{r.r2ObjectKey ?? "-"}</td>
                </tr>
              ))}
              {(b?.runs ?? []).length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-muted">
                    No backup runs recorded yet. Click Run Backup Snapshot to verify.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
