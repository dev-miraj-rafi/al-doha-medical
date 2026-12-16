import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ATTACHMENT_COMPUTED_STATUSES,
  CASE_STATUSES,
  PERMISSIONS,
  type AttachmentComputedStatus,
} from "@aldoha/shared";
import { apiFetch } from "../lib/api";
import { useAuth } from "../lib/authContext";
import { Alert, Badge, Button, Card, Input, Modal, Select } from "../components/ui/Primitives";
import { PrintDeliveryModal } from "../components/print/PrintDeliveryModal";

interface ReportRow {
  id: string;
  patientName: string;
  passportNo: string;
  patientCode: string;
  regNo: string;
  countryName: string;
  medicalTypeName: string | null;
  regDate: string;
  reportDate: string;
  referenceName: string | null;
  photoStatus: AttachmentComputedStatus;
  fingerprintStatus: AttachmentComputedStatus;
  xrayStatus: AttachmentComputedStatus;
  caseStatus: string;
  deliveryStatus: string;
}

function attBadgeTone(s: AttachmentComputedStatus) {
  if (s === "VERIFIED") return "success";
  if (s === "UPLOADED") return "warning";
  if (s === "REJECTED" || s === "UPLOAD_FAILED") return "danger";
  return "neutral";
}

export function ReportListPage() {
  const { hasPermission } = useAuth();
  const qc = useQueryClient();

  const [q, setQ] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [countryId, setCountryId] = useState("");
  const [medicalTypeId, setMedicalTypeId] = useState("");
  const [agencyId, setAgencyId] = useState("");
  const [referenceId, setReferenceId] = useState("");
  const [caseStatus, setCaseStatus] = useState("");
  const [attachmentStatus, setAttachmentStatus] = useState("");

  const [archiveTarget, setArchiveTarget] = useState<{ id: string; regNo: string } | null>(
    null
  );
  const [printTarget, setPrintTarget] = useState<{ id: string; regNo: string } | null>(null);
  const [archiveAction, setArchiveAction] = useState<"ARCHIVED" | "CANCELLED">("ARCHIVED");
  const [archiveReason, setArchiveReason] = useState("");
  const [err, setErr] = useState<string | null>(null);

  const countriesQ = useQuery({
    queryKey: ["master", "countries"],
    queryFn: () =>
      apiFetch<{ items: Array<{ id: string; name: string }> }>("/api/master/countries"),
  });
  const medTypesQ = useQuery({
    queryKey: ["master", "medical-types"],
    queryFn: () =>
      apiFetch<{ items: Array<{ id: string; name: string }> }>("/api/master/medical-types"),
  });
  const agenciesQ = useQuery({
    queryKey: ["master", "agencies"],
    queryFn: () =>
      apiFetch<{ items: Array<{ id: string; name: string }> }>("/api/master/agencies"),
  });
  const refsQ = useQuery({
    queryKey: ["master", "references"],
    queryFn: () =>
      apiFetch<{ items: Array<{ id: string; name: string }> }>("/api/master/references"),
  });

  const casesQ = useQuery({
    queryKey: [
      "cases",
      q,
      fromDate,
      toDate,
      countryId,
      medicalTypeId,
      agencyId,
      referenceId,
      caseStatus,
      attachmentStatus,
    ],
    queryFn: () => {
      const p = new URLSearchParams();
      if (q.trim()) p.set("q", q.trim());
      if (fromDate) p.set("fromDate", fromDate);
      if (toDate) p.set("toDate", toDate);
      if (countryId) p.set("countryId", countryId);
      if (medicalTypeId) p.set("medicalTypeId", medicalTypeId);
      if (agencyId) p.set("agencyId", agencyId);
      if (referenceId) p.set("referenceId", referenceId);
      if (caseStatus) p.set("caseStatus", caseStatus);
      if (attachmentStatus) p.set("attachmentStatus", attachmentStatus);
      return apiFetch<{ total: number; items: ReportRow[] }>(`/api/cases?${p.toString()}`);
    },
  });

  const archiveMut = useMutation({
    mutationFn: () =>
      apiFetch(`/api/cases/${archiveTarget!.id}/archive`, {
        method: "PATCH",
        body: JSON.stringify({ status: archiveAction, reason: archiveReason }),
      }),
    onSuccess: () => {
      setErr(null);
      setArchiveTarget(null);
      setArchiveReason("");
      void qc.invalidateQueries({ queryKey: ["cases"] });
    },
    onError: (e: Error) => setErr(e.message),
  });

  function onArchiveSubmit(e: FormEvent) {
    e.preventDefault();
    archiveMut.mutate();
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-bold text-ink">Main Report List</h1>
          <p className="text-xs text-muted">
            {casesQ.data ? `${casesQ.data.total} case(s) found` : "Loading cases..."}
          </p>
        </div>
        {hasPermission(PERMISSIONS.CASE_CREATE) && (
          <Link to="/patients/new">
            <Button>Add New Patient</Button>
          </Link>
        )}
      </div>

      {err && <Alert tone="danger">{err}</Alert>}

      <Card>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Input
            label="Search (Name / Passport / ID / Reg No)"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search..."
          />
          <Input
            label="From Date"
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
          />
          <Input
            label="To Date"
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
          />
          <Select
            label="Country"
            value={countryId}
            onChange={(e) => setCountryId(e.target.value)}
          >
            <option value="">All Countries</option>
            {(countriesQ.data?.items ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
          <Select
            label="Medical Type"
            value={medicalTypeId}
            onChange={(e) => setMedicalTypeId(e.target.value)}
          >
            <option value="">All Types</option>
            {(medTypesQ.data?.items ?? []).map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </Select>
          <Select
            label="Agency"
            value={agencyId}
            onChange={(e) => setAgencyId(e.target.value)}
          >
            <option value="">All Agencies</option>
            {(agenciesQ.data?.items ?? []).map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </Select>
          <Select
            label="Reference"
            value={referenceId}
            onChange={(e) => setReferenceId(e.target.value)}
          >
            <option value="">All References</option>
            {(refsQ.data?.items ?? []).map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </Select>
          <Select
            label="Case Status"
            value={caseStatus}
            onChange={(e) => setCaseStatus(e.target.value)}
          >
            <option value="">All Statuses</option>
            {CASE_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </Select>
          <Select
            label="Attachment Status"
            value={attachmentStatus}
            onChange={(e) => setAttachmentStatus(e.target.value)}
          >
            <option value="">All Attachments</option>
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
                setFromDate("");
                setToDate("");
                setCountryId("");
                setMedicalTypeId("");
                setAgencyId("");
                setReferenceId("");
                setCaseStatus("");
                setAttachmentStatus("");
              }}
            >
              Reset Filters
            </Button>
          </div>
        </div>
      </Card>

      <Card>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-subtle text-muted">
              <tr>
                <th className="py-2 pr-3">Patient Name</th>
                <th className="py-2 pr-3">Passport No</th>
                <th className="py-2 pr-3">Patient ID</th>
                <th className="py-2 pr-3">Reg. No</th>
                <th className="py-2 pr-3">Country</th>
                <th className="py-2 pr-3">Medical Type</th>
                <th className="py-2 pr-3">Reg Date</th>
                <th className="py-2 pr-3">Report Date</th>
                <th className="py-2 pr-3">Reference</th>
                <th className="py-2 pr-3">Photo</th>
                <th className="py-2 pr-3">Fingerprint</th>
                <th className="py-2 pr-3">X-Ray</th>
                <th className="py-2 pr-3">Report Status</th>
                <th className="py-2 pr-3">Delivery</th>
                <th className="py-2">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-subtle">
              {(casesQ.data?.items ?? []).map((r) => (
                <tr key={r.id}>
                  <td className="py-2 pr-3 font-medium text-ink">{r.patientName}</td>
                  <td className="py-2 pr-3 font-mono">{r.passportNo}</td>
                  <td className="py-2 pr-3 font-mono">{r.patientCode}</td>
                  <td className="py-2 pr-3 font-semibold">{r.regNo}</td>
                  <td className="py-2 pr-3">{r.countryName}</td>
                  <td className="py-2 pr-3">{r.medicalTypeName ?? "—"}</td>
                  <td className="py-2 pr-3">{r.regDate}</td>
                  <td className="py-2 pr-3">{r.reportDate}</td>
                  <td className="py-2 pr-3">{r.referenceName ?? "—"}</td>
                  <td className="py-2 pr-3">
                    <Badge tone={attBadgeTone(r.photoStatus)}>{r.photoStatus}</Badge>
                  </td>
                  <td className="py-2 pr-3">
                    <Badge tone={attBadgeTone(r.fingerprintStatus)}>
                      {r.fingerprintStatus}
                    </Badge>
                  </td>
                  <td className="py-2 pr-3">
                    <Badge tone={attBadgeTone(r.xrayStatus)}>{r.xrayStatus}</Badge>
                  </td>
                  <td className="py-2 pr-3">
                    <Badge tone="neutral">{r.caseStatus}</Badge>
                  </td>
                  <td className="py-2 pr-3">
                    <Badge tone={r.deliveryStatus === "DELIVERED" ? "success" : "neutral"}>
                      {r.deliveryStatus}
                    </Badge>
                  </td>
                  <td className="flex gap-1.5 py-2">
                    <Link to={`/reports/${r.id}/edit`}>
                      <Button size="sm" variant="secondary">
                        View / Edit
                      </Button>
                    </Link>
                    {hasPermission(PERMISSIONS.ATTACHMENT_VIEW) && (
                      <Link to={`/attachments/photos?q=${encodeURIComponent(r.regNo)}`}>
                        <Button size="sm" variant="secondary">
                          Attachments
                        </Button>
                      </Link>
                    )}
                    <Button
                      size="sm"
                      onClick={() => setPrintTarget({ id: r.id, regNo: r.regNo })}
                    >
                      Print
                    </Button>
                    {hasPermission(PERMISSIONS.CASE_ARCHIVE) && (
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={() => setArchiveTarget({ id: r.id, regNo: r.regNo })}
                      >
                        Archive
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <PrintDeliveryModal
        caseId={printTarget?.id ?? null}
        regNo={printTarget?.regNo ?? ""}
        open={Boolean(printTarget)}
        onClose={() => setPrintTarget(null)}
      />

      <Modal
        open={Boolean(archiveTarget)}
        title={`Archive / Cancel Case (${archiveTarget?.regNo ?? ""})`}
        onClose={() => setArchiveTarget(null)}
      >
        <form onSubmit={onArchiveSubmit} className="space-y-3">
          <Select
            label="Action"
            value={archiveAction}
            onChange={(e) => setArchiveAction(e.target.value as "ARCHIVED" | "CANCELLED")}
          >
            <option value="ARCHIVED">Archive Case</option>
            <option value="CANCELLED">Cancel Case</option>
          </Select>
          <Input
            label="Reason (Required for Audit Log)"
            value={archiveReason}
            onChange={(e) => setArchiveReason(e.target.value)}
            required
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setArchiveTarget(null)}>
              Close
            </Button>
            <Button type="submit" variant="danger" disabled={archiveMut.isPending}>
              Confirm
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
