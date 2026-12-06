// Per-operation budget. No shared/global state and no user-controlled overrides.
// The byte budget limits buffered upstream content (a network chunk can be larger).
export interface NetworkLimits { requests: number; bytes: number; ms: number }
export const DEFAULT_NETWORK_LIMITS: Readonly<NetworkLimits> = Object.freeze({requests: 40, bytes: 8 * 1024 * 1024, ms: 60_000});
export type NetworkLimitReason = "requests" | "bytes" | "deadline" | "upstream_rate_limit";
export class CircleCiRateLimitError extends Error {
  constructor(readonly retryAfterSeconds: number | null) {
    super("CircleCI API v3 rate limit exceeded." + (retryAfterSeconds === null ? " Retry after the indicated interval." : " Retry after " + retryAfterSeconds + " seconds."));
    this.name = "CircleCiRateLimitError";
  }
}
export class NetworkBudget {
  private readonly deadline: number;
  private requestsUsed = 0;
  private bytesUsed = 0;
  private reason: NetworkLimitReason | null = null;
  private rateLimit: CircleCiRateLimitError | undefined;
  constructor(private readonly limits: Readonly<NetworkLimits> = DEFAULT_NETWORK_LIMITS, private readonly now: () => number = Date.now) {
    for (const n of Object.values(limits)) if (!Number.isSafeInteger(n) || n < 1) throw new Error("Invalid internal network budget.");
    this.deadline = now() + limits.ms;
  }
  private fail(reason: NetworkLimitReason): never {
    this.reason ??= reason;
    throw new Error("CircleCI operation network budget reached (" + reason + ").");
  }
  assertTime(): void { if (this.now() >= this.deadline) this.fail("deadline"); }
  begin(existing?: AbortSignal | null): AbortSignal {
    if (this.rateLimit) throw this.rateLimit;
    this.assertTime();
    if (this.requestsUsed >= this.limits.requests) this.fail("requests");
    if (this.bytesRemaining() === 0) this.fail("bytes");
    this.requestsUsed++;
    const deadlineSignal = AbortSignal.timeout(Math.max(1, this.deadline - this.now()));
    return existing ? AbortSignal.any([existing, deadlineSignal]) : deadlineSignal;
  }
  bytesRemaining(): number { return Math.max(0, this.limits.bytes - this.bytesUsed); }
  consumeBytes(n: number): void {
    if (!Number.isSafeInteger(n) || n < 0 || n > this.bytesRemaining()) this.fail("bytes");
    this.bytesUsed += n;
  }
  markRateLimit(error: CircleCiRateLimitError): void { this.rateLimit ??= error; this.reason ??= "upstream_rate_limit"; }
  markByteLimit(): void { this.reason ??= "bytes"; }
  snapshot() {
    if (this.now() >= this.deadline) this.reason ??= "deadline";
    return { max_requests: this.limits.requests, requests_used: this.requestsUsed, max_buffered_bytes: this.limits.bytes,
      buffered_bytes: this.bytesUsed, max_duration_ms: this.limits.ms, limit_reached: this.reason !== null, reason: this.reason,
      upstream_rate_limited: Boolean(this.rateLimit), retry_after_seconds: this.rateLimit?.retryAfterSeconds ?? null };
  }
}
