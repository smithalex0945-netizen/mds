import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from "node:crypto";

// OWASP-aligned scrypt work factor for new hashes. Existing hashes with
// weaker parameters still verify (within strict bounds) so logins keep
// working; password changes rehash at the current strength.
const SCRYPT_N = 131072;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LENGTH = 64;
const SCRYPT_MAXMEM = 256 * 1024 * 1024;

const MIN_N = 16384;
const MAX_N = 262144;
const MAX_R = 16;
const MAX_P = 4;

function scryptAsync(password: string, salt: Buffer, keyLength: number, options: ScryptOptions): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, keyLength, { ...options, maxmem: SCRYPT_MAXMEM }, (error, derivedKey) => {
      if (error) reject(error);
      else resolve(derivedKey);
    });
  });
}

function isPowerOfTwo(value: number): boolean {
  return value > 0 && (value & (value - 1)) === 0;
}

/**
 * Hashes a password with scrypt and a random per-password salt.
 * Stored format: scrypt$N$r$p$saltBase64$hashBase64
 */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const derived = await scryptAsync(password, salt, KEY_LENGTH, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
  });
  return ["scrypt", SCRYPT_N, SCRYPT_R, SCRYPT_P, salt.toString("base64"), derived.toString("base64")].join("$");
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;
  const nRaw = parts[1];
  const rRaw = parts[2];
  const pRaw = parts[3];
  const saltB64 = parts[4];
  const hashB64 = parts[5];
  if (!nRaw || !rRaw || !pRaw || !saltB64 || !hashB64) return false;
  const n = Number(nRaw);
  const r = Number(rRaw);
  const p = Number(pRaw);
  // Reject out-of-bounds stored parameters so a corrupted/hostile record
  // cannot force extreme CPU/memory use during verification.
  if (!Number.isInteger(n) || !isPowerOfTwo(n) || n < MIN_N || n > MAX_N) return false;
  if (!Number.isInteger(r) || r < 1 || r > MAX_R) return false;
  if (!Number.isInteger(p) || p < 1 || p > MAX_P) return false;
  const salt = Buffer.from(saltB64, "base64");
  const expected = Buffer.from(hashB64, "base64");
  if (salt.length < 8 || salt.length > 64 || expected.length < 32 || expected.length > 128) return false;
  try {
    const derived = await scryptAsync(password, salt, expected.length, { N: n, r, p });
    return derived.length === expected.length && timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

let dummyHashPromise: Promise<string> | null = null;

/**
 * Runs a full scrypt verification against a dummy hash so login timing does
 * not reveal whether an account exists.
 */
export async function verifyDummyPassword(password: string): Promise<false> {
  dummyHashPromise ??= hashPassword("mds-dummy-password-for-timing-equalisation");
  const dummyHash = await dummyHashPromise;
  await verifyPassword(password, dummyHash);
  return false;
}
