import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

/**
 * Encrypts store secrets (gateway API keys) at rest with AES-256-GCM.
 * The key is derived from BETTER_AUTH_SECRET, so no extra environment variable is needed.
 * Rotating BETTER_AUTH_SECRET makes stored keys unreadable: stores then reconnect their gateway.
 */
function key() {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("BETTER_AUTH_SECRET is not set");
  return Buffer.from(hkdfSync("sha256", secret, "kasivo", "gateway-secrets-v1", 32));
}

export function seal(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), data.toString("base64url")].join(".");
}

export function open(sealed: string): string {
  const [v, iv, tag, data] = sealed.split(".");
  if (v !== "v1" || !iv || !tag || !data) throw new Error("Unknown secret format");
  const decipher = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64url"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(data, "base64url")), decipher.final()]).toString("utf8");
}

/** "xnd_development_abcd…wxyz" → "xnd_development_…wxyz" for display. */
export function maskSecret(s: string) {
  const prefix = s.match(/^[a-z]+_(?:development|production)_/)?.[0] ?? "";
  return `${prefix}…${s.slice(-4)}`;
}
