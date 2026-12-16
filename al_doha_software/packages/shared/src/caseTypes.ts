export const MEDICAL_STATUSES = ["PENDING", "FIT", "UNFIT", "HELD_UP"] as const;
export type MedicalStatus = (typeof MEDICAL_STATUSES)[number];

export const CASE_STATUSES = [
  "DRAFT",
  "AWAITING_ATTACHMENTS",
  "READY_FOR_REPORT",
  "ISSUED",
  "PRINTED",
  "DELIVERED",
  "REQUIRES_CORRECTION",
  "CANCELLED",
  "ARCHIVED",
] as const;
export type CaseStatus = (typeof CASE_STATUSES)[number];

export const ATTACHMENT_TYPES = ["PHOTO", "FINGERPRINT", "XRAY"] as const;
export type AttachmentType = (typeof ATTACHMENT_TYPES)[number];

export const ATTACHMENT_COMPUTED_STATUSES = [
  "MISSING",
  "UPLOAD_PENDING",
  "UPLOADED",
  "VERIFIED",
  "REJECTED",
  "UPLOAD_FAILED",
] as const;
export type AttachmentComputedStatus = (typeof ATTACHMENT_COMPUTED_STATUSES)[number];

export const VERIFICATION_STATUSES = ["UPLOADED", "VERIFIED", "REJECTED"] as const;
export type VerificationStatus = (typeof VERIFICATION_STATUSES)[number];

// Exact legacy form select options from origial_format/Form/feild_of_form.html
export const GENDER_OPTIONS = ["MALE", "FEMALE"] as const;
export const MARITAL_STATUS_OPTIONS = ["UNMARRIED", "MARRIED"] as const;
export const BLOOD_GROUP_OPTIONS = [
  '"A" (+VE)',
  '"A" (-VE)',
  '"B" (+VE)',
  '"B" (-VE)',
  '"O" (+VE)',
  '"O" (-VE)',
  '"AB" (+VE)',
  '"AB" (-VE)',
] as const;
export const VDRL_OPTIONS = ["NON-REACTIVE", "REACTIVE"] as const;
export const TPHA_OPTIONS = ["NEGATIVE", "POSITIVE"] as const;
export const PREGNANCY_OPTIONS = ["NOT APPLICABLE", "NEGATIVE", "POSITIVE"] as const;
export const TOXICOLOGY_OPTIONS = ["NEGATIVE", "POSITIVE"] as const;
export const LEPROSY_OPTIONS = ["Not Applicable", "NEGATIVE", "POSITIVE"] as const;
