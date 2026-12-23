/**
 * Sliding-window in-memory rate limiter.
 * Enforces strict fan chat limit: max 5 messages per 10 seconds per user.
 */

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  limit: number;
  retryAfterSeconds: number;
}

class SlidingWindowRateLimiter {
  private buckets = new Map<string, number[]>();

  check(key: string, maxRequests: number, windowMs: number): RateLimitResult {
    const now = Date.now();
    const cutoff = now - windowMs;
    const timestamps = (this.buckets.get(key) ?? []).filter((ts) => ts > cutoff);

    if (timestamps.length >= maxRequests) {
      const oldest = timestamps[0];
      const retryAfterMs = Math.max(100, oldest + windowMs - now);
      this.buckets.set(key, timestamps);
      return {
        allowed: false,
        remaining: 0,
        limit: maxRequests,
        retryAfterSeconds: Math.ceil(retryAfterMs / 1000),
      };
    }

    timestamps.push(now);
    this.buckets.set(key, timestamps);
    return {
      allowed: true,
      remaining: Math.max(0, maxRequests - timestamps.length),
      limit: maxRequests,
      retryAfterSeconds: 0,
    };
  }

  reset(key?: string): void {
    if (key) {
      this.buckets.delete(key);
    } else {
      this.buckets.clear();
    }
  }
}

export const rateLimiter = new SlidingWindowRateLimiter();

export const CHAT_RATE_LIMIT = {
  maxMessages: 5,
  windowMs: 10_000,
} as const;

export function checkChatRateLimit(userId: string): RateLimitResult {
  return rateLimiter.check(
    `chat:${userId}`,
    CHAT_RATE_LIMIT.maxMessages,
    CHAT_RATE_LIMIT.windowMs
  );
}
