import { useState, type ChangeEvent, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ATTACHMENT_COMPUTED_STATUSES,
  PERMISSIONS,
  type AttachmentComputedStatus,
  type AttachmentType,
} from "@aldoha/shared";
import { apiFetch } from "../lib/api";
import { useAuth } from "../lib/authContext";
import { Alert, Badge, Button, Card, Input, Modal, Select } from "../components/ui/Primitives";

interface AttachmentRow {
  id: string;
  caseId: string;
  regNo: string;
  regDate: string;
  patientCode: string;
  patientName: string;
  passportNo: string;
  attachmentType: AttachmentType;
  computedStatus: AttachmentComputedStatus;
  activeVersionId: string | null;
  activeVersion: {
    id: string;
    versionNo: number;
    mimeType: string;
    byteSize: number;
    verificationStatus: string;
    rejectionReason: string | null;
    createdAt: string;
  } | null;
}

function statusTone(s: AttachmentComputedStatus) {
  if (s === "VERIFIED") return "success";
  if (s === "UPLOADED") return "warning";
  if (s === "REJECTED" || s === "UPLOAD_FAILED") return "danger";
  return "neutral";
}

export function AttachmentManagementPage({
  attachmentType,
}: {
  attachmentType: AttachmentType;
}) {
  const { hasPermission } = useAuth();
  const qc = useQueryClient();
  const [searchParams] = useSearchParams();

  const [q, setQ] = useState(() => searchParams.get("q") ?? "");
  const [status, setStatus] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [viewTarget, setViewTarget] = useState<AttachmentRow | null>(null);
  const [rejectTarget, setRejectTarget] = useState<{ versionId: string; regNo: string } | null>(
    null
  );
  const [rejectReason, setRejectReason] = useState("");
  const [capturingRegNo, setCapturingRegNo] = useState<string | null>(null);
  const [capturePreview, setCapturePreview] = useState<{
    regNo: string;
    patientName: string;
    previewBase64Png: string;
    synced: boolean;
    sha256Hex: string;
  } | null>(null);

  const title =
    attachmentType === "PHOTO"
      ? "Photo Management"
      : attachmentType === "FINGERPRINT"
        ? "Fingerprint Management"
        : "X-Ray Management";

  const canUpload = hasPermission(PERMISSIONS.ATTACHMENT_UPLOAD);
  const canVerify = hasPermission(PERMISSIONS.ATTACHMENT_VERIFY);
  const canUploadType = canUpload && (attachmentType !== "XRAY" || canVerify);
  const canViewContent = attachmentType !== "XRAY" || canVerify;

  const listQ = useQuery({
    queryKey: ["attachments", attachmentType, q, status],
    queryFn: () => {
      const p = new URLSearchParams({ type: attachmentType });
      if (q.trim()) p.set("q", q.trim());
      if (status) p.set("status", status);
      return apiFetch<{ items: AttachmentRow[] }>(`/api/attachments?${p.toString()}`);
    },
  });

  const verifyMut = useMutation({
    mutationFn: ({
      versionId,
      nextStatus,
      reason,
    }: {
      versionId: string;
      nextStatus: "VERIFIED" | "REJECTED";
      reason?: string;
    }) =>
      apiFetch(`/api/attachments/versions/${versionId}/verify`, {
        method: "PATCH",
        body: JSON.stringify({ status: nextStatus, rejectionReason: reason }),
      }),
    onSuccess: () => {
      setErr(null);
      setRejectTarget(null);
      setRejectReason("");
      void qc.invalidateQueries({ queryKey: ["attachments", attachmentType] });
    },
    onError: (e: Error) => setErr(e.message),
  });

  async function handleUpload(caseId: string, e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setErr(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      await apiFetch(`/api/attachments/cases/${caseId}/${attachmentType}/upload`, {
        method: "POST",
        body: fd,
      });
      await qc.invalidateQueries({ queryKey: ["attachments", attachmentType] });
    } catch (uploadErr) {
      setErr(uploadErr instanceof Error ? uploadErr.message : "Upload failed");
    }
  }

  async function handleSlk20rCapture(row: AttachmentRow) {
    setErr(null);
    setCapturingRegNo(row.regNo);
    try {
      const ticketRes = await apiFetch<{
        captureTicket: string;
        bridgeUrl: string;
      }>("/api/bridge/capture-tickets", {
        method: "POST",
        body: JSON.stringify({ caseId: row.caseId }),
      });

      const localRes = await fetch(ticketRes.bridgeUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ captureTicket: ticketRes.captureTicket }),
      });

      const localData = (await localRes.json()) as {
        ok?: boolean;
        error?: string;
        previewBase64Png?: string;
        synced?: boolean;
        sha256Hex?: string;
      };

      if (!localRes.ok || !localData.ok || !localData.previewBase64Png) {
        throw new Error(localData.error ?? "SLK20R capture failed on local Bridge.");
      }

      setCapturePreview({
        regNo: row.regNo,
        patientName: row.patientName,
        previewBase64Png: localData.previewBase64Png,
        synced: Boolean(localData.synced),
        sha256Hex: localData.sha256Hex ?? "",
      });
      await qc.invalidateQueries({ queryKey: ["attachments", attachmentType] });
    } catch (capErr) {
      setErr(
        capErr instanceof Error
          ? `${capErr.message} (Ensure AL Doha Bridge Service is running on this PC)`
          : "SLK20R capture failed"
      );
    } finally {
      setCapturingRegNo(null);
    }
  }

  function onRejectSubmit(e: FormEvent) {
    e.preventDefault();
    if (!rejectTarget) return;
    verifyMut.mutate({
      versionId: rejectTarget.versionId,
      nextStatus: "REJECTED",
      reason: rejectReason,
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-bold text-ink">{title}</h1>
          <p className="text-xs text-muted">
            Images remain hidden by default until explicitly opened. Uploaded &ne; Verified.
          </p>
        </div>
      </div>

      {err && <Alert tone="danger">{err}</Alert>}

      <Card>
        <div className="grid gap-3 sm:grid-cols-3">
          <Input
            label="Search (Reg No / Name / Passport / Patient ID)"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search..."
          />
          <Select
            label="Attachment Status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="">All Statuses</option>
            {ATTACHMENT_COMPUTED_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </Select>
          <div className="flex items-end">
            <Button
              variant="secondary"
              onClick={() => {
                setQ("");
                setStatus("");
              }}
            >
              Reset
            </Button>
          </div>
        </div>
      </Card>

      <Card>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-subtle text-muted">
              <tr>
                <th className="py-2 pr-3">Reg. No</th>
                <th className="py-2 pr-3">Patient ID</th>
                <th className="py-2 pr-3">Patient Name</th>
                <th className="py-2 pr-3">Passport No</th>
                <th className="py-2 pr-3">Reg Date</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 pr-3">Version</th>
                <th className="py-2">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-subtle">
              {(listQ.data?.items ?? []).map((row) => (
                <tr key={row.id}>
                  <td className="py-2 pr-3 font-semibold">{row.regNo}</td>
                  <td className="py-2 pr-3 font-mono">{row.patientCode}</td>
                  <td className="py-2 pr-3">{row.patientName}</td>
                  <td className="py-2 pr-3 font-mono">{row.passportNo}</td>
                  <td className="py-2 pr-3">{row.regDate}</td>
                  <td className="py-2 pr-3">
                    <Badge tone={statusTone(row.computedStatus)}>
                      {row.computedStatus}
                    </Badge>
                  </td>
                  <td className="py-2 pr-3">
                    {row.activeVersion ? `v${row.activeVersion.versionNo}` : "—"}
                  </td>
                  <td className="flex flex-wrap items-center gap-1.5 py-2">
                    {canUploadType && attachmentType === "FINGERPRINT" && (
                      <Button
                        size="sm"
                        disabled={capturingRegNo === row.regNo}
                        onClick={() => void handleSlk20rCapture(row)}
                      >
                        {capturingRegNo === row.regNo ? "Place Finger..." : "Capture SLK20R"}
                      </Button>
                    )}

                    {canUploadType && attachmentType !== "FINGERPRINT" && (
                      <label className="cursor-pointer rounded border border-subtle bg-surface-alt px-2 py-1 text-xs font-medium hover:bg-app">
                        {row.activeVersionId ? "Replace" : "Upload"}
                        <input
                          type="file"
                          accept={attachmentType === "XRAY" ? "image/*,.pdf" : "image/*"}
                          className="hidden"
                          onChange={(e) => void handleUpload(row.caseId, e)}
                        />
                      </label>
                    )}

                    {canViewContent && row.activeVersionId && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => setViewTarget(row)}
                      >
                        View
                      </Button>
                    )}

                    {canVerify &&
                      row.activeVersion &&
                      row.activeVersion.verificationStatus !== "VERIFIED" && (
                        <Button
                          size="sm"
                          onClick={() =>
                            verifyMut.mutate({
                              versionId: row.activeVersion!.id,
                              nextStatus: "VERIFIED",
                            })
                          }
                        >
                          Verify
                        </Button>
                      )}

                    {canVerify &&
                      row.activeVersion &&
                      row.activeVersion.verificationStatus !== "REJECTED" && (
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() =>
                            setRejectTarget({
                              versionId: row.activeVersion!.id,
                              regNo: row.regNo,
                            })
                          }
                        >
                          Reject
                        </Button>
                      )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Modal
        open={Boolean(viewTarget)}
        title={`${attachmentType} Preview — ${viewTarget?.regNo ?? ""} (${viewTarget?.patientName ?? ""})`}
        onClose={() => setViewTarget(null)}
      >
        {viewTarget?.activeVersionId && (
          <div className="space-y-3">
            {viewTarget.activeVersion?.mimeType === "application/pdf" ? (
              <a
                href={`/api/attachments/versions/${viewTarget.activeVersionId}/content`}
                target="_blank"
                rel="noreferrer"
                className="text-sm text-accent underline"
              >
                Open X-Ray PDF in New Tab
              </a>
            ) : (
              <img
                src={`/api/attachments/versions/${viewTarget.activeVersionId}/content`}
                alt={viewTarget.regNo}
                className="mx-auto max-h-96 rounded border border-subtle object-contain"
              />
            )}
            <div className="flex justify-between text-xs text-muted">
              <span>
                v{viewTarget.activeVersion?.versionNo} &middot;{" "}
                {viewTarget.activeVersion?.mimeType} &middot;{" "}
                {Math.round((viewTarget.activeVersion?.byteSize ?? 0) / 1024)} KB
              </span>
              <Badge tone={statusTone(viewTarget.computedStatus)}>
                {viewTarget.computedStatus}
              </Badge>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(capturePreview)}
        title={`SLK20R Fingerprint Captured — ${capturePreview?.regNo ?? ""} (${capturePreview?.patientName ?? ""})`}
        onClose={() => setCapturePreview(null)}
      >
        {capturePreview && (
          <div className="space-y-3">
            <img
              src={`data:image/png;base64,${capturePreview.previewBase64Png}`}
              alt="SLK20R Fingerprint"
              className="mx-auto max-h-72 rounded border border-subtle bg-white p-2 object-contain"
            />
            <div className="flex items-center justify-between text-xs">
              <span className="font-mono text-muted">
                SHA-256: {capturePreview.sha256Hex.slice(0, 16)}...
              </span>
              <Badge tone={capturePreview.synced ? "success" : "warning"}>
                {capturePreview.synced
                  ? "Synced to Server (UPLOADED)"
                  : "Queued Offline in Bridge Outbox"}
              </Badge>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(rejectTarget)}
        title={`Reject ${attachmentType} (${rejectTarget?.regNo ?? ""})`}
        onClose={() => setRejectTarget(null)}
      >
        <form onSubmit={onRejectSubmit} className="space-y-3">
          <Input
            label="Rejection Reason"
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
            required
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setRejectTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="danger" disabled={verifyMut.isPending}>
              Confirm Reject
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
