/**
 * Normalizes passport numbers for duplicate person matching (uppercase alphanumeric only).
 */
export function normalizePassportNo(raw: string): string {
  return raw.trim().replace(/[\s-]+/g, "").toUpperCase();
}

/**
 * Normalizes manual REG. NO (e.g. " f-26-2135 " -> "F-26-2135").
 */
export function normalizeRegNo(raw: string): string {
  return raw.trim().toUpperCase();
}
