import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  PERMISSIONS,
  REPORT_FORMAT_CODES,
  REPORT_FORMAT_LABELS,
  type ReportFormatCode,
} from "@aldoha/shared";
import { apiFetch } from "../../lib/api";
import { useAuth } from "../../lib/authContext";
import { Alert, Badge, Button, Input, Modal } from "../ui/Primitives";

export function PrintDeliveryModal({
  caseId,
  regNo,
  open,
  onClose,
}: {
  caseId: string | null;
  regNo: string;
  open: boolean;
  onClose: () => void;
}) {
  const { hasPermission } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const [err, setErr] = useState<string | null>(null);
  const [receivedByName, setReceivedByName] = useState("");
  const [receiverPhone, setReceiverPhone] = useState("");
  const [notes, setNotes] = useState("");

  const snapshotsQ = useQuery({
    queryKey: ["print", "case-snapshots", caseId],
    enabled: open && Boolean(caseId),
    queryFn: () =>
      apiFetch<{
        caseId: string;
        regNo: string;
        caseStatus: string;
        snapshots: Array<{
          id: string;
          formatCode: ReportFormatCode;
          snapshotVersion: number;
          issuedAt: string;
          issuedBy: string | null;
          printCount: number;
        }>;
        deliveryEvents: Array<{
          id: string;
          deliveredAt: string;
          deliveredBy: string | null;
          receivedByName: string;
          receiverPhone: string | null;
        }>;
      }>(`/api/print/cases/${caseId}/snapshots`),
  });

  const issueMut = useMutation({
    mutationFn: (formatCode: ReportFormatCode) =>
      apiFetch<{ id: string }>(`/api/print/cases/${caseId}/snapshots`, {
        method: "POST",
        body: JSON.stringify({ formatCode }),
      }),
    onSuccess: (res) => {
      setErr(null);
      void qc.invalidateQueries({ queryKey: ["cases"] });
      void qc.invalidateQueries({ queryKey: ["print", "case-snapshots", caseId] });
      onClose();
      navigate(`/print/snapshots/${res.id}`);
    },
    onError: (e: Error) => setErr(e.message),
  });

  const deliverMut = useMutation({
    mutationFn: () =>
      apiFetch(`/api/print/cases/${caseId}/deliver`, {
        method: "POST",
        body: JSON.stringify({
          receivedByName,
          receiverPhone: receiverPhone || null,
          notes: notes || null,
        }),
      }),
    onSuccess: () => {
      setErr(null);
      setReceivedByName("");
      setReceiverPhone("");
      setNotes("");
      void qc.invalidateQueries({ queryKey: ["cases"] });
      void qc.invalidateQueries({ queryKey: ["dashboard", "summary"] });
      void qc.invalidateQueries({ queryKey: ["print", "case-snapshots", caseId] });
    },
    onError: (e: Error) => setErr(e.message),
  });

  function canPrintFormat(fmt: ReportFormatCode): boolean {
    if (fmt === "ONLINE_SIGN") return hasPermission(PERMISSIONS.PRINT_SIGNED);
    if (fmt === "MONEY_RECEIPT") return hasPermission(PERMISSIONS.PRINT_RECEIPT);
    return hasPermission(PERMISSIONS.PRINT_STANDARD);
  }

  function onDeliverSubmit(e: FormEvent) {
    e.preventDefault();
    deliverMut.mutate();
  }

  return (
    <Modal open={open} title={`Print & Delivery — ${regNo}`} onClose={onClose}>
      <div className="space-y-4 text-sm">
        {err && <Alert tone="danger">{err}</Alert>}

        <div>
          <div className="mb-2 text-xs font-semibold uppercase text-muted">
            Issue &amp; Print Blank-A4 Format
          </div>
          <div className="flex flex-wrap gap-2">
            {REPORT_FORMAT_CODES.filter(canPrintFormat).map((fmt) => (
              <Button
                key={fmt}
                size="sm"
                disabled={issueMut.isPending}
                onClick={() => issueMut.mutate(fmt)}
              >
                {REPORT_FORMAT_LABELS[fmt]}
              </Button>
            ))}
          </div>
        </div>

        {(snapshotsQ.data?.snapshots.length ?? 0) > 0 && (
          <div>
            <div className="mb-1 text-xs font-semibold uppercase text-muted">
              Issued Snapshots (Immutable Reprints)
            </div>
            <div className="max-h-36 space-y-1 overflow-y-auto rounded border border-subtle p-2 text-xs">
              {snapshotsQ.data!.snapshots.map((s) => (
                <div key={s.id} className="flex items-center justify-between gap-2">
                  <span>
                    <strong>{REPORT_FORMAT_LABELS[s.formatCode]}</strong> v{s.snapshotVersion}{" "}
                    &middot; {new Date(s.issuedAt).toLocaleString()} ({s.printCount} print(s))
                  </span>
                  {canPrintFormat(s.formatCode) && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        onClose();
                        navigate(`/print/snapshots/${s.id}`);
                      }}
                    >
                      Reprint
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        <hr className="border-subtle" />

        <div>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold uppercase text-muted">
              Delivery Confirmation
            </span>
            <Badge
              tone={
                snapshotsQ.data?.caseStatus === "DELIVERED" ? "success" : "neutral"
              }
            >
              {snapshotsQ.data?.caseStatus ?? "PENDING"}
            </Badge>
          </div>

          {(snapshotsQ.data?.deliveryEvents.length ?? 0) > 0 && (
            <div className="mb-2 rounded border border-subtle bg-surface-alt p-2 text-xs">
              Last Delivered to{" "}
              <strong>{snapshotsQ.data!.deliveryEvents[0]!.receivedByName}</strong> on{" "}
              {new Date(snapshotsQ.data!.deliveryEvents[0]!.deliveredAt).toLocaleString()}
            </div>
          )}

          {hasPermission(PERMISSIONS.DELIVERY_CONFIRM) && (
            <form onSubmit={onDeliverSubmit} className="space-y-2">
              <Input
                label="Received By (Name)"
                value={receivedByName}
                onChange={(e) => setReceivedByName(e.target.value)}
                required
              />
              <Input
                label="Receiver Phone (Optional)"
                value={receiverPhone}
                onChange={(e) => setReceiverPhone(e.target.value)}
              />
              <Input
                label="Handover Notes (Optional)"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
              <div className="flex justify-end">
                <Button type="submit" variant="secondary" disabled={deliverMut.isPending}>
                  Confirm Delivery
                </Button>
              </div>
            </form>
          )}
        </div>
      </div>
    </Modal>
  );
}
