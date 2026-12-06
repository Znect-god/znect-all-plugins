# E9 — Internal final authorization contract (research design, not release)

Recorded 2026-12-06. Baseline source b43d4406fb665c17e9a45fbbc0526de8e4ac9232; no runtime change, no new transport or infrastructure. Applies only to managed log responses after complete privacy/size validation. This is a decision record for subsequent experiments, not a passed acceptance gate.

## Source-reviewed resource concern

- `src/public-oauth.ts` blob b6706c4694bf1a6a155a68ffa9cf9ec44ff4ca87: OAuth entry has its own admission limiter and global OAuth read admission. The library validates the grant. It dispatches the same managed MCP capability with expected revision. The isolated final-validation candidate invokes the library again and calls the existing `proof` route again.
- `src/public-sessions.ts` blob 03801a35c59bbfae0618c28eef22cf039ce4a848: the security proof path authenticates a managed key, resolves the exact encrypted record, checks delegation and consumes ordinary global read quota. CircleCI manual-key lookup also consumes manual quota before lookup. Admission limiter runs again. This is not a cheap in-process proof.
- `src/artifact-admission.ts`: source policy ordinary read=3000/day, manual=3000/day, OAuth read=3000/day, OAuth mutation=48/day. These are product-level limits, not verified account-level Cloudflare quotas. A second ordinary admission per successful log could reduce the available operation count in a workload dominated by such reads. Do not remove accounting or promise increased capacity without verifying what the limits protect.
- `src/oauth-do-storage.ts` blob 658dc45772afbe80c1fccade043aab0e894edbb2: the configured OAuth adapter uses the existing quota namespace with a separate dedicated object ID and `/oauth-storage-v1` path. Count that separately from read/manual admission; individual binding calls are not equivalent to billed SQL rows or CPU.

Actual per-request observations are requested in CI47616352112. Do not extrapolate worst-case Cloudflare subrequests, billing, or concurrency from one fixture.

## Candidate direction after measurement

Keep the existing OAuth library and its fresh grant validation. Reuse an internal, request-local parent verifier installed only after successful managed authorization with an exact expectedRevision. No external header, token claim, tool argument or client state can authorize the callback. The verifier is not a public capability, is never cached, is never serializable and is bound to the exact authenticated request. Scope final verification to the actual SDK-dispatched bounded log operation; a claimed MCP-Name header alone is not proof of dispatch. Preserve old tool schemas and output by default.

The verifier must check the current exact encrypted IV and ciphertext, expiry, provider/mode flags, and any manual alias locator/pointer required to establish the original authorization. Saved shared-key connection and temporary manual alias are not identical lookup paths: promotion from alias to saved connection changes the generation; an old consent must not survive it. No matching only project ID, provider token or ciphertext hash without correct binding context. Direct PAT and legacy fallback are excluded.

The initial operation must still pass existing admission and read limits. Any extra internal reads require explicit budget reservation and accounting; do not bypass rate limits or silently reduce protection. Decide whether to retain a second admission charge or introduce a narrowly scoped internal reservation only after measuring full cost and validating aggregate budgets. Account separately for provider requests, OAuth storage, session storage, quota operations, limiter calls, and error cleanup. Keep expiry checks, hard deadlines, cancellation, fail-closed errors and Retry-After semantics.

Prepare exact successful response before final release; avoid copying only where provenance is established by the trusted local constructor. Do not buffer arbitrary SSE/long-lived responses or claim instantaneous revocation. A successful fresh grant check and successful parent check are not one atomic transaction with delivery; the after-snapshot race remains. Keep this explicit in product documentation.

## Acceptance matrix

1. Four managed connection variants plus temporary manual alias and saved alias promotion/replacement; preserve exact successful payload, provider scope, no new provider calls, and all prior denial behavior.
2. Actual SDK request with valid log tool, wrong tool, incorrect header, malformed request, unregistered scope, 429, and no response-provenance callback. No privileged internal path accessible to client.
3. Revoke grant, revoke parent, replace parent, revoke/change alias, expiry, and failure/timeout before or between final checks. Check late cancellation and the known after-check race. No provisional diagnostic body on denial.
4. Actual per-request binding counts across success and failures, explicit aggregate budget boundary/reservation, and scope isolation. Demonstrate no increase in allowed workload that would defeat existing caps.
5. Local workerd/SQLite and exact SDK handler tests before adoption. Real client and hosted tests, actual CPU/memory, and verified plan-specific limits remain mandatory E9.4/E9.5 gates. No deployment/new branch/paid infrastructure. Existing grants unchanged.


## Follow-up audit of scoped experimental candidate (06.12.2026)

Candidate a5b3f4886bd6a2ed164d58063d84ca4ee1229a0b, CI47617251049 pending. Initial quota/admission unchanged; one extra exact parent storage read reserved for the supported common managed request, in addition to fresh OAuth library storage validation. This is a per-operation allowance, not a hard aggregate platform budget. Temporary manual aliases and older mode-specific saved aliases retain the full original proof route. Existing product authorization of non-log/failed operations remains unchanged; do not claim the broad prior experiment's additional protection for those operations.

Two further defensive gates before any adoption: bind the initial observed parent provider and expiration explicitly to OAuth grant props, not solely the exact encrypted generation revision; and split SDK dispatch observation into begin/completion markers (or an exact result provenance contract). A successful response for a protected tool must not silently revert to baseline if an internal completion callback is accidentally omitted or fired inconsistently. Current candidate uses actual successful tool callback but absence is indistinguishable from non-log operation; this is a source-review risk, not a demonstrated external exploit. The existing final parent verifier also needs tests for expiry during lookup, grant/parent mutation between validations, storage failure, delayed cancellation, and manual alias promotion/old locator precedence. Keep ordinary external rate limits; do not advertise expanded capacity before actual aggregate budget acceptance.
