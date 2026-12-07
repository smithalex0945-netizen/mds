import { createCipheriv, createDecipheriv, createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

/**
 * Stage 11 — TOTP (RFC 6238, SHA-1, 30s steps, 6 digits) for OWNER MFA,
 * plus AES-256-GCM encryption of the stored TOTP secret.
 *
 * No new dependency: Node's crypto covers HMAC, AES-GCM, and scrypt.
 * The plaintext secret is never persisted — only the encrypted blob.
 */

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32Encode(input: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = "";
  for (const byte of input) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  return output;
}

export function base32Decode(input: string): Buffer {
  const clean = input.replace(/=+$/g, "").toUpperCase();
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const char of clean) {
    const index = BASE32_ALPHABET.indexOf(char);
    if (index < 0) throw new Error("Invalid base32 character in TOTP secret");
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

/** 20 random bytes (160 bits) as a base32 secret, the authenticator-app standard. */
export function generateTotpSecret(): string {
  return base32Encode(randomBytes(20));
}

function hotp(secret: Buffer, counter: bigint, digits = 6): string {
  const counterBuffer = Buffer.alloc(8);
  counterBuffer.writeBigUInt64BE(counter);
  const hmac = createHmac("sha1", secret).update(counterBuffer).digest();
  const offset = hmac[hmac.length - 1]! & 0x0f;
  const code =
    ((hmac[offset]! & 0x7f) << 24) |
    ((hmac[offset + 1]! & 0xff) << 16) |
    ((hmac[offset + 2]! & 0xff) << 8) |
    (hmac[offset + 3]! & 0xff);
  return String(code % 10 ** digits).padStart(digits, "0");
}

export function totpCode(secretBase32: string, nowMs: number = Date.now(), stepSeconds = 30, digits = 6): string {
  const counter = BigInt(Math.floor(nowMs / 1000 / stepSeconds));
  return hotp(base32Decode(secretBase32), counter, digits);
}

/**
 * Verifies a TOTP code within ±1 step (past/present/next) to absorb phone
 * clock skew. Comparison is timing-safe; codes are never logged.
 */
export function verifyTotpCode(
  secretBase32: string,
  code: string,
  nowMs: number = Date.now(),
  stepSeconds = 30,
  digits = 6,
  window = 1,
): boolean {
  if (!/^\d{6}$/.test(code)) return false;
  const secret = base32Decode(secretBase32);
  const counter = BigInt(Math.floor(nowMs / 1000 / stepSeconds));
  for (let delta = -window; delta <= window; delta += 1) {
    const expected = hotp(secret, counter + BigInt(delta), digits);
    const a = Buffer.from(expected);
    const b = Buffer.from(code);
    if (a.length === b.length && timingSafeEqual(a, b)) return true;
  }
  return false;
}

export function totpProvisioningUri(secretBase32: string, accountEmail: string, issuer = "MDS"): string {
  const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(accountEmail)}`;
  return `otpauth://totp/${label}?secret=${secretBase32}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}

// ── Secret encryption ─────────────────────────────────────────────────────

/** Derives the 32-byte AES key from the env key (base64) or, as a dev-only fallback, from the JWT secret. */
export function deriveMfaKey(mfaEncryptionKeyB64: string | undefined, jwtSecret: string): Buffer {
  if (mfaEncryptionKeyB64) {
    const key = Buffer.from(mfaEncryptionKeyB64, "base64");
    if (key.length !== 32) throw new Error("MFA_ENCRYPTION_KEY must be 32 bytes, base64-encoded");
    return key;
  }
  // Dev fallback: scrypt over the JWT secret with a fixed salt. Production
  // must set MFA_ENCRYPTION_KEY (see env.ts) so key rotation is possible
  // without rotating JWTs.
  return scryptSync(jwtSecret, "mds-mfa-key-v1", 32);
}

/**
 * Encrypts a TOTP secret with AES-256-GCM. Stored format (base64):
 * iv (12) || auth tag (16) || ciphertext.
 */
export function encryptTotpSecret(secret: string, key: Buffer): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, ciphertext]).toString("base64");
}

export function decryptTotpSecret(encryptedBase64: string, key: Buffer): string {
  const data = Buffer.from(encryptedBase64, "base64");
  if (data.length < 28) throw new Error("Invalid encrypted TOTP secret");
  const iv = data.subarray(0, 12);
  const tag = data.subarray(12, 28);
  const ciphertext = data.subarray(28);
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
}

/** Ten one-time backup codes ("XXXX-XXXX"); each is hashed with scrypt before storage. */
export function generateBackupCodes(count = 10): string[] {
  const codes: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const part = () => randomBytes(2).readUInt16BE(0) % 10000;
    codes.push(`${String(part()).padStart(4, "0")}-${String(part()).padStart(4, "0")}`);
  }
  return codes;
}
