const SENSITIVE_KEYS = new Set([
  "password",
  "password_hash",
  "passwordhash",
  "newpassword",
  "new_password",
  "passport_no",
  "passportno",
  "passport_no_raw",
  "passport_no_norm",
  "token",
  "tokenhash",
  "token_hash",
  "cookie",
  "authorization",
  "csrftoken",
  "csrf_token",
  "full_name",
  "fullname",
]);

/**
 * Recursively strips PII and secret values before writing logs or application_errors.
 */
export function redactSensitive(value: unknown, depth = 0): unknown {
  if (depth > 6 || value === null || value === undefined) {
    return value;
  }
  if (typeof value === "string") {
    return value
      .replace(/(Bearer\s+)[A-Za-z0-9\-._~+/]+=*/gi, "$1[REDACTED]")
      .replace(/(aldoha_sid=)[^;\s]+/gi, "$1[REDACTED]");
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactSensitive(item, depth + 1));
  }
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEYS.has(k.toLowerCase())) {
        out[k] = "[REDACTED]";
      } else {
        out[k] = redactSensitive(v, depth + 1);
      }
    }
    return out;
  }
  return value;
}
