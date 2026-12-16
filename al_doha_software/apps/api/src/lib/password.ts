import argon2 from "argon2";
import type { RoleCode } from "@aldoha/shared";

const ARGON2_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 65536, // 64 MB
  timeCost: 3,
  parallelism: 1,
} as const;

export async function hashPassword(plain: string): Promise<string> {
  return argon2.hash(plain, ARGON2_OPTIONS);
}

export async function verifyPassword(hash: string, plain: string): Promise<boolean> {
  try {
    return await argon2.verify(hash, plain);
  } catch {
    return false;
  }
}

/**
 * Enforces D-12 strong password policy for Super Admin (14+ chars + mixed classes)
 * and standard 8+ chars for staff accounts.
 */
export function validatePasswordPolicy(
  password: string,
  roleCode: RoleCode
): { ok: true } | { ok: false; message: string } {
  if (roleCode === "SUPER_ADMIN") {
    const strong =
      password.length >= 14 &&
      /[A-Z]/.test(password) &&
      /[a-z]/.test(password) &&
      /\d/.test(password) &&
      /[^A-Za-z0-9]/.test(password);
    if (!strong) {
      return {
        ok: false,
        message:
          "Super Admin password must be at least 14 characters and include uppercase, lowercase, number, and symbol.",
      };
    }
    return { ok: true };
  }

  if (password.length < 8) {
    return {
      ok: false,
      message: "Password must be at least 8 characters.",
    };
  }
  return { ok: true };
}
