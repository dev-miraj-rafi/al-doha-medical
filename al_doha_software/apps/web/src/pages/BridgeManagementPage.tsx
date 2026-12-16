import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PERMISSIONS } from "@aldoha/shared";
import { apiFetch } from "../lib/api";
import { useAuth } from "../lib/authContext";
import { Alert, Badge, Button, Card, Input, Modal } from "../components/ui/Primitives";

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

export function BridgeManagementPage() {
  const { hasPermission } = useAuth();
  const qc = useQueryClient();
  const canConfigure = hasPermission(PERMISSIONS.SYSTEM_HEALTH_CONFIGURE);

  const [err, setErr] = useState<string | null>(null);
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

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-bold text-ink">AL Doha Windows Bridge &amp; Devices</h1>
          <p className="text-xs text-muted">
            Workstation hardware status, SLK20R sensor, and watched Photo/X-Ray folders.
          </p>
        </div>
        {canConfigure && (
          <Button onClick={() => setRegOpen(true)}>Register Bridge Workstation</Button>
        )}
      </div>

      {err && <Alert tone="danger">{err}</Alert>}

      {createdCreds && (
        <Alert tone="info">
          <div className="space-y-2 text-xs">
            <div className="font-semibold">
              Workstation &quot;{createdCreds.workstationName}&quot; registered. Copy &amp; run
              this one-time command on that Windows PC (stores secrets in Windows DPAPI):
            </div>
            <pre className="overflow-x-auto rounded bg-surface p-2 font-mono text-[11px] text-ink">
              {`ALDoha.Bridge.Service.exe --configure --api-url ${window.location.origin} --origin ${window.location.origin} --token ${createdCreds.rawApiToken} --capture-secret ${createdCreds.captureSecret}${createdCreds.watchedPhotoDir ? ` --photo-dir "${createdCreds.watchedPhotoDir}"` : ""}${createdCreds.watchedXrayDir ? ` --xray-dir "${createdCreds.watchedXrayDir}"` : ""}`}
            </pre>
            <Button size="sm" variant="secondary" onClick={() => setCreatedCreds(null)}>
              Dismiss Credentials
            </Button>
          </div>
        </Alert>
      )}

      <Card>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-subtle text-muted">
              <tr>
                <th className="py-2 pr-3">Workstation</th>
                <th className="py-2 pr-3">Connection</th>
                <th className="py-2 pr-3">SLK20R</th>
                <th className="py-2 pr-3">Status</th>
                {canConfigure && (
                  <>
                    <th className="py-2 pr-3">Photo Folder</th>
                    <th className="py-2 pr-3">X-Ray Folder</th>
                    <th className="py-2 pr-3">Queue</th>
                    <th className="py-2">Actions</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-subtle">
              {(listQ.data?.items ?? []).map((b) => (
                <tr key={b.id}>
                  <td className="py-2 pr-3 font-medium">
                    {b.workstationName}
                    {b.bridgeVersion && (
                      <div className="text-[11px] text-muted">v{b.bridgeVersion}</div>
                    )}
                  </td>
                  <td className="py-2 pr-3">
                    <Badge tone={b.online ? "success" : "neutral"}>
                      {b.online ? "ONLINE" : "OFFLINE"}
                    </Badge>
                  </td>
                  <td className="py-2 pr-3">
                    <Badge tone={b.slk20rConnected ? "success" : "neutral"}>
                      {b.slk20rConnected ? "Connected" : "Unplugged"}
                    </Badge>
                  </td>
                  <td className="py-2 pr-3">
                    <Badge tone={b.status === "ACTIVE" ? "success" : "danger"}>
                      {b.status}
                    </Badge>
                  </td>
                  {canConfigure && (
                    <>
                      <td className="py-2 pr-3 font-mono text-[11px]">
                        {b.watchedPhotoDir ?? "—"}
                      </td>
                      <td className="py-2 pr-3 font-mono text-[11px]">
                        {b.watchedXrayDir ?? "—"}
                      </td>
                      <td className="py-2 pr-3">{b.pendingQueueCount ?? 0}</td>
                      <td className="flex gap-1.5 py-2">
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
        <form onSubmit={onRegisterSubmit} className="space-y-3">
          <Input
            label="Workstation Name (e.g. Reception-PC-1)"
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
          <div className="flex justify-end gap-2">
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
        <form onSubmit={onEditSubmit} className="space-y-3">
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
          <div className="flex justify-end gap-2">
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
