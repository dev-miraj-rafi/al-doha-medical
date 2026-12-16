import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { HardDrive, Play, ShieldOff, Unlock, Upload } from "lucide-react";
import { Alert, Badge, Button, Card, Input } from "../components/ui/Primitives";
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
    <div className="space-y-6">
      <div>
        <h1 className="font-mono text-lg font-bold text-ink">System Health &amp; Security Events</h1>
        <p className="text-xs text-muted">
          Live VPS runtime telemetry, active session control, account lockouts, and security audit
          feed.
        </p>
      </div>

      {feedback && (
        <Alert tone={feedback.tone}>
          <div className="flex items-center justify-between gap-4">
            <span>{feedback.message}</span>
            <button type="button" className="text-xs underline" onClick={() => setFeedback(null)}>
              Dismiss
            </button>
          </div>
        </Alert>
      )}

      {o && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card>
            <div className="text-xs text-muted">Node RSS Memory ({o.runtime.nodeVersion})</div>
            <div className="mt-1 font-mono text-xl font-bold text-accent">
              {o.runtime.memoryRssMb} MB
            </div>
            <div className="text-[11px] text-muted">
              Uptime: {o.runtime.apiUptimeSeconds}s · DB: {fmtBytes(o.runtime.dbSizeBytes)}
            </div>
          </Card>
          <Card>
            <div className="text-xs text-muted">Active Sessions / Users</div>
            <div className="mt-1 font-mono text-xl font-bold text-ink">
              {o.counts.activeSessions} / {o.counts.activeUsers}
            </div>
            <div className="text-[11px] text-muted">
              Pending Resets: {o.counts.pendingPasswordResets} · Locked: {o.counts.lockedUsers}
            </div>
          </Card>
          <Card>
            <div className="text-xs text-muted">Bridge Workstations</div>
            <div className="mt-1 font-mono text-xl font-bold text-success">
              {o.counts.bridgeOnline} / {o.counts.bridgeTotal} ONLINE
            </div>
            <div className="text-[11px] text-muted">
              Queued Outbox: {o.counts.pendingBridgeQueue}
            </div>
          </Card>
          <Card>
            <div className="text-xs text-muted">Application Errors (24h)</div>
            <div
              className={`mt-1 font-mono text-xl font-bold ${
                o.counts.recentErrors24h > 0 ? "text-danger" : "text-success"
              }`}
            >
              {o.counts.recentErrors24h}
            </div>
          </Card>
        </div>
      )}

      {(o?.lockedAccounts ?? []).length > 0 && (
        <Card title="Locked User Accounts">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-subtle text-muted">
                <tr>
                  <th className="py-2">Username</th>
                  <th className="py-2">Name</th>
                  <th className="py-2">Failed Attempts</th>
                  <th className="py-2">Locked Until</th>
                  <th className="py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {o!.lockedAccounts.map((u) => (
                  <tr key={u.id} className="border-b border-subtle/50">
                    <td className="py-2 font-mono font-semibold text-danger">{u.username}</td>
                    <td className="py-2">{u.fullName}</td>
                    <td className="py-2">{u.failedLoginCount}</td>
                    <td className="py-2">{new Date(u.lockedUntil).toLocaleString()}</td>
                    <td className="py-2 text-right">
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

      <Card title="Active Authenticated Sessions">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-subtle text-muted">
              <tr>
                <th className="py-2">User</th>
                <th className="py-2">Role</th>
                <th className="py-2">IP Address</th>
                <th className="py-2">Last Active</th>
                <th className="py-2 text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {(sessionsQ.data?.items ?? []).map((s) => (
                <tr key={s.id} className="border-b border-subtle/50">
                  <td className="py-2 font-mono">
                    {s.username} <span className="text-muted">({s.fullName})</span>
                  </td>
                  <td className="py-2">
                    <Badge>{s.roleName}</Badge>
                  </td>
                  <td className="py-2 font-mono text-muted">{s.ipAddress ?? "-"}</td>
                  <td className="py-2">{new Date(s.lastSeenAt).toLocaleString()}</td>
                  <td className="py-2 text-right">
                    {s.isCurrent ? (
                      <Badge tone="success">Current Session</Badge>
                    ) : (
                      <Button
                        size="sm"
                        variant="danger"
                        disabled={revokeSessionMut.isPending}
                        onClick={() => revokeSessionMut.mutate(s.id)}
                      >
                        <ShieldOff className="h-3 w-3" /> Revoke
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="Recent Security Events">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-subtle text-muted">
              <tr>
                <th className="py-2">Timestamp</th>
                <th className="py-2">Event</th>
                <th className="py-2">Actor</th>
                <th className="py-2">IP</th>
              </tr>
            </thead>
            <tbody>
              {(o?.recentSecurityEvents ?? []).map((e) => (
                <tr key={e.id} className="border-b border-subtle/40">
                  <td className="py-1.5 font-mono text-muted">
                    {new Date(e.createdAt).toLocaleString()}
                  </td>
                  <td className="py-1.5 font-mono text-accent">{e.eventType}</td>
                  <td className="py-1.5">
                    {e.actorUsername ?? e.actorRole}
                  </td>
                  <td className="py-1.5 font-mono text-muted">{e.ipAddress ?? "-"}</td>
                </tr>
              ))}
              {(o?.recentSecurityEvents ?? []).length === 0 && (
                <tr>
                  <td colSpan={4} className="py-4 text-center text-muted">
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
    <div className="space-y-4">
      <div>
        <h1 className="font-mono text-lg font-bold text-ink">Application Errors Log</h1>
        <p className="text-xs text-muted">
          Sanitized runtime diagnostics from API, Web, and Bridge (zero patient PII stored).
        </p>
      </div>

      <Card title="Recent Errors">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-subtle text-muted">
              <tr>
                <th className="py-2">Time</th>
                <th className="py-2">Severity</th>
                <th className="py-2">Source</th>
                <th className="py-2">Code</th>
                <th className="py-2">Sanitized Message</th>
                <th className="py-2">Request ID</th>
              </tr>
            </thead>
            <tbody>
              {(errorsQ.data?.items ?? []).map((err) => (
                <tr key={err.id} className="border-b border-subtle/50">
                  <td className="py-2 font-mono text-muted">
                    {new Date(err.createdAt).toLocaleString()}
                  </td>
                  <td className="py-2">
                    <Badge tone={err.severity === "CRITICAL" ? "danger" : "warning"}>
                      {err.severity}
                    </Badge>
                  </td>
                  <td className="py-2 font-mono">{err.source}</td>
                  <td className="py-2 font-mono">{err.errorCode}</td>
                  <td className="py-2">{err.sanitizedMessage}</td>
                  <td className="py-2 font-mono text-muted">{err.requestId ?? "-"}</td>
                </tr>
              ))}
              {(errorsQ.data?.items ?? []).length === 0 && (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-muted">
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
// 3. BRANDING, SIGNATURE, SEAL, LETTERHEAD & QR CONFIG
// ============================================================

export function AdminConfigPage() {
  const qc = useQueryClient();
  const [clinicName, setClinicName] = useState("");
  const [clinicAddress, setClinicAddress] = useState("");
  const [clinicPhone, setClinicPhone] = useState("");
  const [clinicEmail, setClinicEmail] = useState("");
  const [publicVerifyBaseUrl, setPublicVerifyBaseUrl] = useState("");
  const [saudiFinalRetentionDays, setSaudiFinalRetentionDays] = useState("60");
  const [feedback, setFeedback] = useState<{ tone: "success" | "danger"; message: string } | null>(
    null
  );

  const configQ = useQuery({
    queryKey: ["admin", "config"],
    queryFn: () =>
      apiFetch<{
        config: {
          clinicName: string;
          clinicAddress: string;
          clinicPhone: string;
          clinicEmail: string;
          publicVerifyBaseUrl: string;
          saudiFinalRetentionDays: number;
        };
        brandingAssets: Record<string, { filename: string; uploaded: boolean }>;
      }>("/api/admin/config"),
  });

  useEffect(() => {
    if (configQ.data?.config) {
      const c = configQ.data.config;
      setClinicName(c.clinicName);
      setClinicAddress(c.clinicAddress);
      setClinicPhone(c.clinicPhone);
      setClinicEmail(c.clinicEmail);
      setPublicVerifyBaseUrl(c.publicVerifyBaseUrl);
      setSaudiFinalRetentionDays(String(c.saudiFinalRetentionDays));
    }
  }, [configQ.data]);

  const saveConfigMut = useMutation({
    mutationFn: () =>
      apiFetch("/api/admin/config", {
        method: "PATCH",
        body: JSON.stringify({
          clinicName,
          clinicAddress,
          clinicPhone,
          clinicEmail,
          publicVerifyBaseUrl,
          saudiFinalRetentionDays: Number(saudiFinalRetentionDays || 60),
        }),
      }),
    onSuccess: () => {
      setFeedback({ tone: "success", message: "Clinic configuration & QR URL saved." });
      void qc.invalidateQueries({ queryKey: ["admin", "config"] });
    },
    onError: (err: Error) => setFeedback({ tone: "danger", message: err.message }),
  });

  const uploadBrandingMut = useMutation({
    mutationFn: async ({ assetKey, file }: { assetKey: string; file: File }) => {
      const fd = new FormData();
      fd.append("file", file);
      return apiFetch(`/api/admin/branding/${assetKey}`, { method: "POST", body: fd });
    },
    onSuccess: (_data, vars) => {
      setFeedback({ tone: "success", message: `Uploaded ${vars.assetKey} branding asset.` });
      void qc.invalidateQueries({ queryKey: ["admin", "config"] });
    },
    onError: (err: Error) => setFeedback({ tone: "danger", message: err.message }),
  });

  const brandingList: Array<{ key: string; title: string }> = [
    { key: "clinic_logo", title: "Clinic Header Logo" },
    { key: "doctor_sign", title: "Doctor Authorized Signature" },
    { key: "office_seal", title: "Official Clinic Seal" },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-mono text-lg font-bold text-ink">Branding, Letterhead &amp; QR Config</h1>
        <p className="text-xs text-muted">
          Locked clinic letterhead, signature/seal PNG assets for A4 printouts, QR verification base
          URL, and Saudi Final retention policy.
        </p>
      </div>

      {feedback && (
        <Alert tone={feedback.tone}>
          <div className="flex items-center justify-between gap-4">
            <span>{feedback.message}</span>
            <button type="button" className="text-xs underline" onClick={() => setFeedback(null)}>
              Dismiss
            </button>
          </div>
        </Alert>
      )}

      <Card title="Clinic Letterhead, QR URL & Retention Settings">
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            saveConfigMut.mutate();
          }}
        >
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <Input
              label="Clinic Name"
              value={clinicName}
              onChange={(e) => setClinicName(e.target.value)}
              required
            />
            <Input
              label="Clinic Phone"
              value={clinicPhone}
              onChange={(e) => setClinicPhone(e.target.value)}
            />
            <Input
              label="Clinic Email"
              value={clinicEmail}
              onChange={(e) => setClinicEmail(e.target.value)}
            />
            <Input
              label="Public Verify Base URL (QR Prefix)"
              value={publicVerifyBaseUrl}
              onChange={(e) => setPublicVerifyBaseUrl(e.target.value)}
            />
          </div>
          <Input
            label="Unified Letterhead Address (Printed on All 5 Formats)"
            value={clinicAddress}
            onChange={(e) => setClinicAddress(e.target.value)}
            required
          />
          <div className="max-w-xs">
            <Input
              label="Saudi Final Photo Retention (Days)"
              type="number"
              min={1}
              max={3650}
              value={saudiFinalRetentionDays}
              onChange={(e) => setSaudiFinalRetentionDays(e.target.value)}
              required
            />
          </div>
          <Button type="submit" disabled={saveConfigMut.isPending}>
            Save Configuration
          </Button>
        </form>
      </Card>

      <Card title="Print Branding Assets (PNG stored privately on VPS)">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {brandingList.map((b) => {
            const info = configQ.data?.brandingAssets[b.key];
            return (
              <div key={b.key} className="space-y-3 rounded-lg border border-subtle bg-surface-alt p-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-ink">{b.title}</span>
                  <Badge tone={info?.uploaded ? "success" : "warning"}>
                    {info?.uploaded ? "Uploaded" : "Missing"}
                  </Badge>
                </div>
                {info?.uploaded && (
                  <div className="flex h-24 items-center justify-center rounded bg-white p-2">
                    <img
                      src={`/api/print/branding/${info.filename}?t=${Date.now()}`}
                      alt={b.title}
                      className="max-h-20 object-contain"
                    />
                  </div>
                )}
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-subtle bg-surface px-3 py-1.5 text-xs font-medium text-ink hover:border-accent">
                  <Upload className="h-3.5 w-3.5" /> Replace {b.title}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) uploadBrandingMut.mutate({ assetKey: b.key, file: f });
                    }}
                  />
                </label>
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}

// ============================================================
// 4. STORAGE TELEMETRY & BACKUP CONTROL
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
          <h1 className="font-mono text-lg font-bold text-ink">Storage &amp; Backup Control</h1>
          <p className="text-xs text-muted">
            PostgreSQL footprint, VPS private disk &amp; local R2 bucket utilization, and backup
            snapshot history.
          </p>
        </div>
        <Button disabled={runBackupMut.isPending} onClick={() => runBackupMut.mutate()}>
          <Play className="h-3.5 w-3.5" /> Run Backup Snapshot Now
        </Button>
      </div>

      {feedback && (
        <Alert tone={feedback.tone}>
          <div className="flex items-center justify-between gap-4">
            <span>{feedback.message}</span>
            <button type="button" className="text-xs underline" onClick={() => setFeedback(null)}>
              Dismiss
            </button>
          </div>
        </Alert>
      )}

      {b && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card>
            <div className="flex items-center gap-1.5 text-xs text-muted">
              <HardDrive className="h-3.5 w-3.5" /> PostgreSQL DB
            </div>
            <div className="mt-1 font-mono text-lg font-bold text-ink">
              {fmtBytes(b.dbSizeBytes)}
            </div>
          </Card>
          <Card>
            <div className="text-xs text-muted">VPS Private Media</div>
            <div className="mt-1 font-mono text-lg font-bold text-ink">
              {fmtBytes(b.storageStats.vpsPrivate.totalBytes)}
            </div>
            <div className="text-[11px] text-muted">
              {b.storageStats.vpsPrivate.fileCount} files
            </div>
          </Card>
          <Card>
            <div className="text-xs text-muted">Saudi Final R2 Bucket</div>
            <div className="mt-1 font-mono text-lg font-bold text-ink">
              {fmtBytes(b.storageStats.r2SaudiFinal.totalBytes)}
            </div>
            <div className="text-[11px] text-muted">
              {b.storageStats.r2SaudiFinal.fileCount} files
            </div>
          </Card>
          <Card>
            <div className="text-xs text-muted">R2 Backup Snapshots</div>
            <div className="mt-1 font-mono text-lg font-bold text-accent">
              {fmtBytes(b.storageStats.r2Backups.totalBytes)}
            </div>
            <div className="text-[11px] text-muted">
              {b.storageStats.r2Backups.fileCount} snapshots
            </div>
          </Card>
        </div>
      )}

      <Card title="Backup Run History">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-subtle text-muted">
              <tr>
                <th className="py-2">Started</th>
                <th className="py-2">Type</th>
                <th className="py-2">Status</th>
                <th className="py-2 text-right">DB Size</th>
                <th className="py-2 text-right">Media Size</th>
                <th className="py-2">Object Key</th>
              </tr>
            </thead>
            <tbody>
              {(b?.runs ?? []).map((r) => (
                <tr key={r.id} className="border-b border-subtle/50">
                  <td className="py-2 font-mono">{new Date(r.startedAt).toLocaleString()}</td>
                  <td className="py-2">{r.backupType}</td>
                  <td className="py-2">
                    <Badge tone={r.status === "SUCCESS" ? "success" : "danger"}>{r.status}</Badge>
                  </td>
                  <td className="py-2 text-right font-mono">{fmtBytes(r.dbSizeBytes)}</td>
                  <td className="py-2 text-right font-mono">{fmtBytes(r.mediaSizeBytes)}</td>
                  <td className="py-2 font-mono text-muted">{r.r2ObjectKey ?? "-"}</td>
                </tr>
              ))}
              {(b?.runs ?? []).length === 0 && (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-muted">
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
