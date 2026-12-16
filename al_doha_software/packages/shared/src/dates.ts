const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function parseIsoDateUtc(isoDate: string): Date {
  if (!ISO_DATE_RE.test(isoDate)) {
    throw new Error(`Invalid ISO date string: ${isoDate}`);
  }
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d!));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== m! - 1 ||
    dt.getUTCDate() !== d
  ) {
    throw new Error(`Calendar-invalid ISO date: ${isoDate}`);
  }
  return dt;
}

/**
 * Adds 90 calendar days to REG. DATE (Report Date) using UTC math.
 */
export function calculateExpiryDate(regDateIso: string): string {
  const dt = parseIsoDateUtc(regDateIso);
  dt.setUTCDate(dt.getUTCDate() + 90);
  return dt.toISOString().slice(0, 10);
}

/**
 * Computes completed age in years from DATE OF BIRTH relative to REG. DATE.
 * Automatically recalculates cleanly whenever REG. DATE changes during case edits.
 */
export function calculateAgeAtRegDate(dobIso: string, regDateIso: string): number {
  const dob = parseIsoDateUtc(dobIso);
  const reg = parseIsoDateUtc(regDateIso);

  if (reg.getTime() < dob.getTime()) {
    throw new Error("REG. DATE cannot be earlier than DATE OF BIRTH");
  }

  let age = reg.getUTCFullYear() - dob.getUTCFullYear();
  const monthDiff = reg.getUTCMonth() - dob.getUTCMonth();
  if (monthDiff < 0 || (monthDiff === 0 && reg.getUTCDate() < dob.getUTCDate())) {
    age -= 1;
  }
  return age;
}
