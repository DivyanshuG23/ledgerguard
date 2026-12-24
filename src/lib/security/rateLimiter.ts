import { NextResponse } from "next/server";
import type { ApiErrorEnvelope } from "@/lib/api/errors";

export interface RateLimitConfig {
  bucket: string;
  identifier: string;
  maxRequests: number;
  windowMs: number;
  nowMs?: number;
}

export interface RateLimitVerdict {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
  resetAtUnix: number;
}

const MAX_BUCKETS = 10_000;
const timestampsByKey = new Map<string, number[]>();

function pruneStaleBuckets(cutoffMs: number): void {
  for (const [key, stamps] of timestampsByKey.entries()) {
    const fresh = stamps.filter((t) => t > cutoffMs);
    if (fresh.length === 0) {
      timestampsByKey.delete(key);
    } else {
      timestampsByKey.set(key, fresh);
    }
  }
}

/**
 * Evaluates a sliding-window rate limit check in O(k) where k <= maxRequests.
 */
export function checkRateLimit(config: RateLimitConfig): RateLimitVerdict {
  const now = config.nowMs ?? Date.now();
  const cutoff = now - config.windowMs;
  const key = `${config.bucket}:${config.identifier}`;

  if (timestampsByKey.size > MAX_BUCKETS) {
    pruneStaleBuckets(cutoff);
  }

  const existing = timestampsByKey.get(key) ?? [];
  const active = existing.filter((ts) => ts > cutoff);

  if (active.length >= config.maxRequests) {
    const oldest = active[0] ?? now;
    const resetMs = oldest + config.windowMs;
    const retryAfterSeconds = Math.max(1, Math.ceil((resetMs - now) / 1000));
    timestampsByKey.set(key, active);

    return {
      allowed: false,
      limit: config.maxRequests,
      remaining: 0,
      retryAfterSeconds,
      resetAtUnix: Math.ceil(resetMs / 1000),
    };
  }

  active.push(now);
  timestampsByKey.set(key, active);

  const oldest = active[0] ?? now;
  const resetAtUnix = Math.ceil((oldest + config.windowMs) / 1000);
  return {
    allowed: true,
    limit: config.maxRequests,
    remaining: Math.max(0, config.maxRequests - active.length),
    retryAfterSeconds: 0,
    resetAtUnix,
  };
}

/**
 * Extracts a stable caller identifier from proxy headers safely for Next.js Route Handlers.
 */
export function getRequestClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "local-client";
}

/**
 * Enforces an HTTP sliding-window rate limit and returns a standard 429 JSON response when exceeded.
 */
export function enforceRateLimit(options: {
  request: Request;
  bucket: string;
  maxRequests: number;
  windowMs: number;
  subjectId?: string;
}): NextResponse<ApiErrorEnvelope> | null {
  const ip = getRequestClientIp(options.request);
  const identifier = options.subjectId ? `${options.subjectId}:${ip}` : ip;

  const verdict = checkRateLimit({
    bucket: options.bucket,
    identifier,
    maxRequests: options.maxRequests,
    windowMs: options.windowMs,
  });

  if (verdict.allowed) {
    return null;
  }

  return NextResponse.json(
    {
      error: {
        code: "RATE_LIMITED",
        message: `Too many requests. Please retry in ${verdict.retryAfterSeconds} second(s).`,
      },
    },
    {
      status: 429,
      headers: {
        "Retry-After": String(verdict.retryAfterSeconds),
        "X-RateLimit-Limit": String(verdict.limit),
        "X-RateLimit-Remaining": "0",
        "X-RateLimit-Reset": String(verdict.resetAtUnix),
      },
    }
  );
}

export function resetRateLimiterForTests(): void {
  timestampsByKey.clear();
}
