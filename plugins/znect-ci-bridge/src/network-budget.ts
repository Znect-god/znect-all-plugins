// Per-operation budget. No shared/global state and no user-controlled overrides.
// The byte budget limits buffered upstream content (a network chunk can be larger).
export interface NetworkLimits { requests: number; bytes: number; ms: number }
export const DEFAULT_NETWORK_LIMITS: Readonly<NetworkLimits> = Object.freeze({requests: 40, bytes: 8 * 1024 * 1024, ms: 60_000});
// Dedicated internal streaming operation only. Do not enlarge ordinary read budgets.
export const STREAM_LOG_MAX_BYTES=25*1024*1024;
const STREAM_LOG_NETWORK_LIMITS:Readonly<NetworkLimits>=Object.freeze({requests:40,bytes:STREAM_LOG_MAX_BYTES+2*1024*1024,ms:60_000});
export function createStreamLogBudget():NetworkBudget {return new NetworkBudget(STREAM_LOG_NETWORK_LIMITS);}
export type NetworkLimitReason = "requests" | "bytes" | "deadline" | "upstream_rate_limit";
export class CircleCiRateLimitError extends Error {
  constructor(readonly retryAfterSeconds: number | null) {
    super("CircleCI API v3 rate limit exceeded." + (retryAfterSeconds === null ? " Retry after the indicated interval." : " Retry after " + retryAfterSeconds + " seconds."));
    this.name = "CircleCiRateLimitError";
  }
}
export class NetworkBudget {
  private readonly deadline: number;
  private lastTime: number;
  private clockFailed=false;
  private requestsUsed = 0;
  private requestCap: number;
  private bytesUsed = 0;
  private reason: NetworkLimitReason | null = null;
  private rateLimit: CircleCiRateLimitError | undefined;
  constructor(private readonly limits: Readonly<NetworkLimits> = DEFAULT_NETWORK_LIMITS, private readonly now: () => number = () => performance.now(), private readonly parent?: NetworkBudget) {
    for (const n of Object.values(limits)) if (!Number.isSafeInteger(n) || n < 1) throw new Error("Invalid internal network budget.");
    const start=now();
    if(!Number.isFinite(start)||start<0)throw new Error("Invalid internal network clock.");
    this.lastTime=start;
    this.deadline = start + limits.ms;
    this.requestCap=limits.requests;
  }
  // Sequential comparison phases share one hard aggregate budget; each is
  // limited to half the parent capacity. Local exhaustion must not poison
  // the sibling, but upstream throttling always stops both.
  forkHalf(): NetworkBudget {
    return new NetworkBudget({requests:Math.max(1,Math.floor(this.limits.requests/2)),
      bytes:Math.max(1,Math.floor(this.limits.bytes/2)),ms:Math.max(1,Math.floor(this.limits.ms/2))},this.now,this);
  }
  private fail(reason: NetworkLimitReason): never {
    this.reason ??= reason;
    throw new Error("CircleCI operation network budget reached (" + reason + ").");
  }
  // A monotonic elapsed clock must never reopen a closed operation. Preserve
  // the first limit reason and fail closed even if an injected clock regresses.
  private sampleTime():number|null {
    const n=this.now();if(!Number.isFinite(n)||n<this.lastTime){this.clockFailed=true;this.reason??="deadline";return null;}
    this.lastTime=n;return n;
  }
  assertTime(): void { this.parent?.assertTime(); const n=this.sampleTime(); if(n===null||this.clockFailed||this.reason==="deadline"||n>=this.deadline)this.fail("deadline"); }
  // Body readers may share the existing deadline without spending another request.
  bodySignal(existing?:AbortSignal|null):AbortSignal {
    this.assertTime();
    const local=AbortSignal.timeout(Math.max(1,Math.floor(this.deadline-this.lastTime)));
    const parent=this.parent?.bodySignal(existing)??existing;
    return parent?AbortSignal.any([parent,local]):local;
  }
  // Trusted internal caller can only narrow the current cumulative ceiling.
  // Never reset the count, reopen an exhausted operation, enlarge the original
  // limit or alter bytes/deadline. A shared parent remains equally binding.
  restrictRequests(maximum:number): {max_provider_requests:number} {
    if(!Number.isSafeInteger(maximum)||maximum<0||maximum>this.requestCap)throw Error("Invalid internal network request restriction.");
    this.requestCap=maximum;
    if(this.requestsUsed>maximum)this.fail("requests");
    return {max_provider_requests:this.requestCap};
  }
  begin(existing?: AbortSignal | null): AbortSignal {
    if (this.rateLimit) throw this.rateLimit;
    if (this.parent?.rateLimit) throw this.parent.rateLimit;
    this.assertTime();
    if (this.requestsUsed >= this.requestCap) this.fail("requests");
    if (this.bytesRemaining() === 0) this.fail("bytes");
    const upstreamSignal=this.parent?.begin(existing)??existing;
    this.requestsUsed++;
    const deadlineSignal = AbortSignal.timeout(Math.max(1, Math.floor(this.deadline - this.lastTime)));
    return upstreamSignal ? AbortSignal.any([upstreamSignal, deadlineSignal]) : deadlineSignal;
  }
  bytesRemaining(): number { return Math.min(Math.max(0,this.limits.bytes-this.bytesUsed),this.parent?.bytesRemaining()??Infinity); }
  consumeBytes(n: number): void {
    if (!Number.isSafeInteger(n) || n < 0 || n > this.bytesRemaining()) this.fail("bytes");
    this.parent?.consumeBytes(n);
    this.bytesUsed += n;
  }
  markRateLimit(error: CircleCiRateLimitError): void { this.rateLimit ??= error; this.reason ??= "upstream_rate_limit"; this.parent?.markRateLimit(error); }
  markByteLimit(): void { this.reason ??= "bytes"; if(this.parent?.bytesRemaining()===0)this.parent.markByteLimit(); }
  snapshot(): {max_requests:number;requests_used:number;max_buffered_bytes:number;buffered_bytes:number;max_duration_ms:number;limit_reached:boolean;reason:NetworkLimitReason|null;upstream_rate_limited:boolean;retry_after_seconds:number|null} {
    const time=this.sampleTime();if(time===null||time>=this.deadline)this.reason??="deadline";
    const parent=this.parent?.snapshot();
    const rateLimit=this.rateLimit??this.parent?.rateLimit;
    const reason=this.reason??parent?.reason??null;
    return { max_requests: this.requestCap, requests_used: this.requestsUsed, max_buffered_bytes: this.limits.bytes,
      buffered_bytes: this.bytesUsed, max_duration_ms: this.limits.ms, limit_reached: reason !== null, reason,
      upstream_rate_limited: Boolean(rateLimit), retry_after_seconds: rateLimit?.retryAfterSeconds ?? null };
  }
}
