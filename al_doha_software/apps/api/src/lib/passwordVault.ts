import crypto from "node:crypto";
import { env } from "../config/env.js";

const VAULT_PREFIX = "v1";

function deriveVaultKey(): Buffer {
  return crypto
    .createHash("sha256")
    .update(env.credentialVaultKey, "utf8")
    .digest();
}

/**
 * Encrypts a user password with AES-256-GCM so Super Admin can reveal credentials
 * on explicit audited request while authentication continues to rely strictly on Argon2id.
 */
export function encryptPasswordForVault(plain: string): string {
  const key = deriveVaultKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${VAULT_PREFIX}:${iv.toString("base64")}:${authTag.toString("base64")}:${encrypted.toString("base64")}`;
}

export function decryptPasswordFromVault(vault: string | null | undefined): string | null {
  if (!vault || !vault.startsWith(`${VAULT_PREFIX}:`)) return null;
  const parts = vault.split(":");
  if (parts.length !== 4) return null;
  try {
    const [, ivB64, tagB64, dataB64] = parts;
    const key = deriveVaultKey();
    const iv = Buffer.from(ivB64!, "base64");
    const tag = Buffer.from(tagB64!, "base64");
    const data = Buffer.from(dataB64!, "base64");
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(data), decipher.final()]);
    return decrypted.toString("utf8");
  } catch {
    return null;
  }
}
