import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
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
  REPORT_FORMAT_CODES,
  REPORT_FORMAT_LABELS,
  TOXICOLOGY_OPTIONS,
  TPHA_OPTIONS,
  VDRL_OPTIONS,
  type AttachmentComputedStatus,
  type AttachmentType,
  type CaseStatus,
  type ReportFormatCode,
} from "@aldoha/shared";
import { ArrowLeft, FileScan, Fingerprint, Image, Printer, Save } from "lucide-react";
import { apiFetch } from "../lib/api";
import { useAuth } from "../lib/authContext";
import { isoToDotDate, parseTypedDotDate, todayDhakaIso } from "../lib/dateFormat";
import { Alert, Badge, Button, Card } from "../components/ui/Primitives";

interface FormState {
  existingPatientId: string;
  regNo: string;
  regDate: string;
  expiryDate: string;
  countryId: string;
  agencyId: string;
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

function emptyForm(): FormState {
  const regIso = todayDhakaIso();
  return {
    existingPatientId: "",
    regNo: "",
    regDate: isoToDotDate(regIso),
    expiryDate: isoToDotDate(calculateExpiryDate(regIso)),
    countryId: "",
    agencyId: "",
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

function isAttachmentDone(s: AttachmentComputedStatus | undefined): boolean {
  return s === "UPLOADED" || s === "VERIFIED";
}

const URINE_RESULT_OPTIONS = ["NIL", "TRACE", "+", "++", "+++"] as const;
const POS_NEG_OPTIONS = ["NEGATIVE", "POSITIVE"] as const;
const BILIRUBIN_COMMON = ["0.5", "0.6", "0.7", "0.8", "0.9", "1.0"] as const;
const SGPT_COMMON = ["22", "25", "28", "30", "32", "35"] as const;
const SGOT_COMMON = ["20", "24", "26", "28", "30", "34"] as const;
const CREATININE_COMMON = ["0.7", "0.8", "0.9", "1.0", "1.1", "1.2"] as const;

type DateFieldKey = "regDate" | "dateOfBirth" | "passportIssueDate" | "expiryDate";

export function CaseFormPage() {
  const { id } = useParams<{ id: string }>();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { hasPermission } = useAuth();

  const [form, setForm] = useState<FormState>(emptyForm);
  const [touchedDates, setTouchedDates] = useState<Record<DateFieldKey, boolean>>({
    regDate: false,
    dateOfBirth: false,
    passportIssueDate: false,
    expiryDate: false,
  });
  const [err, setErr] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [printing, setPrinting] = useState(false);

  const allowedFormats = useMemo<ReportFormatCode[]>(() => {
    return REPORT_FORMAT_CODES.filter((code) => {
      if (code === "ONLINE_SIGN") return hasPermission(PERMISSIONS.PRINT_SIGNED);
      if (code === "MONEY_RECEIPT") return hasPermission(PERMISSIONS.PRINT_RECEIPT);
      return hasPermission(PERMISSIONS.PRINT_STANDARD);
    });
  }, [hasPermission]);
  const defaultFormat: ReportFormatCode = allowedFormats.includes("ONLINE_QR")
    ? "ONLINE_QR"
    : (allowedFormats[0] ?? "ONLINE_QR");
  const [printFormat, setPrintFormat] = useState<ReportFormatCode>(defaultFormat);

  const [regCheck, setRegCheck] = useState<{
    checkedRegNo: string;
    available: boolean;
    conflictName?: string;
  } | null>(null);

  const [dupPatient, setDupPatient] = useState<{
    id: string;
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
        agencyId: string | null;
        companyName: string | null;
        ageYears: number | null;
        medicalStatus: string;
        remarks: string | null;
        receiptAmountText: string | null;
        receiptPaidText: string | null;
        receiptInWord: string | null;
        caseStatus: CaseStatus;
        patient: {
          id: string;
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
      regDate: isoToDotDate(c.regDate),
      expiryDate: isoToDotDate(c.expiryDate),
      countryId: c.countryId,
      agencyId: c.agencyId ?? "",
      companyName: c.companyName ?? "",
      fullName: c.patient.fullName,
      fatherName: c.patient.fatherName ?? "",
      motherName: c.patient.motherName ?? "",
      passportNo: c.passport.passportNo,
      dateOfBirth: isoToDotDate(c.patient.dateOfBirth),
      ageYears: c.ageYears !== null ? String(c.ageYears) : "",
      maritalStatus: c.patient.maritalStatus,
      religion: c.patient.religion ?? "",
      nationality: c.patient.nationality,
      passportIssueDate: isoToDotDate(c.passport.issueDate),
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
    if (
      key === "regDate" ||
      key === "dateOfBirth" ||
      key === "passportIssueDate" ||
      key === "expiryDate"
    ) {
      const dateKey: DateFieldKey = key;
      setTouchedDates((prev) => (prev[dateKey] ? { ...prev, [dateKey]: false } : prev));
    }
    setForm((prev) => {
      const next = { ...prev, [key]: val };
      const regIso = parseTypedDotDate(next.regDate);
      const dobIso = parseTypedDotDate(next.dateOfBirth);

      if (key === "regDate" && regIso) {
        try {
          next.expiryDate = isoToDotDate(calculateExpiryDate(regIso));
        } catch {
          // ignore partial/invalid date
        }
        if (dobIso) {
          try {
            next.ageYears = String(calculateAgeAtRegDate(dobIso, regIso));
          } catch {
            // ignore
          }
        }
      }
      if (key === "dateOfBirth" && dobIso && regIso) {
        try {
          next.ageYears = String(calculateAgeAtRegDate(dobIso, regIso));
        } catch {
          // ignore
        }
      }
      return next;
    });
  }

  function applyExistingPatient() {
    if (!dupPatient) return;
    setForm((prev) => {
      let nextAge = prev.ageYears;
      const regIso = parseTypedDotDate(prev.regDate);
      if (dupPatient.dateOfBirth && regIso) {
        try {
          nextAge = String(calculateAgeAtRegDate(dupPatient.dateOfBirth, regIso));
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
        dateOfBirth: isoToDotDate(dupPatient.dateOfBirth),
        ageYears: nextAge,
        gender: dupPatient.gender,
        maritalStatus: dupPatient.maritalStatus,
        religion: dupPatient.religion ?? "",
        nationality: dupPatient.nationality,
        passportNo: dupPatient.passportNo,
        passportIssueDate: isoToDotDate(dupPatient.passportIssueDate),
        passportIssuePlace: dupPatient.passportIssuePlace ?? "",
      };
    });
    setDupPatient(null);
  }

  async function saveCase() {
    setErr(null);
    setSavedNotice(null);
    setTouchedDates({
      regDate: true,
      dateOfBirth: true,
      passportIssueDate: true,
      expiryDate: true,
    });

    const regIso = parseTypedDotDate(form.regDate);
    if (!regIso) {
      setErr("Enter a valid Report Date in dd.mm.yyyy or dd.mm.yy format (e.g. 12.10.2027).");
      return;
    }
    const dobIso = form.dateOfBirth.trim() ? parseTypedDotDate(form.dateOfBirth) : null;
    if (form.dateOfBirth.trim() && !dobIso) {
      setErr("Enter a valid Date of Birth in dd.mm.yyyy or dd.mm.yy format.");
      return;
    }
    const issueIso = form.passportIssueDate.trim()
      ? parseTypedDotDate(form.passportIssueDate)
      : null;
    if (form.passportIssueDate.trim() && !issueIso) {
      setErr("Enter a valid Issue Date in dd.mm.yyyy or dd.mm.yy format.");
      return;
    }
    const expiryIso = form.expiryDate.trim() ? parseTypedDotDate(form.expiryDate) : null;
    if (form.expiryDate.trim() && !expiryIso) {
      setErr("Enter a valid Expiry Date in dd.mm.yyyy or dd.mm.yy format.");
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        ...form,
        regDate: regIso,
        dateOfBirth: dobIso,
        passportIssueDate: issueIso,
        expiryDate: expiryIso,
        existingPatientId: form.existingPatientId || null,
        agencyId: form.agencyId || null,
        ageYears: form.ageYears === "" ? null : Number(form.ageYears),
        medicines: [form.medicine1, form.medicine2, form.medicine3, form.medicine4],
      };

      if (isEdit && id) {
        await apiFetch(`/api/cases/${id}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
        await qc.invalidateQueries({ queryKey: ["cases"] });
        navigate("/reports", { replace: true });
      } else {
        await apiFetch<{ id: string }>("/api/cases", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        await qc.invalidateQueries({ queryKey: ["cases"] });
        navigate("/reports", { replace: true });
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to save patient");
    } finally {
      setSubmitting(false);
    }
  }

  async function handlePrint() {
    if (!id) return;
    setErr(null);
    const printTab = window.open("", "_blank");
    setPrinting(true);
    try {
      const snap = await apiFetch<{ id: string }>(`/api/print/cases/${id}/snapshots`, {
        method: "POST",
        body: JSON.stringify({ formatCode: printFormat }),
      });
      const url = `/print/snapshots/${snap.id}`;
      if (printTab && !printTab.closed) {
        printTab.location.href = url;
      } else {
        window.open(url, "_blank");
      }
    } catch (e) {
      if (printTab && !printTab.closed) printTab.close();
      setErr(e instanceof Error ? e.message : "Failed to open print view");
    } finally {
      setPrinting(false);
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
      setSavedNotice(`${type === "PHOTO" ? "Photo" : "X-Ray"} updated (Done).`);
    } catch (uploadErr) {
      setErr(uploadErr instanceof Error ? uploadErr.message : "Upload failed");
    }
  }

  const attByType = new Map(
    (caseQ.data?.attachments ?? []).map((a) => [a.attachmentType, a])
  );
  const photoDone = isAttachmentDone(attByType.get("PHOTO")?.computedStatus);
  const fingerDone = isAttachmentDone(attByType.get("FINGERPRINT")?.computedStatus);
  const xrayDone = isAttachmentDone(attByType.get("XRAY")?.computedStatus);

  const inputCls =
    "h-[34px] w-full rounded-lg border border-subtle bg-surface px-3 text-[13.5px] text-ink outline-none transition-colors duration-100 focus:border-accent focus:ring-2 focus:ring-accent/20 read-only:bg-surface-alt read-only:text-muted";
  const labelCls = "text-xs font-semibold tracking-[0.01em] text-muted";

  function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    void saveCase();
  }

  const isDelivered = caseQ.data?.caseStatus === "DELIVERED";

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="font-headline text-[24px] font-normal leading-8 tracking-tight text-ink">
            {isEdit
              ? `Edit Patient (${caseQ.data?.regNo ?? ""})`
              : "Add Patient"}
          </h1>
          {caseQ.data && (
            <Badge tone={isDelivered ? "success" : "warning"}>
              {isDelivered ? "Delivered" : "Pending"}
            </Badge>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isEdit && allowedFormats.length > 0 && (
            <div className="inline-flex h-8 items-center overflow-hidden rounded-lg border border-subtle bg-surface">
              <select
                aria-label="Print Format"
                value={printFormat}
                onChange={(e) => setPrintFormat(e.target.value as ReportFormatCode)}
                className="h-8 bg-transparent px-2.5 text-xs font-semibold text-ink outline-none"
              >
                {allowedFormats.map((code) => (
                  <option key={code} value={code}>
                    {REPORT_FORMAT_LABELS[code]}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={printing}
                onClick={() => void handlePrint()}
                className="inline-flex h-8 items-center gap-1.5 border-l border-subtle bg-accent px-3 text-xs font-semibold text-accent-fg transition-colors duration-100 hover:bg-accent-hover disabled:opacity-50"
              >
                <Printer className="h-3.5 w-3.5" />
                {printing ? "..." : "Print"}
              </button>
            </div>
          )}
          <Button variant="secondary" size="sm" onClick={() => navigate("/reports")}>
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Reports</span>
          </Button>
        </div>
      </div>

      {/* Spacious 3-Column Attachment Cards (Photo, Fingerprint, X-Ray) */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="flex items-center justify-between gap-3 rounded-xl border border-subtle bg-surface p-4 shadow-[0_1px_2px_rgba(25,27,35,0.04)]">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-subtle bg-surface-alt text-accent">
              <Image className="h-5 w-5" />
            </div>
            <div className="space-y-1">
              <div className="text-sm font-semibold text-ink">Photo</div>
              <Badge tone={photoDone ? "success" : "neutral"}>
                {photoDone ? "Done" : "Not Available"}
              </Badge>
            </div>
          </div>
          {isEdit && hasPermission(PERMISSIONS.ATTACHMENT_UPLOAD) && (
            <label className="inline-flex h-8 cursor-pointer items-center justify-center rounded-lg border border-subtle bg-surface px-3 text-xs font-semibold text-ink shadow-[0_1px_2px_rgba(25,27,35,0.04)] transition-colors duration-100 hover:bg-surface-alt">
              Change
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => void handleQuickUpload("PHOTO", e)}
              />
            </label>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 rounded-xl border border-subtle bg-surface p-4 shadow-[0_1px_2px_rgba(25,27,35,0.04)]">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-subtle bg-surface-alt text-success">
              <Fingerprint className="h-5 w-5" />
            </div>
            <div className="space-y-1">
              <div className="text-sm font-semibold text-ink">Fingerprint</div>
              <Badge tone={fingerDone ? "success" : "neutral"}>
                {fingerDone ? "Done" : "Not Available"}
              </Badge>
            </div>
          </div>
          {isEdit && (
            <Link
              to="/"
              className="inline-flex h-8 items-center justify-center rounded-lg border border-subtle bg-surface px-3 text-xs font-semibold text-ink shadow-[0_1px_2px_rgba(25,27,35,0.04)] transition-colors duration-100 hover:bg-surface-alt"
            >
              Change
            </Link>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 rounded-xl border border-subtle bg-surface p-4 shadow-[0_1px_2px_rgba(25,27,35,0.04)]">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-subtle bg-surface-alt text-teal">
              <FileScan className="h-5 w-5" />
            </div>
            <div className="space-y-1">
              <div className="text-sm font-semibold text-ink">X-Ray</div>
              <Badge tone={xrayDone ? "success" : "neutral"}>
                {xrayDone ? "Done" : "Not Available"}
              </Badge>
            </div>
          </div>
          {isEdit && hasPermission(PERMISSIONS.ATTACHMENT_VERIFY) && (
            <label className="inline-flex h-8 cursor-pointer items-center justify-center rounded-lg border border-subtle bg-surface px-3 text-xs font-semibold text-ink shadow-[0_1px_2px_rgba(25,27,35,0.04)] transition-colors duration-100 hover:bg-surface-alt">
              Change
              <input
                type="file"
                accept="image/*,.pdf"
                className="hidden"
                onChange={(e) => void handleQuickUpload("XRAY", e)}
              />
            </label>
          )}
        </div>
      </div>

      {dupPatient && (
        <Alert tone="info">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>
              Existing patient found for this Passport + Nationality:{" "}
              <strong>{dupPatient.fullName}</strong> ({dupPatient.casesCount} prior report(s)).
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
                  required
                />
                {regCheck && !regCheck.available && (
                  <div className="mt-0.5 text-[11px] font-medium text-danger">
                    Duplicate ID — assigned to {regCheck.conflictName ?? "another case"}
                  </div>
                )}
              </div>
            </div>

            <div className="grid grid-cols-[155px_1fr] items-center gap-2">
              <label className={labelCls}>REG. DATE * :</label>
              <div>
                <input
                  type="text"
                  inputMode="numeric"
                  className={`${inputCls} font-mono`}
                  value={form.regDate}
                  onChange={(e) => updateField("regDate", e.target.value)}
                  onBlur={() => setTouchedDates((p) => ({ ...p, regDate: true }))}
                  required
                />
                {touchedDates.regDate &&
                  form.regDate.trim().length > 0 &&
                  !parseTypedDotDate(form.regDate) && (
                    <div className="mt-0.5 text-[11px] font-medium text-danger">
                      Use dd.mm.yy or dd.mm.yyyy format
                    </div>
                  )}
              </div>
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
              <div>
                <input
                  type="text"
                  inputMode="numeric"
                  className={`${inputCls} font-mono`}
                  value={form.dateOfBirth}
                  onChange={(e) => updateField("dateOfBirth", e.target.value)}
                  onBlur={() => setTouchedDates((p) => ({ ...p, dateOfBirth: true }))}
                />
                {touchedDates.dateOfBirth &&
                  form.dateOfBirth.trim().length > 0 &&
                  !parseTypedDotDate(form.dateOfBirth) && (
                    <div className="mt-0.5 text-[11px] font-medium text-danger">
                      Use dd.mm.yy or dd.mm.yyyy format
                    </div>
                  )}
              </div>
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
                  onWheel={(e) => e.currentTarget.blur()}
                  readOnly={Boolean(parseTypedDotDate(form.dateOfBirth))}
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
              <div>
                <input
                  type="text"
                  inputMode="numeric"
                  className={`${inputCls} font-mono`}
                  value={form.passportIssueDate}
                  onChange={(e) => updateField("passportIssueDate", e.target.value)}
                  onBlur={() => setTouchedDates((p) => ({ ...p, passportIssueDate: true }))}
                />
                {touchedDates.passportIssueDate &&
                  form.passportIssueDate.trim().length > 0 &&
                  !parseTypedDotDate(form.passportIssueDate) && (
                    <div className="mt-0.5 text-[11px] font-medium text-danger">
                      Use dd.mm.yy or dd.mm.yyyy format
                    </div>
                  )}
              </div>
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
              <select
                className={inputCls}
                value={form.urineSugar}
                onChange={(e) => updateField("urineSugar", e.target.value)}
              >
                <option value=""></option>
                {form.urineSugar &&
                  !(URINE_RESULT_OPTIONS as readonly string[]).includes(form.urineSugar) && (
                    <option value={form.urineSugar}>{form.urineSugar}</option>
                  )}
                {URINE_RESULT_OPTIONS.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
            </div>

            {/* Row 12: ALBUMIN | MALARIA */}
            <div className="grid grid-cols-[155px_1fr] items-center gap-2">
              <label className={labelCls}>ALBUMIN :</label>
              <select
                className={inputCls}
                value={form.urineAlbumin}
                onChange={(e) => updateField("urineAlbumin", e.target.value)}
              >
                <option value=""></option>
                {form.urineAlbumin &&
                  !(URINE_RESULT_OPTIONS as readonly string[]).includes(form.urineAlbumin) && (
                    <option value={form.urineAlbumin}>{form.urineAlbumin}</option>
                  )}
                {URINE_RESULT_OPTIONS.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-[155px_1fr] items-center gap-2">
              <label className={labelCls}>MALARIA :</label>
              <select
                className={inputCls}
                value={form.malaria}
                onChange={(e) => updateField("malaria", e.target.value)}
              >
                <option value=""></option>
                {form.malaria &&
                  !(POS_NEG_OPTIONS as readonly string[]).includes(form.malaria) && (
                    <option value={form.malaria}>{form.malaria}</option>
                  )}
                {POS_NEG_OPTIONS.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
            </div>

            {/* Row 13: MICROFILARIA | BLOOD GROUP */}
            <div className="grid grid-cols-[155px_1fr] items-center gap-2">
              <label className={labelCls}>MICROFILARIA :</label>
              <select
                className={inputCls}
                value={form.microfilaria}
                onChange={(e) => updateField("microfilaria", e.target.value)}
              >
                <option value=""></option>
                {form.microfilaria &&
                  !(POS_NEG_OPTIONS as readonly string[]).includes(form.microfilaria) && (
                    <option value={form.microfilaria}>{form.microfilaria}</option>
                  )}
                {POS_NEG_OPTIONS.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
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
                  list="aldoha-bilirubin-opts"
                  className={inputCls}
                  value={form.sBilirubin}
                  onChange={(e) => updateField("sBilirubin", e.target.value)}
                />
                <datalist id="aldoha-bilirubin-opts">
                  {BILIRUBIN_COMMON.map((v) => (
                    <option key={v} value={v} />
                  ))}
                </datalist>
                <span className="shrink-0 text-xs text-muted">mg/dl</span>
              </div>
            </div>

            <div className="grid grid-cols-[155px_1fr] items-center gap-2">
              <label className={labelCls}>SGPT :</label>
              <div className="flex items-center gap-2">
                <input
                  list="aldoha-sgpt-opts"
                  className={inputCls}
                  value={form.sgpt}
                  onChange={(e) => updateField("sgpt", e.target.value)}
                />
                <datalist id="aldoha-sgpt-opts">
                  {SGPT_COMMON.map((v) => (
                    <option key={v} value={v} />
                  ))}
                </datalist>
                <span className="shrink-0 text-xs text-muted">U/L</span>
              </div>
            </div>

            {/* Row 16: SGOT | CREATININE */}
            <div className="grid grid-cols-[155px_1fr] items-center gap-2">
              <label className={labelCls}>SGOT :</label>
              <div className="flex items-center gap-2">
                <input
                  list="aldoha-sgot-opts"
                  className={inputCls}
                  value={form.sgot}
                  onChange={(e) => updateField("sgot", e.target.value)}
                />
                <datalist id="aldoha-sgot-opts">
                  {SGOT_COMMON.map((v) => (
                    <option key={v} value={v} />
                  ))}
                </datalist>
                <span className="shrink-0 text-xs text-muted">U/L</span>
              </div>
            </div>

            <div className="grid grid-cols-[155px_1fr] items-center gap-2">
              <label className={labelCls}>CREATININE :</label>
              <div className="flex items-center gap-2">
                <input
                  list="aldoha-creatinine-opts"
                  className={inputCls}
                  value={form.creatinine}
                  onChange={(e) => updateField("creatinine", e.target.value)}
                />
                <datalist id="aldoha-creatinine-opts">
                  {CREATININE_COMMON.map((v) => (
                    <option key={v} value={v} />
                  ))}
                </datalist>
                <span className="shrink-0 text-xs text-muted">gm/dl</span>
              </div>
            </div>

            {/* Row 17: HIV | HBsAg */}
            <div className="grid grid-cols-[155px_1fr] items-center gap-2">
              <label className={labelCls}>HIV I &amp; HIV II :</label>
              <select
                className={inputCls}
                value={form.hiv}
                onChange={(e) => updateField("hiv", e.target.value)}
              >
                <option value=""></option>
                {form.hiv && !(POS_NEG_OPTIONS as readonly string[]).includes(form.hiv) && (
                  <option value={form.hiv}>{form.hiv}</option>
                )}
                {POS_NEG_OPTIONS.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-[155px_1fr] items-center gap-2">
              <label className={labelCls}>HBsAg :</label>
              <select
                className={inputCls}
                value={form.hbsag}
                onChange={(e) => updateField("hbsag", e.target.value)}
              >
                <option value=""></option>
                {form.hbsag && !(POS_NEG_OPTIONS as readonly string[]).includes(form.hbsag) && (
                  <option value={form.hbsag}>{form.hbsag}</option>
                )}
                {POS_NEG_OPTIONS.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
            </div>

            {/* Row 18: ANTI HCV | VDRL */}
            <div className="grid grid-cols-[155px_1fr] items-center gap-2">
              <label className={labelCls}>ANTI HCV :</label>
              <select
                className={inputCls}
                value={form.antiHcv}
                onChange={(e) => updateField("antiHcv", e.target.value)}
              >
                <option value=""></option>
                {form.antiHcv &&
                  !(POS_NEG_OPTIONS as readonly string[]).includes(form.antiHcv) && (
                    <option value={form.antiHcv}>{form.antiHcv}</option>
                  )}
                {POS_NEG_OPTIONS.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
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
              <div>
                <input
                  type="text"
                  inputMode="numeric"
                  className={`${inputCls} font-mono`}
                  value={form.expiryDate}
                  onChange={(e) => updateField("expiryDate", e.target.value)}
                  onBlur={() => setTouchedDates((p) => ({ ...p, expiryDate: true }))}
                />
                {touchedDates.expiryDate &&
                  form.expiryDate.trim().length > 0 &&
                  !parseTypedDotDate(form.expiryDate) && (
                    <div className="mt-0.5 text-[11px] font-medium text-danger">
                      Use dd.mm.yy or dd.mm.yyyy format
                    </div>
                  )}
              </div>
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

          <div className="mt-6 flex justify-end border-t border-subtle pt-4">
            <Button type="submit" disabled={submitting} className="px-6">
              <Save className="h-4 w-4" />
              <span>{submitting ? "Saving..." : "Save"}</span>
            </Button>
          </div>
        </Card>
      </form>
    </div>
  );
}
