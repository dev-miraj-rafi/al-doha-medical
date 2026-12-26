import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FolderSync, PauseCircle, PlayCircle, RefreshCw } from "lucide-react";
import { PERMISSIONS } from "@aldoha/shared";
import { apiFetch } from "../lib/api";
import { useAuth } from "../lib/authContext";
import { Alert, Badge, Button, Card, Input, Modal } from "../components/ui/Primitives";

const LOCAL_BRIDGE_BASE = "http://127.0.0.1:47821";

interface BridgeRow {
  id: string;
  workstationName: string;
  status: "ACTIVE" | "REVOKED";
  online: boolean;
  slk20rConnected: boolean;
  lastHeartbeatAt: string | null;
  bridgeVersion?: string;
  watchedPhotoDir?: string | null;
  watchedXrayDir?: string | null;
  pendingQueueCount?: number;
  lastError?: string | null;
}

interface LocalHealth {
  status: string;
  bridgeVersion: string;
  slk20rConnected: boolean;
  maxFingerprintKb?: number;
  pendingQueueCount: number;
  photoFolderActive: boolean;
  xrayFolderActive: boolean;
  watchedPhotoDir?: string | null;
  watchedXrayDir?: string | null;
  watcherPaused?: boolean;
  lastProcessedFile?: string | null;
  lastProcessedAt?: string | null;
  recentAlerts?: Array<{ id: number; level: string; message: string; createdAt: string }>;
}

