import type { FastifyReply, FastifyRequest } from "fastify";

export interface RateLimitOptions {
  /** Maximum requests allowed per key inside the window. */
  max: number;
  windowMs: number;
  /** Derives the bucket key; return null to skip limiting this request. */
  key: (request: FastifyRequest) => string | null;
  message?: string;
}

interface Bucket {
  count: number;
  resetAt: number;
}

/**
 * Small in-memory fixed-window limiter. Enough for a single-instance pilot
 * API; move buckets to Redis before running multiple API instances.
 */
export function createRateLimiter(options: RateLimitOptions) {
  const buckets = new Map<string, Bucket>();

  return async function rateLimit(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const key = options.key(request);
    if (!key) return;
    const now = Date.now();
    let bucket = buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + options.windowMs };
      buckets.set(key, bucket);
    }
    bucket.count += 1;
    if (bucket.count > options.max) {
      const retryAfterSeconds = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      await reply
        .code(429)
        .header("retry-after", String(retryAfterSeconds))
        .send({
          error: "RATE_LIMITED",
          message: options.message ?? "Too many requests; retry later",
          retryAfterSeconds,
          requestId: request.id,
        });
    }
    // Opportunistic cleanup so the map cannot grow without bound.
    if (buckets.size > 10_000) {
      for (const [bucketKey, value] of buckets) {
        if (value.resetAt <= now) buckets.delete(bucketKey);
      }
    }
  };
}

export function bodyStringField(request: FastifyRequest, field: string): string | null {
  const body = request.body as Record<string, unknown> | null;
  const value = body?.[field];
  return typeof value === "string" && value.length > 0 ? value : null;
}
