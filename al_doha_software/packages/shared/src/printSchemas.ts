import { z } from "zod";

export const REPORT_FORMAT_CODES = [
  "ONLINE_QR",
  "ONLINE_SIGN",
  "PRE_TEST",
  "SINGLE_TEST",
  "MONEY_RECEIPT",
] as const;

export type ReportFormatCode = (typeof REPORT_FORMAT_CODES)[number];

export const REPORT_FORMAT_LABELS: Record<ReportFormatCode, string> = {
  ONLINE_QR: "Online Report (QR)",
  ONLINE_SIGN: "Online Report (Sign & Seal)",
  PRE_TEST: "Pre-Test Report",
  SINGLE_TEST: "Single Test / Check-Up",
  MONEY_RECEIPT: "Money Receipt",
};

export interface IssuedReportSnapshotV1 {
  schema_version: 1;
  branding: {
    letterhead_key: string;
    doctor_sign_key: string;
    office_seal_key: string;
    clinic_name: string;
    clinic_address: string;
  };
  case: {
    reg_no: string;
    reg_date: string;
    exam_date: string;
    expiry_date: string;
    country: string;
    company: string;
    agency: string;
    medical_status: string;
    remarks: string;
    receipt: {
      amount: string;
      paid: string;
      in_word: string;
    };
  };
  patient: {
    full_name: string;
    father_name: string;
    mother_name: string;
    passport_no: string;
    dob: string;
    age_years: number | null;
    gender: string;
    marital_status: string;
    religion: string;
    nationality: string;
    issue_date: string;
    issue_place: string;
  };
  vitals_and_lab: {
    height_cm: string;
    weight_kg: string;
    bp: string;
    pulse_bpm: string;
    chest_xray: string;
    sugar: string;
    albumin: string;
    malaria: string;
    microfilaria: string;
    blood_group: string;
    haemoglobin: string;
    rbs: string;
    s_bilirubin: string;
    sgpt: string;
    sgot: string;
    creatinine: string;
    hiv: string;
    hbsag: string;
    anti_hcv: string;
    vdrl: string;
    tpha: string;
    pregnancy: string;
    opiates: string;
    amphetamine: string;
    cannabinoids: string;
    leprosy: string;
  };
  single_test: {
    test_name: string;
    result: string;
    comments: string;
    medicines: [string, string, string, string];
  };
  media_versions: {
    photo_version_id: string | null;
    fingerprint_version_id: string | null;
    xray_version_id: string | null;
  };
  verification: {
    token: string;
    qr_url: string;
  };
}

export function formatDateDDMMYYYY(isoDate: string | null | undefined): string {
  if (!isoDate) return "";
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate);
  if (!match) return isoDate;
  return `${match[3]}.${match[2]}.${match[1]}`;
}

export const issueSnapshotSchema = z.object({
  formatCode: z.enum(REPORT_FORMAT_CODES),
});

export const recordPrintEventSchema = z.object({
  reprintReason: z.string().trim().max(300).optional(),
});

export const confirmDeliverySchema = z.object({
  receivedByName: z.string().trim().min(2).max(160),
  receiverPhone: z
    .union([z.string().trim().max(40), z.null()])
    .optional()
    .transform((v) => (v === "" || v === undefined ? null : v)),
  notes: z
    .union([z.string().trim().max(300), z.null()])
    .optional()
    .transform((v) => (v === "" || v === undefined ? null : v)),
});
