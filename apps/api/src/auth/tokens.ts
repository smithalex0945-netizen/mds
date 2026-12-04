import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { UserRoleSchema, type UserRole } from "@mds/shared";

export interface AccessTokenClaims {
  sub: string;
  email: string;
  role: UserRole;
  branchId: string | null;
  /** Token version; bumped on password change / forced sign-out. */
  tv: number;
  iss: string;
  aud: string;
  iat: number;
  exp: number;
}

export interface JwtOptions {
  issuer: string;
  audience: string;
  keyId: string;
}

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input).toString("base64url");
}

function sign(signingInput: string, secret: string): string {
  return createHmac("sha256", secret).update(signingInput).digest("base64url");
}

/**
 * Minimal HS256 JWT signing/verification built on Node crypto.
 * Only HS256 is accepted; signature comparison is timing-safe and expiry,
 * issuer, audience, key id, and role are always checked.
 */
export function signAccessToken(
  claims: Omit<AccessTokenClaims, "iat" | "exp" | "iss" | "aud">,
  secret: string,
  ttlSeconds: number,
  jwt: JwtOptions,
  nowSeconds: number = Math.floor(Date.now() / 1000),
): string {
  const header = base64UrlEncode(JSON.stringify({ alg: "HS256", typ: "JWT", kid: jwt.keyId }));
  const payload = base64UrlEncode(
    JSON.stringify({ ...claims, iss: jwt.issuer, aud: jwt.audience, iat: nowSeconds, exp: nowSeconds + ttlSeconds }),
  );
  const signingInput = `${header}.${payload}`;
  return `${signingInput}.${sign(signingInput, secret)}`;
}

export function verifyAccessToken(
  token: string,
  secret: string,
  jwt: JwtOptions,
  nowSeconds: number = Math.floor(Date.now() / 1000),
): AccessTokenClaims | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const header = parts[0];
  const payload = parts[1];
  const signature = parts[2];
  if (!header || !payload || !signature) return null;
  const expected = sign(`${header}.${payload}`, secret);
  const givenBuf = Buffer.from(signature);
  const expectedBuf = Buffer.from(expected);
  if (givenBuf.length !== expectedBuf.length || !timingSafeEqual(givenBuf, expectedBuf)) {
    return null;
  }
  try {
    const headerJson = JSON.parse(Buffer.from(header, "base64url").toString("utf8")) as {
      alg?: string;
      kid?: string;
    };
    if (headerJson.alg !== "HS256" || headerJson.kid !== jwt.keyId) return null;
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as AccessTokenClaims;
    if (typeof claims.exp !== "number" || claims.exp <= nowSeconds) return null;
    if (claims.iss !== jwt.issuer || claims.aud !== jwt.audience) return null;
    if (typeof claims.sub !== "string" || claims.sub.length === 0) return null;
    if (!UserRoleSchema.safeParse(claims.role).success) return null;
    if (typeof claims.tv !== "number" || !Number.isInteger(claims.tv) || claims.tv < 1) return null;
    if (claims.branchId !== null && typeof claims.branchId !== "string") return null;
    return claims;
  } catch {
    return null;
  }
}

/** Opaque refresh token; only its SHA-256 hash is stored server-side. */
export function createRefreshToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashRefreshToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
