import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BLOOD_GROUP_OPTIONS,
  calculateAgeAtRegDate,
  calculateExpiryDate,
  GENDER_OPTIONS,
  LEPROSY_OPTIONS,
  MARITAL_STATUS_OPTIONS,
  MEDICAL_STATUSES,
  PERMISSIONS,
  PREGNANCY_OPTIONS,
  TOXICOLOGY_OPTIONS,
  TPHA_OPTIONS,
  VDRL_OPTIONS,
  type AttachmentComputedStatus,
  type AttachmentType,
} from "@aldoha/shared";
import { apiFetch } from "../lib/api";
import { useAuth } from "../lib/authContext";
import { Alert, Badge, Button, Card } from "../components/ui/Primitives";
import { PrintDeliveryModal } from "../components/print/PrintDeliveryModal";

interface FormState {
  existingPatientId: string;
  regNo: string;
  regDate: string;
  expiryDate: string;
  countryId: string;
  medicalTypeId: string;
  agencyId: string;
  referenceId: string;
  companyName: string;
  fullName: string;
  fatherName: string;
  motherName: string;
  passportNo: string;
  dateOfBirth: string;
  ageYears: string;
  maritalStatus: string;
  religion: string;
  nationality: string;
  passportIssueDate: string;
  passportIssuePlace: string;
  gender: string;
  heightCm: string;
  weightKg: string;
  bp: string;
  pulseBpm: string;
  urineSugar: string;
  urineAlbumin: string;
  malaria: string;
  microfilaria: string;
  bloodGroup: string;
  haemoglobin: string;
  rbs: string;
  sBilirubin: string;
  sgpt: string;
  sgot: string;
  creatinine: string;
  hiv: string;
  hbsag: string;
  antiHcv: string;
  vdrl: string;
  tpha: string;
  pregnancy: string;
  opiates: string;
  amphetamine: string;
  cannabinoids: string;
  leprosy: string;
  chestXrayFinding: string;
  medicalStatus: string;
  remarks: string;
  receiptAmountText: string;
  receiptPaidText: string;
  receiptInWord: string;
  singleTestName: string;
  singleTestResult: string;
  singleTestComments: string;
  medicine1: string;
  medicine2: string;
  medicine3: string;
  medicine4: string;
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function emptyForm(): FormState {
  const reg = todayIso();
  return {
    existingPatientId: "",
    regNo: "",
    regDate: reg,
    expiryDate: calculateExpiryDate(reg),
    countryId: "",
    medicalTypeId: "",
    agencyId: "",
    referenceId: "",
    companyName: "",
    fullName: "",
    fatherName: "",
    motherName: "",
    passportNo: "",
    dateOfBirth: "",
    ageYears: "",
    maritalStatus: "UNMARRIED",
    religion: "",
    nationality: "BANGLADESHI",
    passportIssueDate: "",
    passportIssuePlace: "",
    gender: "MALE",
    heightCm: "",
    weightKg: "",
    bp: "",
    pulseBpm: "",
    urineSugar: "",
    urineAlbumin: "",
    malaria: "",
    microfilaria: "",
    bloodGroup: "",
    haemoglobin: "",
    rbs: "",
    sBilirubin: "",
    sgpt: "",
    sgot: "",
    creatinine: "",
    hiv: "",
    hbsag: "",
    antiHcv: "",
    vdrl: "NON-REACTIVE",
    tpha: "NEGATIVE",
    pregnancy: "NOT APPLICABLE",
    opiates: "NEGATIVE",
    amphetamine: "NEGATIVE",
    cannabinoids: "NEGATIVE",
    leprosy: "Not Applicable",
    chestXrayFinding: "",
    medicalStatus: "PENDING",
    remarks: "",
    receiptAmountText: "",
    receiptPaidText: "",
    receiptInWord: "",
    singleTestName: "",
    singleTestResult: "",
    singleTestComments: "",
    medicine1: "",
    medicine2: "",
    medicine3: "",
    medicine4: "",
  };
}

function statusTone(s: AttachmentComputedStatus) {
  if (s === "VERIFIED") return "success";
  if (s === "UPLOADED") return "warning";
  if (s === "REJECTED" || s === "UPLOAD_FAILED") return "danger";
  return "neutral";
}

export function CaseFormPage() {
  const { id } = useParams<{ id: string }>();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { hasPermission } = useAuth();

  const [form, setForm] = useState<FormState>(emptyForm);
  const [err, setErr] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [printModalOpen, setPrintModalOpen] = useState(false);

  const [regCheck, setRegCheck] = useState<{
    checkedRegNo: string;
    available: boolean;
    conflictName?: string;
  } | null>(null);

  const [dupPatient, setDupPatient] = useState<{
    id: string;
    patientCode: string;
    fullName: string;
    fatherName: string | null;
    motherName: string | null;
    dateOfBirth: string | null;
    gender: string;
    maritalStatus: string;
    religion: string | null;
    nationality: string;
    passportNo: string;
    passportIssueDate: string | null;
    passportIssuePlace: string | null;
    casesCount: number;
  } | null>(null);

  const countriesQ = useQuery({
    queryKey: ["master", "countries", "active"],
    queryFn: () =>
      apiFetch<{ items: Array<{ id: string; name: string }> }>(
        "/api/master/countries?activeOnly=true"
      ),
  });
  const agenciesQ = useQuery({
    queryKey: ["master", "agencies", "active"],
    queryFn: () =>
      apiFetch<{ items: Array<{ id: string; name: string }> }>(
        "/api/master/agencies?activeOnly=true"
      ),
  });
  const refsQ = useQuery({
    queryKey: ["master", "references", "active"],
    queryFn: () =>
      apiFetch<{ items: Array<{ id: string; name: string }> }>(
        "/api/master/references?activeOnly=true"
      ),
  });
  const medTypesQ = useQuery({
    queryKey: ["master", "medical-types", "active"],
    queryFn: () =>
      apiFetch<{ items: Array<{ id: string; name: string }> }>(
        "/api/master/medical-types?activeOnly=true"
      ),
  });

  const caseQ = useQuery({
    queryKey: ["cases", id],
    enabled: isEdit,
    queryFn: () =>
      apiFetch<{
        id: string;
        regNo: string;
        regDate: string;
        expiryDate: string | null;
        countryId: string;
        medicalTypeId: string | null;
        agencyId: string | null;
        referenceId: string | null;
        companyName: string | null;
        ageYears: number | null;
        medicalStatus: string;
        remarks: string | null;
        receiptAmountText: string | null;
        receiptPaidText: string | null;
        receiptInWord: string | null;
        caseStatus: string;
        patient: {
          id: string;
          patientCode: string;
          fullName: string;
          fatherName: string | null;
          motherName: string | null;
          dateOfBirth: string | null;
          gender: string;
          maritalStatus: string;
          religion: string | null;
          nationality: string;
        };
        passport: {
          passportNo: string;
          issueDate: string | null;
          issuePlace: string | null;
        };
        exam: {
          heightCm: string | null;
          weightKg: string | null;
          bp: string | null;
          pulseBpm: string | null;
          chestXrayFinding: string | null;
          urineSugar: string | null;
          urineAlbumin: string | null;
          malaria: string | null;
          microfilaria: string | null;
          bloodGroup: string | null;
          haemoglobin: string | null;
          rbs: string | null;
          sBilirubin: string | null;
          sgpt: string | null;
          sgot: string | null;
          creatinine: string | null;
          hiv: string | null;
          hbsag: string | null;
          antiHcv: string | null;
          vdrl: string;
          tpha: string;
          pregnancy: string;
          opiates: string;
          amphetamine: string;
          cannabinoids: string;
          leprosy: string;
          singleTestName: string | null;
          singleTestResult: string | null;
          singleTestComments: string | null;
          medicines: string[];
        } | null;
        attachments: Array<{
          attachmentType: AttachmentType;
          computedStatus: AttachmentComputedStatus;
          activeVersionId: string | null;
        }>;
      }>(`/api/cases/${id}`),
  });

  useEffect(() => {
    if (!caseQ.data) return;
    const c = caseQ.data;
    const ex = c.exam;
    const meds = Array.isArray(ex?.medicines) ? ex!.medicines : [];
    setForm({
      existingPatientId: c.patient.id,
      regNo: c.regNo,
      regDate: c.regDate,
      expiryDate: c.expiryDate ?? "",
      countryId: c.countryId,
      medicalTypeId: c.medicalTypeId ?? "",
      agencyId: c.agencyId ?? "",
      referenceId: c.referenceId ?? "",
      companyName: c.companyName ?? "",
      fullName: c.patient.fullName,
      fatherName: c.patient.fatherName ?? "",
      motherName: c.patient.motherName ?? "",
      passportNo: c.passport.passportNo,
      dateOfBirth: c.patient.dateOfBirth ?? "",
      ageYears: c.ageYears !== null ? String(c.ageYears) : "",
      maritalStatus: c.patient.maritalStatus,
      religion: c.patient.religion ?? "",
      nationality: c.patient.nationality,
      passportIssueDate: c.passport.issueDate ?? "",
      passportIssuePlace: c.passport.issuePlace ?? "",
      gender: c.patient.gender,
      heightCm: ex?.heightCm ?? "",
      weightKg: ex?.weightKg ?? "",
      bp: ex?.bp ?? "",
      pulseBpm: ex?.pulseBpm ?? "",
      urineSugar: ex?.urineSugar ?? "",
      urineAlbumin: ex?.urineAlbumin ?? "",
      malaria: ex?.malaria ?? "",
      microfilaria: ex?.microfilaria ?? "",
      bloodGroup: ex?.bloodGroup ?? "",
      haemoglobin: ex?.haemoglobin ?? "",
      rbs: ex?.rbs ?? "",
      sBilirubin: ex?.sBilirubin ?? "",
      sgpt: ex?.sgpt ?? "",
      sgot: ex?.sgot ?? "",
      creatinine: ex?.creatinine ?? "",
      hiv: ex?.hiv ?? "",
      hbsag: ex?.hbsag ?? "",
      antiHcv: ex?.antiHcv ?? "",
      vdrl: ex?.vdrl ?? "NON-REACTIVE",
      tpha: ex?.tpha ?? "NEGATIVE",
      pregnancy: ex?.pregnancy ?? "NOT APPLICABLE",
      opiates: ex?.opiates ?? "NEGATIVE",
      amphetamine: ex?.amphetamine ?? "NEGATIVE",
      cannabinoids: ex?.cannabinoids ?? "NEGATIVE",
      leprosy: ex?.leprosy ?? "Not Applicable",
      chestXrayFinding: ex?.chestXrayFinding ?? "",
      medicalStatus: c.medicalStatus,
      remarks: c.remarks ?? "",
      receiptAmountText: c.receiptAmountText ?? "",
      receiptPaidText: c.receiptPaidText ?? "",
      receiptInWord: c.receiptInWord ?? "",
      singleTestName: ex?.singleTestName ?? "",
      singleTestResult: ex?.singleTestResult ?? "",
      singleTestComments: ex?.singleTestComments ?? "",
      medicine1: meds[0] ?? "",
      medicine2: meds[1] ?? "",
      medicine3: meds[2] ?? "",
      medicine4: meds[3] ?? "",
    });
  }, [caseQ.data]);

  // Live REG. NO duplicate check (debounced 200ms)
  useEffect(() => {
    const trimmed = form.regNo.trim();
    if (trimmed.length < 2) {
      setRegCheck(null);
      return;
    }
    const timer = setTimeout(() => {
      const qs = new URLSearchParams({ regNo: trimmed });
      if (id) qs.set("excludeCaseId", id);
      void apiFetch<{
        available: boolean;
        normalizedRegNo: string;
        conflict?: { patientName: string };
      }>(`/api/cases/check-reg-no?${qs.toString()}`)
        .then((res) => {
          setRegCheck({
            checkedRegNo: res.normalizedRegNo,
            available: res.available,
            conflictName: res.conflict?.patientName,
          });
        })
        .catch(() => undefined);
    }, 200);
    return () => clearTimeout(timer);
  }, [form.regNo, id]);

  // Duplicate person check on Passport No + Nationality (create mode only)
  useEffect(() => {
    if (isEdit || form.existingPatientId) return;
    if (form.passportNo.trim().length < 4 || form.nationality.trim().length < 2) {
      setDupPatient(null);
      return;
    }
    const timer = setTimeout(() => {
      const qs = new URLSearchParams({
        passportNo: form.passportNo,
        nationality: form.nationality,
      });
      void apiFetch<{ duplicate: boolean; patient?: typeof dupPatient }>(
        `/api/patients/check-duplicate?${qs.toString()}`
      )
        .then((res) => setDupPatient(res.duplicate && res.patient ? res.patient : null))
        .catch(() => undefined);
    }, 300);
    return () => clearTimeout(timer);
  }, [form.passportNo, form.nationality, isEdit, form.existingPatientId]);

  function updateField<K extends keyof FormState>(key: K, val: FormState[K]) {
    setForm((prev) => {
      const next = { ...prev, [key]: val };
      if (key === "regDate" && /^\d{4}-\d{2}-\d{2}$/.test(val)) {
        try {
          next.expiryDate = calculateExpiryDate(val);
        } catch {
          // ignore partial/invalid date
        }
        if (/^\d{4}-\d{2}-\d{2}$/.test(next.dateOfBirth)) {
          try {
            next.ageYears = String(calculateAgeAtRegDate(next.dateOfBirth, val));
          } catch {
            // ignore
          }
        }
      }
      if (key === "dateOfBirth" && /^\d{4}-\d{2}-\d{2}$/.test(val)) {
        if (/^\d{4}-\d{2}-\d{2}$/.test(next.regDate)) {
          try {
            next.ageYears = String(calculateAgeAtRegDate(val, next.regDate));
          } catch {
            // ignore
          }
        }
      }
      return next;
    });
  }

  function applyExistingPatient() {
    if (!dupPatient) return;
    setForm((prev) => {
      let nextAge = prev.ageYears;
      if (dupPatient.dateOfBirth && /^\d{4}-\d{2}-\d{2}$/.test(prev.regDate)) {
        try {
          nextAge = String(calculateAgeAtRegDate(dupPatient.dateOfBirth, prev.regDate));
        } catch {
          // ignore
        }
      }
      return {
        ...prev,
        existingPatientId: dupPatient.id,
        fullName: dupPatient.fullName,
        fatherName: dupPatient.fatherName ?? "",
        motherName: dupPatient.motherName ?? "",
        dateOfBirth: dupPatient.dateOfBirth ?? "",
        ageYears: nextAge,
        gender: dupPatient.gender,
        maritalStatus: dupPatient.maritalStatus,
        religion: dupPatient.religion ?? "",
        nationality: dupPatient.nationality,
        passportNo: dupPatient.passportNo,
        passportIssueDate: dupPatient.passportIssueDate ?? "",
        passportIssuePlace: dupPatient.passportIssuePlace ?? "",
      };
    });
    setDupPatient(null);
  }

  async function saveCase(saveAsDraft: boolean) {
    setErr(null);
    setSavedNotice(null);
    setSubmitting(true);
    try {
      const payload = {
        ...form,
        saveAsDraft,
        existingPatientId: form.existingPatientId || null,
        medicalTypeId: form.medicalTypeId || null,
        agencyId: form.agencyId || null,
        referenceId: form.referenceId || null,
        ageYears: form.ageYears === "" ? null : Number(form.ageYears),
        medicines: [form.medicine1, form.medicine2, form.medicine3, form.medicine4],
      };

      if (isEdit && id) {
        await apiFetch(`/api/cases/${id}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
        await qc.invalidateQueries({ queryKey: ["cases"] });
        setSavedNotice("Case updated cleanly.");
      } else {
        const res = await apiFetch<{ id: string }>("/api/cases", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        await qc.invalidateQueries({ queryKey: ["cases"] });
        navigate(`/reports/${res.id}/edit`, { replace: true });
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to save case");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleQuickUpload(type: AttachmentType, e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !id) return;
    setErr(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      await apiFetch(`/api/attachments/cases/${id}/${type}/upload`, {
        method: "POST",
        body: fd,
      });
      await qc.invalidateQueries({ queryKey: ["cases", id] });
      setSavedNotice(`${type} uploaded (status: UPLOADED).`);
    } catch (uploadErr) {
      setErr(uploadErr instanceof Error ? uploadErr.message : "Upload failed");
    }
  }

  const attByType = new Map(
    (caseQ.data?.attachments ?? []).map((a) => [a.attachmentType, a])
  );
  const photoAtt = attByType.get("PHOTO");
  const fingerAtt = attByType.get("FINGERPRINT");
  const xrayAtt = attByType.get("XRAY");

  const inputCls =
    "w-full rounded border border-subtle bg-surface px-2.5 py-1.5 text-sm text-ink outline-none focus:border-accent";
  const labelCls = "text-xs font-semibold uppercase tracking-wide text-muted";

  function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    void saveCase(false);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-bold text-ink">
            {isEdit
              ? `Edit Patient / Case (${caseQ.data?.regNo ?? ""})`
              : "Add Patient & Medical Case (56 Fields)"}
          </h1>
          {caseQ.data && (
            <p className="text-xs text-muted">
              Patient ID: <span className="font-mono">{caseQ.data.patient.patientCode}</span>{" "}
              &middot; Case Status: {caseQ.data.caseStatus}
            </p>
          )}
        </div>
        <div className="flex gap-2">
          {isEdit && (
            <Button type="button" size="sm" onClick={() => setPrintModalOpen(true)}>
              Print / Delivery
            </Button>
          )}
          <Button variant="secondary" size="sm" onClick={() => navigate("/reports")}>
            Back to Report List
          </Button>
        </div>
      </div>

      {/* Non-Blocking Live Attachment Status Strip (D-06) */}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <div className="flex items-center gap-1.5">
              <span className="font-semibold text-muted">Photo:</span>
              <Badge tone={statusTone(photoAtt?.computedStatus ?? "MISSING")}>
                {photoAtt?.computedStatus ?? "MISSING"}
              </Badge>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="font-semibold text-muted">Fingerprint:</span>
              <Badge tone={statusTone(fingerAtt?.computedStatus ?? "MISSING")}>
                {fingerAtt?.computedStatus ?? "MISSING"}
              </Badge>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="font-semibold text-muted">X-Ray:</span>
              <Badge tone={statusTone(xrayAtt?.computedStatus ?? "MISSING")}>
                {xrayAtt?.computedStatus ?? "MISSING"}
              </Badge>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="font-semibold text-muted">Barcode &amp; QR:</span>
              <Badge tone="success">Auto-Generated on Print</Badge>
            </div>
          </div>

          {isEdit && hasPermission(PERMISSIONS.ATTACHMENT_UPLOAD) && (
            <div className="flex flex-wrap items-center gap-2">
              <label className="cursor-pointer rounded border border-subtle bg-surface-alt px-2.5 py-1 text-xs font-medium hover:bg-app">
                Upload Photo
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => void handleQuickUpload("PHOTO", e)}
                />
              </label>
              {hasPermission(PERMISSIONS.ATTACHMENT_VERIFY) && (
                <label className="cursor-pointer rounded border border-subtle bg-surface-alt px-2.5 py-1 text-xs font-medium hover:bg-app">
                  Upload X-Ray
                  <input
                    type="file"
                    accept="image/*,.pdf"
                    className="hidden"
                    onChange={(e) => void handleQuickUpload("XRAY", e)}
                  />
                </label>
              )}
            </div>
          )}
        </div>
      </Card>

      {dupPatient && (
        <Alert tone="info">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>
              Existing patient found for this Passport + Nationality:{" "}
              <strong>{dupPatient.fullName}</strong> ({dupPatient.patientCode},{" "}
              {dupPatient.casesCount} prior case(s)).
            </span>
            <Button size="sm" type="button" onClick={applyExistingPatient}>
              Use Existing Patient (Repeat Visit)
            </Button>
          </div>
        </Alert>
      )}

      {form.existingPatientId && !isEdit && (
        <Alert tone="success">
          Linked to existing patient record. A new Medical Case will be added without
          duplicating the person.
        </Alert>
      )}

      {err && <Alert tone="danger">{err}</Alert>}
      {savedNotice && <Alert tone="success">{savedNotice}</Alert>}

      <form onSubmit={handleFormSubmit}>
        <Card>
          <div className="grid gap-x-8 gap-y-3 md:grid-cols-2">
            {/* Row 1: REG. NO | REG. DATE */}
            <div className="grid grid-cols-[155px_1fr] items-center gap-2">
              <label className={labelCls}>REG. NO * :</label>
              <div>
                <input
                  className={inputCls}
                  value={form.regNo}
                  onChange={(e) => updateField("regNo", e.target.value)}
                  placeholder="e.g. F-26-2135"
                  required
                />
                {regCheck && (
                  <div
                    className={`mt-0.5 text-[11px] font-medium ${
                      regCheck.available ? "text-success" : "text-danger"
                    }`}
                  >
                    {regCheck.available
                      ? `${regCheck.checkedRegNo}: Available`
                      : `Duplicate ID — assigned to ${regCheck.conflictName ?? "another case"}`}
                  </div>
                )}
              </div>
            </div>

            <div className="grid grid-cols-[155px_1fr] items-center gap-2">
              <label className={labelCls}>REG. DATE * :</label>
              <input
                type="date"
                className={inputCls}
                value={form.regDate}
                onChange={(e) => updateField("regDate", e.target.value)}
                required
              />
            </div>

            {/* Row 2: COUNTRY NAME | FULL NAME */}
            <div className="grid grid-cols-[155px_1fr] items-center gap-2">
              <label className={labelCls}>COUNTRY NAME * :</label>
              <select
                className={inputCls}
                value={form.countryId}
                onChange={(e) => updateField("countryId", e.target.value)}
                required
              >
                <option value="">-- Select Country --</option>
                {(countriesQ.data?.items ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-[155px_1fr] items-center gap-2">
              <label className={labelCls}>FULL NAME * :</label>
              <input
                className={inputCls}
                value={form.fullName}
                onChange={(e) => updateField("fullName", e.target.value)}
                required
              />
            </div>

            {/* Row 3: FATHER'S NAME | MOTHER'S NAME */}
            <div className="grid grid-cols-[155px_1fr] items-center gap-2">
              <label className={labelCls}>FATHER&apos;S NAME :</label>
              <input
                className={inputCls}
                value={form.fatherName}
                onChange={(e) => updateField("fatherName", e.target.value)}
              />
            </div>

            <div className="grid grid-cols-[155px_1fr] items-center gap-2">
              <label className={labelCls}>MOTHER&apos;S NAME :</label>
              <input
                className={inputCls}
                value={form.motherName}
                onChange={(e) => updateField("motherName", e.target.value)}
              />
            </div>

            {/* Row 4: PASSPORT NO | DATE OF BIRTH */}
            <div className="grid grid-cols-[155px_1fr] items-center gap-2">
              <label className={labelCls}>PASSPORT NO * :</label>
              <input
                className={inputCls}
                value={form.passportNo}
                onChange={(e) => updateField("passportNo", e.target.value)}
                required
              />
            </div>

            <div className="grid grid-cols-[155px_1fr] items-center gap-2">
              <label className={labelCls}>DATE OF BIRTH :</label>
              <input
                type="date"
                className={inputCls}
                value={form.dateOfBirth}
                onChange={(e) => updateField("dateOfBirth", e.target.value)}
              />
            </div>

            {/* Row 5: AGE | MARITAL STATUS */}
            <div className="grid grid-cols-[155px_1fr] items-center gap-2">
              <label className={labelCls}>AGE :</label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  className={inputCls}
                  value={form.ageYears}
                  onChange={(e) => updateField("ageYears", e.target.value)}
                  readOnly={Boolean(form.dateOfBirth)}
                />
                <span className="text-xs text-muted">Yrs</span>
              </div>
            </div>

            <div className="grid grid-cols-[155px_1fr] items-center gap-2">
              <label className={labelCls}>MARITAL STATUS :</label>
              <select
                className={inputCls}
                value={form.maritalStatus}
                onChange={(e) => updateField("maritalStatus", e.target.value)}
              >
                {MARITAL_STATUS_OPTIONS.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
            </div>

            {/* Row 6: RELIGION | NATIONALITY */}
            <div className="grid grid-cols-[155px_1fr] items-center gap-2">
              <label className={labelCls}>RELIGION :</label>
              <input
                className={inputCls}
                value={form.religion}
                onChange={(e) => updateField("religion", e.target.value)}
              />
            </div>

            <div className="grid grid-cols-[155px_1fr] items-center gap-2">
              <label className={labelCls}>NATIONALITY * :</label>
              <input
                className={inputCls}
                value={form.nationality}
                onChange={(e) => updateField("nationality", e.target.value)}
                required
              />
            </div>

            {/* Row 7: ISSUE DATE | ISSUE PLACE */}
            <div className="grid grid-cols-[155px_1fr] items-center gap-2">
              <label className={labelCls}>ISSUE DATE :</label>
              <input
                type="date"
                className={inputCls}
                value={form.passportIssueDate}
                onChange={(e) => updateField("passportIssueDate", e.target.value)}
              />
            </div>

            <div className="grid grid-cols-[155px_1fr] items-center gap-2">
              <label className={labelCls}>ISSUE PLACE :</label>
              <input
                className={inputCls}
                value={form.passportIssuePlace}
                onChange={(e) => updateField("passportIssuePlace", e.target.value)}
              />
            </div>

            {/* Row 8: GENDER | COMPANY */}
            <div className="grid grid-cols-[155px_1fr] items-center gap-2">
              <label className={labelCls}>GENDER :</label>
              <select
                className={inputCls}
                value={form.gender}
                onChange={(e) => updateField("gender", e.target.value)}
              >
                {GENDER_OPTIONS.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-[155px_1fr] items-center gap-2">
              <label className={labelCls}>COMPANY :</label>
              <input
                className={inputCls}
                value={form.companyName}
                onChange={(e) => updateField("companyName", e.target.value)}
              />
            </div>

            {/* Row 9: AGENCY | HEIGHT */}
            <div className="grid grid-cols-[155px_1fr] items-center gap-2">
              <label className={labelCls}>AGENCY :</label>
              <select
                className={inputCls}
                value={form.agencyId}
                onChange={(e) => updateField("agencyId", e.target.value)}
              >
                <option value="">-- Select Agency --</option>
                {(agenciesQ.data?.items ?? []).map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-[155px_1fr] items-center gap-2">
              <label className={labelCls}>HEIGHT :</label>
              <div className="flex items-center gap-2">
                <input
                  className={inputCls}
                  value={form.heightCm}
                  onChange={(e) => updateField("heightCm", e.target.value)}
                />
                <span className="text-xs text-muted">cm</span>
              </div>
            </div>

            {/* Row 10: WEIGHT | B.P */}
            <div className="grid grid-cols-[155px_1fr] items-center gap-2">
              <label className={labelCls}>WEIGHT :</label>
              <div className="flex items-center gap-2">
                <input
                  className={inputCls}
                  value={form.weightKg}
                  onChange={(e) => updateField("weightKg", e.target.value)}
                />
                <span className="text-xs text-muted">kg</span>
              </div>
            </div>

            <div className="grid grid-cols-[155px_1fr] items-center gap-2">
              <label className={labelCls}>B.P :</label>
              <div className="flex items-center gap-2">
                <input
                  className={inputCls}
                  value={form.bp}
                  onChange={(e) => updateField("bp", e.target.value)}
                />
                <span className="shrink-0 text-xs text-muted">mm / Hg</span>
              </div>
            </div>

            {/* Row 11: PULSE | SUGAR */}
            <div className="grid grid-cols-[155px_1fr] items-center gap-2">
              <label className={labelCls}>PULSE :</label>
              <div className="flex items-center gap-2">
                <input
                  className={inputCls}
                  value={form.pulseBpm}
                  onChange={(e) => updateField("pulseBpm", e.target.value)}
                />
                <span className="text-xs text-muted">bpm</span>
              </div>
            </div>

            <div className="grid grid-cols-[155px_1fr] items-center gap-2">
              <label className={labelCls}>SUGAR :</label>
              <input
                className={inputCls}
                value={form.urineSugar}
                onChange={(e) => updateField("urineSugar", e.target.value)}
              />
            </div>

            {/* Row 12: ALBUMIN | MALARIA */}
            <div className="grid grid-cols-[155px_1fr] items-center gap-2">
              <label className={labelCls}>ALBUMIN :</label>
              <input
                className={inputCls}
                value={form.urineAlbumin}
                onChange={(e) => updateField("urineAlbumin", e.target.value)}
              />
            </div>

            <div className="grid grid-cols-[155px_1fr] items-center gap-2">
              <label className={labelCls}>MALARIA :</label>
              <input
                className={inputCls}
                value={form.malaria}
                onChange={(e) => updateField("malaria", e.target.value)}
              />
            </div>

            {/* Row 13: MICROFILARIA | BLOOD GROUP */}
            <div className="grid grid-cols-[155px_1fr] items-center gap-2">
              <label className={labelCls}>MICROFILARIA :</label>
              <input
                className={inputCls}
                value={form.microfilaria}
                onChange={(e) => updateField("microfilaria", e.target.value)}
              />
            </div>

            <div className="grid grid-cols-[155px_1fr] items-center gap-2">
              <label className={labelCls}>BLOOD GROUP :</label>
              <select
                className={inputCls}
                value={form.bloodGroup}
                onChange={(e) => updateField("bloodGroup", e.target.value)}
              >
                <option value=""></option>
                {BLOOD_GROUP_OPTIONS.map((bg) => (
                  <option key={bg} value={bg}>
                    {bg}
                  </option>
                ))}
              </select>
            </div>

            {/* Row 14: HAEMOGLOBIN | R.B.S */}
            <div className="grid grid-cols-[155px_1fr] items-center gap-2">
              <label className={labelCls}>HAEMOGLOBIN :</label>
              <div className="flex items-center gap-2">
                <input
                  className={inputCls}
                  value={form.haemoglobin}
                  onChange={(e) => updateField("haemoglobin", e.target.value)}
                />
                <span className="shrink-0 text-xs text-muted">mg/dl</span>
              </div>
            </div>

            <div className="grid grid-cols-[155px_1fr] items-center gap-2">
              <label className={labelCls}>R.B.S :</label>
              <div className="flex items-center gap-2">
                <input
                  className={inputCls}
                  value={form.rbs}
                  onChange={(e) => updateField("rbs", e.target.value)}
                />
                <span className="shrink-0 text-xs text-muted">mmol/L</span>
              </div>
            </div>

            {/* Row 15: S. BILIRUBIN | SGPT */}
            <div className="grid grid-cols-[155px_1fr] items-center gap-2">
              <label className={labelCls}>S. BILIRUBIN :</label>
              <div className="flex items-center gap-2">
                <input
                  className={inputCls}
                  value={form.sBilirubin}
                  onChange={(e) => updateField("sBilirubin", e.target.value)}
                />
                <span className="shrink-0 text-xs text-muted">mg/dl</span>
              </div>
            </div>

            <div className="grid grid-cols-[155px_1fr] items-center gap-2">
              <label className={labelCls}>SGPT :</label>
              <div className="flex items-center gap-2">
                <input
                  className={inputCls}
                  value={form.sgpt}
                  onChange={(e) => updateField("sgpt", e.target.value)}
                />
                <span className="shrink-0 text-xs text-muted">U/L</span>
              </div>
            </div>

            {/* Row 16: SGOT | CREATININE */}
            <div className="grid grid-cols-[155px_1fr] items-center gap-2">
              <label className={labelCls}>SGOT :</label>
              <div className="flex items-center gap-2">
                <input
                  className={inputCls}
                  value={form.sgot}
                  onChange={(e) => updateField("sgot", e.target.value)}
                />
                <span className="shrink-0 text-xs text-muted">U/L</span>
              </div>
            </div>

            <div className="grid grid-cols-[155px_1fr] items-center gap-2">
              <label className={labelCls}>CREATININE :</label>
              <div className="flex items-center gap-2">
                <input
                  className={inputCls}
                  value={form.creatinine}
                  onChange={(e) => updateField("creatinine", e.target.value)}
                />
                <span className="shrink-0 text-xs text-muted">gm/dl</span>
              </div>
            </div>

            {/* Row 17: HIV | HBsAg */}
            <div className="grid grid-cols-[155px_1fr] items-center gap-2">
              <label className={labelCls}>HIV I &amp; HIV II :</label>
              <input
                className={inputCls}
                value={form.hiv}
                onChange={(e) => updateField("hiv", e.target.value)}
              />
            </div>

            <div className="grid grid-cols-[155px_1fr] items-center gap-2">
              <label className={labelCls}>HBsAg :</label>
              <input
                className={inputCls}
                value={form.hbsag}
                onChange={(e) => updateField("hbsag", e.target.value)}
              />
            </div>

            {/* Row 18: ANTI HCV | VDRL */}
            <div className="grid grid-cols-[155px_1fr] items-center gap-2">
              <label className={labelCls}>ANTI HCV :</label>
              <input
                className={inputCls}
                value={form.antiHcv}
                onChange={(e) => updateField("antiHcv", e.target.value)}
              />
            </div>

            <div className="grid grid-cols-[155px_1fr] items-center gap-2">
              <label className={labelCls}>VDRL :</label>
              <select
                className={inputCls}
                value={form.vdrl}
                onChange={(e) => updateField("vdrl", e.target.value)}
              >
                {VDRL_OPTIONS.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
            </div>

            {/* Row 19: TPHA | PREGNANCY */}
            <div className="grid grid-cols-[155px_1fr] items-center gap-2">
              <label className={labelCls}>TPHA :</label>
              <select
                className={inputCls}
                value={form.tpha}
                onChange={(e) => updateField("tpha", e.target.value)}
              >
                {TPHA_OPTIONS.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-[155px_1fr] items-center gap-2">
              <label className={labelCls}>PREGNANCY :</label>
              <select
                className={inputCls}
                value={form.pregnancy}
                onChange={(e) => updateField("pregnancy", e.target.value)}
              >
                {PREGNANCY_OPTIONS.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
            </div>

            {/* Row 20: OPIATES | AMPHETAMINE */}
            <div className="grid grid-cols-[155px_1fr] items-center gap-2">
              <label className={labelCls}>OPIATES :</label>
              <select
                className={inputCls}
                value={form.opiates}
                onChange={(e) => updateField("opiates", e.target.value)}
              >
                {TOXICOLOGY_OPTIONS.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-[155px_1fr] items-center gap-2">
              <label className={labelCls}>AMPHETAMINE :</label>
              <select
                className={inputCls}
                value={form.amphetamine}
                onChange={(e) => updateField("amphetamine", e.target.value)}
              >
                {TOXICOLOGY_OPTIONS.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
            </div>

            {/* Row 21: CANNABINOIDS | LEPROSY */}
            <div className="grid grid-cols-[155px_1fr] items-center gap-2">
              <label className={labelCls}>CANNABINOIDS :</label>
              <select
                className={inputCls}
                value={form.cannabinoids}
                onChange={(e) => updateField("cannabinoids", e.target.value)}
              >
                {TOXICOLOGY_OPTIONS.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-[155px_1fr] items-center gap-2">
              <label className={labelCls}>LEPROSY :</label>
              <select
                className={inputCls}
                value={form.leprosy}
                onChange={(e) => updateField("leprosy", e.target.value)}
              >
                {LEPROSY_OPTIONS.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
            </div>

            {/* Row 22: CHEST XRAY | EXPIRY DATE */}
            <div className="grid grid-cols-[155px_1fr] items-center gap-2">
              <label className={labelCls}>CHEST XRAY :</label>
              <input
                className={inputCls}
                value={form.chestXrayFinding}
                onChange={(e) => updateField("chestXrayFinding", e.target.value)}
              />
            </div>

            <div className="grid grid-cols-[155px_1fr] items-center gap-2">
              <label className={labelCls}>EXPIRY DATE :</label>
              <input
                type="date"
                className={inputCls}
                value={form.expiryDate}
                onChange={(e) => updateField("expiryDate", e.target.value)}
              />
            </div>

            {/* Row 23: STATUS | REMARKS */}
            <div className="grid grid-cols-[155px_1fr] items-center gap-2">
              <label className={labelCls}>STATUS :</label>
              <select
                className={inputCls}
                value={form.medicalStatus}
                onChange={(e) => updateField("medicalStatus", e.target.value)}
              >
                {MEDICAL_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s.replace("_", " ")}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-[155px_1fr] items-center gap-2">
              <label className={labelCls}>REMARKS :</label>
              <input
                className={inputCls}
                value={form.remarks}
                onChange={(e) => updateField("remarks", e.target.value)}
              />
            </div>

            {/* Row 24: AMOUNT | PAID (Standalone Money Receipt D-07) */}
            <div className="grid grid-cols-[155px_1fr] items-center gap-2">
              <label className={labelCls}>AMOUNT :</label>
              <input
                className={inputCls}
                value={form.receiptAmountText}
                onChange={(e) => updateField("receiptAmountText", e.target.value)}
              />
            </div>

            <div className="grid grid-cols-[155px_1fr] items-center gap-2">
              <label className={labelCls}>PAID :</label>
              <input
                className={inputCls}
                value={form.receiptPaidText}
                onChange={(e) => updateField("receiptPaidText", e.target.value)}
              />
            </div>

            {/* Row 25: IN WORD (Full width) */}
            <div className="grid grid-cols-[155px_1fr] items-center gap-2 md:col-span-2">
              <label className={labelCls}>IN WORD :</label>
              <input
                className={inputCls}
                value={form.receiptInWord}
                onChange={(e) => updateField("receiptInWord", e.target.value)}
              />
            </div>

            {/* Operational Metadata (Medical Type + Reference) */}
            <div className="grid grid-cols-[155px_1fr] items-center gap-2">
              <label className={labelCls}>MEDICAL TYPE :</label>
              <select
                className={inputCls}
                value={form.medicalTypeId}
                onChange={(e) => updateField("medicalTypeId", e.target.value)}
              >
                <option value="">-- Optional --</option>
                {(medTypesQ.data?.items ?? []).map((mt) => (
                  <option key={mt.id} value={mt.id}>
                    {mt.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-[155px_1fr] items-center gap-2">
              <label className={labelCls}>REFERENCE :</label>
              <select
                className={inputCls}
                value={form.referenceId}
                onChange={(e) => updateField("referenceId", e.target.value)}
              >
                <option value="">-- Optional --</option>
                {(refsQ.data?.items ?? []).map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <hr className="my-5 border-subtle" />

          {/* Single Test & 4-Line Medicines Section */}
          <div className="grid gap-x-8 gap-y-3 md:grid-cols-2">
            <div className="grid grid-cols-[155px_1fr] items-center gap-2">
              <label className={labelCls}>TEST NAME :</label>
              <input
                className={inputCls}
                value={form.singleTestName}
                onChange={(e) => updateField("singleTestName", e.target.value)}
              />
            </div>

            <div className="grid grid-cols-[155px_1fr] items-center gap-2">
              <label className={labelCls}>RESULT :</label>
              <input
                className={inputCls}
                value={form.singleTestResult}
                onChange={(e) => updateField("singleTestResult", e.target.value)}
              />
            </div>

            <div className="grid grid-cols-[155px_1fr] items-center gap-2 md:col-span-2">
              <label className={labelCls}>COMMENTS :</label>
              <input
                className={inputCls}
                value={form.singleTestComments}
                onChange={(e) => updateField("singleTestComments", e.target.value)}
              />
            </div>

            <div className="grid grid-cols-[155px_1fr] items-start gap-2 md:col-span-2">
              <label className={`${labelCls} pt-2`}>MEDICINE :</label>
              <div className="space-y-2">
                <input
                  className={inputCls}
                  value={form.medicine1}
                  onChange={(e) => updateField("medicine1", e.target.value)}
                />
                <input
                  className={inputCls}
                  value={form.medicine2}
                  onChange={(e) => updateField("medicine2", e.target.value)}
                />
                <input
                  className={inputCls}
                  value={form.medicine3}
                  onChange={(e) => updateField("medicine3", e.target.value)}
                />
                <input
                  className={inputCls}
                  value={form.medicine4}
                  onChange={(e) => updateField("medicine4", e.target.value)}
                />
              </div>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap gap-3">
            <Button
              type="button"
              variant="secondary"
              disabled={submitting}
              onClick={() => void saveCase(true)}
            >
              Save as Draft
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? "Saving..." : isEdit ? "Update Case" : "Save Patient / Case"}
            </Button>
          </div>
        </Card>
      </form>
      <PrintDeliveryModal
        caseId={id ?? null}
        regNo={form.regNo}
        open={printModalOpen}
        onClose={() => setPrintModalOpen(false)}
      />
    </div>
  );
}