export function BridgeManagementPage() {
  const { hasPermission } = useAuth();
  const qc = useQueryClient();
  const canConfigure = hasPermission(PERMISSIONS.SYSTEM_HEALTH_CONFIGURE);

  const [err, setErr] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [regOpen, setRegOpen] = useState(false);
  const [wsName, setWsName] = useState("");
  const [photoDir, setPhotoDir] = useState("");
  const [xrayDir, setXrayDir] = useState("");
  const [createdCreds, setCreatedCreds] = useState<{
    workstationName: string;
    rawApiToken: string;
    captureSecret: string;
    watchedPhotoDir: string | null;
    watchedXrayDir: string | null;
  } | null>(null);

  const [editTarget, setEditTarget] = useState<BridgeRow | null>(null);
  const [editPhotoDir, setEditPhotoDir] = useState("");
  const [editXrayDir, setEditXrayDir] = useState("");

  const listQ = useQuery({
    queryKey: ["bridge", "installations"],
    queryFn: () => apiFetch<{ items: BridgeRow[] }>("/api/bridge/installations"),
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
        watchedPhotoDir: string | null;
        watchedXrayDir: string | null;
      }>("/api/bridge/installations", {
        method: "POST",
        body: JSON.stringify({
          workstationName: wsName,
          watchedPhotoDir: photoDir || null,
          watchedXrayDir: xrayDir || null,
        }),
      }),
    onSuccess: (res) => {
      setErr(null);
      setRegOpen(false);
      setWsName("");
      setPhotoDir("");
      setXrayDir("");
      setCreatedCreds(res);
      void qc.invalidateQueries({ queryKey: ["bridge", "installations"] });
    },
    onError: (e: Error) => setErr(e.message),
  });

  const updateMut = useMutation({
    mutationFn: ({
      id,
      status,
      watchedPhotoDir,
      watchedXrayDir,
    }: {
      id: string;
      status?: "ACTIVE" | "REVOKED";
      watchedPhotoDir?: string | null;
      watchedXrayDir?: string | null;
    }) =>
      apiFetch(`/api/bridge/installations/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ status, watchedPhotoDir, watchedXrayDir }),
      }),
    onSuccess: () => {
      setErr(null);
      setEditTarget(null);
      void qc.invalidateQueries({ queryKey: ["bridge", "installations"] });
    },
    onError: (e: Error) => setErr(e.message),
  });

  async function callLocalControl(endpoint: string, label: string) {
    setErr(null);
    setNotice(null);
    try {
      const res = await fetch(`${LOCAL_BRIDGE_BASE}${endpoint}`, { method: "POST" });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(body.error ?? `${label} failed`);
      setNotice(`${label} completed.`);
      await localHealthQ.refetch();
    } catch (e) {
      setErr(e instanceof Error ? e.message : `${label} failed`);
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
    });
  }

  const lh = localHealthQ.data;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-[24px] leading-8 tracking-tight text-ink">
            AL Doha Windows Bridge &amp; Folder Watcher
          </h1>
          <p className="mt-0.5 text-[13px] text-muted">
            Workstation hardware status, SLK20R scanner, and Photo/X-Ray watched folder controls.
          </p>
        </div>
        {canConfigure && (
          <Button onClick={() => setRegOpen(true)}>Register Bridge Workstation</Button>
        )}
      </div>

      {err && <Alert tone="danger">{err}</Alert>}
      {notice && <Alert tone="success">{notice}</Alert>}

      {createdCreds && (
        <Alert tone="info">
          <div className="space-y-2.5 text-xs">
            <div className="font-semibold">
              Workstation &quot;{createdCreds.workstationName}&quot; registered. Copy &amp; run
              this one-time command on that Windows PC (stores secrets in Windows DPAPI):
            </div>
            <pre className="overflow-x-auto rounded-lg border border-subtle bg-surface p-2.5 font-mono text-[11px] text-ink">
              {`ALDoha.Bridge.Service.exe --configure --api-url ${window.location.origin} --origin ${window.location.origin} --token ${createdCreds.rawApiToken} --capture-secret ${createdCreds.captureSecret}${createdCreds.watchedPhotoDir ? ` --photo-dir "${createdCreds.watchedPhotoDir}"` : ""}${createdCreds.watchedXrayDir ? ` --xray-dir "${createdCreds.watchedXrayDir}"` : ""}`}
            </pre>
            <Button size="sm" variant="secondary" onClick={() => setCreatedCreds(null)}>
              Dismiss Credentials
            </Button>
          </div>
        </Alert>
      )}

      {/* Local Folder Watcher Rules & Live Controls */}
      <Card
        title="Photo & X-Ray Folder Watcher Controls (This PC)"
        actions={
          lh && (
            <Badge dot tone={lh.watcherPaused ? "warning" : "success"}>
              {lh.watcherPaused ? "PAUSED" : "WATCHING"}
            </Badge>
          )
        }
      >
        <div className="space-y-4 text-xs">
          <div className="grid gap-3.5 md:grid-cols-2">
            <div className="space-y-1.5 rounded-lg border border-subtle bg-surface-alt p-3.5">
              <div className="font-semibold text-ink">Active Folder Rules</div>
              <div className="text-muted">
                • Filename MUST match Medical ID:{" "}
                <span className="font-mono text-ink">&lt;REG_NO&gt;.ext</span> (no spaces or
                symbols)
              </div>
              <div className="text-muted">
                • Photo folder: <span className="font-mono text-ink">.jpg, .png, .webp, .tif</span>{" "}
                (max 15 MB &rarr; 600&times;720 JPEG)
              </div>
              <div className="text-muted">
                • X-Ray folder:{" "}
                <span className="font-mono text-ink">.jpg, .png, .webp, .tif, .pdf</span> (max
                15 MB &rarr; 1600&times;1600 Grayscale)
              </div>
              <div className="text-muted">
                • Invalid files (.psd, .bmp, bad names) are quarantined automatically; modified
                saves create vN+1.
              </div>
            </div>

            <div className="space-y-2.5 rounded-lg border border-subtle bg-surface-alt p-3.5">
              {lh ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-ink">
                      Local Service v{lh.bridgeVersion} &middot; Target FP &le;{" "}
                      {lh.maxFingerprintKb ?? 55} KB
                    </span>
                    <span className="font-mono text-muted tabular-nums">
                      Queue: {lh.pendingQueueCount}
                    </span>
                  </div>
                  <div className="text-muted">
                    Last Processed:{" "}
                    <span className="font-mono text-ink">
                      {lh.lastProcessedFile ?? "None yet"}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <Button
                      size="sm"
                      onClick={() =>
                        void callLocalControl("/watcher/scan-now", "Scan Folders Now")
                      }
                    >
                      <FolderSync className="h-3.5 w-3.5" /> Scan Now
                    </Button>
                    {lh.watcherPaused ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => void callLocalControl("/watcher/resume", "Resume Watcher")}
                      >
                        <PlayCircle className="h-3.5 w-3.5" /> Resume
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => void callLocalControl("/watcher/pause", "Pause Watcher")}
                      >
                        <PauseCircle className="h-3.5 w-3.5" /> Pause
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => void callLocalControl("/retry-sync", "Retry Outbox Queue")}
                    >
                      <RefreshCw className="h-3.5 w-3.5" /> Retry Queue
                    </Button>
                  </div>
                </>
              ) : (
                <div className="text-muted">
                  Local AL Doha Bridge service is not reachable at{" "}
                  <span className="font-mono">127.0.0.1:47821</span> on this PC.
                </div>
              )}
            </div>
          </div>

          {(lh?.recentAlerts?.length ?? 0) > 0 && (
            <div className="rounded-lg border border-subtle bg-surface-alt/50 p-3.5">
              <div className="mb-2 font-semibold text-ink">Recent Watcher Alerts</div>
              <div className="space-y-1.5 font-mono text-[11px]">
                {lh!.recentAlerts!.slice(0, 6).map((a) => (
                  <div key={a.id} className="flex flex-wrap justify-between gap-2 text-muted">
                    <span>
                      <strong className="text-warning">[{a.level}]</strong> {a.message}
                    </span>
                    <span className="tabular-nums">
                      {new Date(a.createdAt).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </Card>

      <Card title="Registered Bridge Workstations" noPadding>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-subtle bg-surface-alt font-semibold text-muted">
              <tr>
                <th className="px-4 py-2.5">Workstation</th>
                <th className="px-4 py-2.5">Connection</th>
                <th className="px-4 py-2.5">SLK20R</th>
                <th className="px-4 py-2.5">Status</th>
                {canConfigure && (
                  <>
                    <th className="px-4 py-2.5">Photo Folder</th>
                    <th className="px-4 py-2.5">X-Ray Folder</th>
                    <th className="px-4 py-2.5">Queue</th>
                    <th className="px-4 py-2.5 text-right">Actions</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-subtle/70">
              {(listQ.data?.items ?? []).map((b) => (
                <tr key={b.id} className="hover:bg-surface-alt/50">
                  <td className="px-4 py-3 font-medium text-ink">
                    {b.workstationName}
                    {b.bridgeVersion && (
                      <div className="font-mono text-[11px] text-muted">v{b.bridgeVersion}</div>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <Badge dot tone={b.online ? "success" : "neutral"}>
                      {b.online ? "ONLINE" : "OFFLINE"}
                    </Badge>
                  </td>
                  <td className="px-4 py-3">
                    <Badge dot tone={b.slk20rConnected ? "success" : "neutral"}>
                      {b.slk20rConnected ? "Connected" : "Unplugged"}
                    </Badge>
                  </td>
                  <td className="px-4 py-3">
                    <Badge dot tone={b.status === "ACTIVE" ? "success" : "danger"}>
                      {b.status}
                    </Badge>
                  </td>
                  {canConfigure && (
                    <>
                      <td className="px-4 py-3 font-mono text-[11px] text-muted">
                        {b.watchedPhotoDir ?? "—"}
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] text-muted">
                        {b.watchedXrayDir ?? "—"}
                      </td>
                      <td className="px-4 py-3 font-mono text-ink tabular-nums">
                        {b.pendingQueueCount ?? 0}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        <div className="inline-flex gap-1.5">
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => {
                              setEditTarget(b);
                              setEditPhotoDir(b.watchedPhotoDir ?? "");
                              setEditXrayDir(b.watchedXrayDir ?? "");
                            }}
                          >
                            Folders
                          </Button>
                          {b.status === "ACTIVE" && (
                            <Button
                              size="sm"
                              variant="danger"
                              onClick={() => updateMut.mutate({ id: b.id, status: "REVOKED" })}
                            >
                              Revoke
                            </Button>
                          )}
                        </div>
                      </td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Modal
        open={regOpen}
        title="Register Bridge Workstation"
        onClose={() => setRegOpen(false)}
      >
        <form onSubmit={onRegisterSubmit} className="space-y-3.5">
          <Input
            label="Workstation Name (e.g. IT-PC-1)"
            value={wsName}
            onChange={(e) => setWsName(e.target.value)}
            required
          />
          <Input
            label="Photo Watched Folder (Optional)"
            placeholder="e.g. D:\AlDoha_Scans\Photos"
            value={photoDir}
            onChange={(e) => setPhotoDir(e.target.value)}
          />
          <Input
            label="X-Ray Watched Folder (Optional)"
            placeholder="e.g. D:\AlDoha_Scans\XRays"
            value={xrayDir}
            onChange={(e) => setXrayDir(e.target.value)}
          />
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="secondary" onClick={() => setRegOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={registerMut.isPending}>
              Register &amp; Generate Token
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(editTarget)}
        title={`Update Watched Folders — ${editTarget?.workstationName ?? ""}`}
        onClose={() => setEditTarget(null)}
      >
        <form onSubmit={onEditSubmit} className="space-y-3.5">
          <Input
            label="Photo Watched Folder"
            value={editPhotoDir}
            onChange={(e) => setEditPhotoDir(e.target.value)}
          />
          <Input
            label="X-Ray Watched Folder"
            value={editXrayDir}
            onChange={(e) => setEditXrayDir(e.target.value)}
          />
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="secondary" onClick={() => setEditTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={updateMut.isPending}>
              Save Folders
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
