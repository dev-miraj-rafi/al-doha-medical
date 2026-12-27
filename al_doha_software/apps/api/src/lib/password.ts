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
 * Simple minimum length password policy (4+ characters for all roles).
 */
export function validatePasswordPolicy(
  password: string,
  _roleCode: RoleCode
): { ok: true } | { ok: false; message: string } {
  if (password.length < 4) {
    return {
      ok: false,
      message: "Password must be at least 4 characters.",
    };
  }
  return { ok: true };
}
