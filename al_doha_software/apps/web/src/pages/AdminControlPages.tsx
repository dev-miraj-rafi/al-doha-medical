import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { HardDrive, Play, ShieldOff, Unlock } from "lucide-react";
import { Alert, Badge, Button, Card } from "../components/ui/Primitives";
import { apiFetch } from "../lib/api";

function fmtBytes(bytes: number | undefined | null): string {
  const b = Number(bytes ?? 0);
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  if (b < 1024 * 1024 * 1024) return `${(b / (1024 * 1024)).toFixed(2)} MB`;
  return `${(b / (1024 * 1024 * 1024)).toFixed(2)} GB`;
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
    <div className="space-y-5">
      <div>
        <h1 className="font-headline text-[24px] leading-8 tracking-tight text-ink">
          System Health &amp; Security Events
        </h1>
        <p className="mt-0.5 text-[13px] text-muted">
          Live VPS runtime telemetry, active session control, account lockouts, and security audit
          feed.
        </p>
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
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card topAccentClass="bg-accent">
            <div className="text-xs font-medium text-muted">
              Node RSS Memory ({o.runtime.nodeVersion})
            </div>
            <div className="mt-2 font-mono text-[22px] font-bold text-accent tabular-nums">
              {o.runtime.memoryRssMb} MB
            </div>
            <div className="mt-1 text-xs text-muted tabular-nums">
              Uptime: {o.runtime.apiUptimeSeconds}s &middot; DB: {fmtBytes(o.runtime.dbSizeBytes)}
            </div>
          </Card>

          <Card topAccentClass="bg-teal">
            <div className="text-xs font-medium text-muted">Active Sessions / Users</div>
            <div className="mt-2 font-mono text-[22px] font-bold text-ink tabular-nums">
              {o.counts.activeSessions} / {o.counts.activeUsers}
            </div>
            <div className="mt-1 text-xs text-muted tabular-nums">
              Pending Resets: {o.counts.pendingPasswordResets} &middot; Locked:{" "}
              {o.counts.lockedUsers}
            </div>
          </Card>

          <Card topAccentClass="bg-success">
            <div className="text-xs font-medium text-muted">Bridge Workstations</div>
            <div className="mt-2 font-mono text-[22px] font-bold text-success tabular-nums">
              {o.counts.bridgeOnline} / {o.counts.bridgeTotal} ONLINE
            </div>
            <div className="mt-1 text-xs text-muted tabular-nums">
              Queued Outbox: {o.counts.pendingBridgeQueue}
            </div>
          </Card>

          <Card topAccentClass={o.counts.recentErrors24h > 0 ? "bg-danger" : "bg-success"}>
            <div className="text-xs font-medium text-muted">Application Errors (24h)</div>
            <div
              className={`mt-2 font-mono text-[22px] font-bold tabular-nums ${
                o.counts.recentErrors24h > 0 ? "text-danger" : "text-success"
              }`}
            >
              {o.counts.recentErrors24h}
            </div>
            <div className="mt-1 text-xs text-muted">Sanitized runtime log</div>
          </Card>
        </div>
      )}

      {(o?.lockedAccounts ?? []).length > 0 && (
        <Card title="Locked User Accounts" noPadding>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-subtle bg-surface-alt font-semibold text-muted">
                <tr>
                  <th className="px-4 py-2.5">Username</th>
                  <th className="px-4 py-2.5">Name</th>
                  <th className="px-4 py-2.5">Failed Attempts</th>
                  <th className="px-4 py-2.5">Locked Until</th>
                  <th className="px-4 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-subtle/70">
                {o!.lockedAccounts.map((u) => (
                  <tr key={u.id} className="hover:bg-surface-alt/50">
                    <td className="px-4 py-2.5 font-mono font-semibold text-danger">
                      {u.username}
                    </td>
                    <td className="px-4 py-2.5 text-ink">{u.fullName}</td>
                    <td className="px-4 py-2.5 font-mono tabular-nums">{u.failedLoginCount}</td>
                    <td className="px-4 py-2.5 font-mono text-muted tabular-nums">
                      {new Date(u.lockedUntil).toLocaleString()}
                    </td>
                    <td className="px-4 py-2.5 text-right">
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

      <Card title="Active Authenticated Sessions" noPadding>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-subtle bg-surface-alt font-semibold text-muted">
              <tr>
                <th className="px-4 py-2.5">User</th>
                <th className="px-4 py-2.5">Role</th>
                <th className="px-4 py-2.5">IP Address</th>
                <th className="px-4 py-2.5">Last Active</th>
                <th className="px-4 py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-subtle/70">
              {(sessionsQ.data?.items ?? []).map((s) => (
                <tr key={s.id} className="hover:bg-surface-alt/50">
                  <td className="px-4 py-2.5 font-mono text-ink">
                    {s.username} <span className="font-sans text-muted">({s.fullName})</span>
                  </td>
                  <td className="px-4 py-2.5">
                    <Badge>{s.roleName}</Badge>
                  </td>
                  <td className="px-4 py-2.5 font-mono text-muted">{s.ipAddress ?? "-"}</td>
                  <td className="px-4 py-2.5 font-mono text-muted tabular-nums">
                    {new Date(s.lastSeenAt).toLocaleString()}
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    {s.isCurrent ? (
                      <Badge dot tone="success">
                        Current Session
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

      <Card title="Recent Security Events" noPadding>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-subtle bg-surface-alt font-semibold text-muted">
              <tr>
                <th className="px-4 py-2.5">Timestamp</th>
                <th className="px-4 py-2.5">Event</th>
                <th className="px-4 py-2.5">Actor</th>
                <th className="px-4 py-2.5">IP</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-subtle/70">
              {(o?.recentSecurityEvents ?? []).map((e) => (
                <tr key={e.id} className="hover:bg-surface-alt/50">
                  <td className="px-4 py-2.5 font-mono text-muted tabular-nums">
                    {new Date(e.createdAt).toLocaleString()}
                  </td>
                  <td className="px-4 py-2.5 font-mono font-semibold text-accent">
                    {e.eventType}
                  </td>
                  <td className="px-4 py-2.5 text-ink">{e.actorUsername ?? e.actorRole}</td>
                  <td className="px-4 py-2.5 font-mono text-muted">{e.ipAddress ?? "-"}</td>
                </tr>
              ))}
              {(o?.recentSecurityEvents ?? []).length === 0 && (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-muted">
                    No security events logged yet.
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
// 2. APPLICATION ERRORS VIEWER (SANITIZED, ZERO PII)
// ============================================================

export function AdminErrorsPage() {
  const errorsQ = useQuery({
    queryKey: ["admin", "errors"],
    queryFn: () =>
      apiFetch<{
        items: Array<{
          id: string;
          severity: string;
          source: string;
          errorCode: string;
          sanitizedMessage: string;
          requestId: string | null;
          createdAt: string;
        }>;
      }>("/api/admin/errors"),
  });

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-headline text-[24px] leading-8 tracking-tight text-ink">
          Application Errors Log
        </h1>
        <p className="mt-0.5 text-[13px] text-muted">
          Sanitized runtime diagnostics from API, Web, and Bridge (zero patient PII stored).
        </p>
      </div>

      <Card title="Recent Errors" noPadding>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-subtle bg-surface-alt font-semibold text-muted">
              <tr>
                <th className="px-4 py-2.5">Time</th>
                <th className="px-4 py-2.5">Severity</th>
                <th className="px-4 py-2.5">Source</th>
                <th className="px-4 py-2.5">Code</th>
                <th className="px-4 py-2.5">Sanitized Message</th>
                <th className="px-4 py-2.5">Request ID</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-subtle/70">
              {(errorsQ.data?.items ?? []).map((err) => (
                <tr key={err.id} className="hover:bg-surface-alt/50">
                  <td className="px-4 py-2.5 font-mono text-muted tabular-nums">
                    {new Date(err.createdAt).toLocaleString()}
                  </td>
                  <td className="px-4 py-2.5">
                    <Badge dot tone={err.severity === "CRITICAL" ? "danger" : "warning"}>
                      {err.severity}
                    </Badge>
                  </td>
                  <td className="px-4 py-2.5 font-mono text-ink">{err.source}</td>
                  <td className="px-4 py-2.5 font-mono text-accent">{err.errorCode}</td>
                  <td className="px-4 py-2.5 text-ink">{err.sanitizedMessage}</td>
                  <td className="px-4 py-2.5 font-mono text-muted">{err.requestId ?? "-"}</td>
                </tr>
              ))}
              {(errorsQ.data?.items ?? []).length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-muted">
                    Zero application errors recorded.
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
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-[24px] leading-8 tracking-tight text-ink">
            Storage &amp; Backup Control
          </h1>
          <p className="mt-0.5 text-[13px] text-muted">
            PostgreSQL footprint, VPS private disk &amp; local R2 bucket utilization, and backup
            snapshot history.
          </p>
        </div>
        <Button disabled={runBackupMut.isPending} onClick={() => runBackupMut.mutate()}>
          <Play className="h-4 w-4" /> Run Backup Snapshot Now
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
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card topAccentClass="bg-accent">
            <div className="flex items-center gap-1.5 text-xs font-medium text-muted">
              <HardDrive className="h-3.5 w-3.5 text-accent" /> PostgreSQL DB
            </div>
            <div className="mt-2 font-mono text-[20px] font-bold text-ink tabular-nums">
              {fmtBytes(b.dbSizeBytes)}
            </div>
            <div className="mt-1 text-xs text-muted">Active relational cluster</div>
          </Card>

          <Card topAccentClass="bg-teal">
            <div className="text-xs font-medium text-muted">VPS Private Media</div>
            <div className="mt-2 font-mono text-[20px] font-bold text-ink tabular-nums">
              {fmtBytes(b.storageStats.vpsPrivate.totalBytes)}
            </div>
            <div className="mt-1 text-xs text-muted tabular-nums">
              {b.storageStats.vpsPrivate.fileCount} files
            </div>
          </Card>

          <Card topAccentClass="bg-warning">
            <div className="text-xs font-medium text-muted">Saudi Final R2 Bucket</div>
            <div className="mt-2 font-mono text-[20px] font-bold text-ink tabular-nums">
              {fmtBytes(b.storageStats.r2SaudiFinal.totalBytes)}
            </div>
            <div className="mt-1 text-xs text-muted tabular-nums">
              {b.storageStats.r2SaudiFinal.fileCount} files
            </div>
          </Card>

          <Card topAccentClass="bg-success">
            <div className="text-xs font-medium text-muted">R2 Backup Snapshots</div>
            <div className="mt-2 font-mono text-[20px] font-bold text-accent tabular-nums">
              {fmtBytes(b.storageStats.r2Backups.totalBytes)}
            </div>
            <div className="mt-1 text-xs text-muted tabular-nums">
              {b.storageStats.r2Backups.fileCount} snapshots
            </div>
          </Card>
        </div>
      )}

      <Card title="Backup Run History" noPadding>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-subtle bg-surface-alt font-semibold text-muted">
              <tr>
                <th className="px-4 py-2.5">Started</th>
                <th className="px-4 py-2.5">Type</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5 text-right">DB Size</th>
                <th className="px-4 py-2.5 text-right">Media Size</th>
                <th className="px-4 py-2.5">Object Key</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-subtle/70">
              {(b?.runs ?? []).map((r) => (
                <tr key={r.id} className="hover:bg-surface-alt/50">
                  <td className="px-4 py-2.5 font-mono text-muted tabular-nums">
                    {new Date(r.startedAt).toLocaleString()}
                  </td>
                  <td className="px-4 py-2.5 font-semibold text-ink">{r.backupType}</td>
                  <td className="px-4 py-2.5">
                    <Badge dot tone={r.status === "SUCCESS" ? "success" : "danger"}>
                      {r.status}
                    </Badge>
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono text-ink tabular-nums">
                    {fmtBytes(r.dbSizeBytes)}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono text-ink tabular-nums">
                    {fmtBytes(r.mediaSizeBytes)}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-muted">{r.r2ObjectKey ?? "-"}</td>
                </tr>
              ))}
              {(b?.runs ?? []).length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-muted">
                    No backup runs recorded yet. Click Run Backup Snapshot Now to verify.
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
