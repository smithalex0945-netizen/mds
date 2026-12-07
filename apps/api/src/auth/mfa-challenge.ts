import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Stage 11 — short-lived, single-purpose challenge tokens for the MFA and
 * password-reset setup flows. A challenge is `base64url(payload).base64url(hmac)`,
 * HMAC-SHA256 over the JWT secret; no server-side state, 5-minute expiry.
 * It authorises exactly one purpose (`mfa-verify` or `mfa-setup`) for one
 * user, so a stolen challenge cannot mint sessions or change passwords.
 */

export type MfaChallengePurpose = "mfa-verify" | "mfa-setup";

export function createMfaChallenge(
  jwtSecret: string,
  userId: string,
  purpose: MfaChallengePurpose,
  ttlSeconds: number,
  nowMs: number = Date.now(),
): string {
  const payload = JSON.stringify({ u: userId, p: purpose, exp: Math.floor(nowMs / 1000) + ttlSeconds });
  const encoded = Buffer.from(payload, "utf8").toString("base64url");
  const sig = createHmac("sha256", jwtSecret).update(encoded).digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifyMfaChallenge(
  jwtSecret: string,
  challenge: string,
  purpose: MfaChallengePurpose,
  nowMs: number = Date.now(),
): string | null {
  const parts = challenge.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts as [string, string];
  const expected = createHmac("sha256", jwtSecret).update(encoded).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as {
      u?: unknown;
      p?: unknown;
      exp?: unknown;
    };
    if (payload.p !== purpose) return null;
    if (typeof payload.u !== "string" || payload.u.length === 0) return null;
    if (typeof payload.exp !== "number" || payload.exp <= Math.floor(nowMs / 1000)) return null;
    return payload.u;
  } catch {
    return null;
  }
}
