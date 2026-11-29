# Public CI Bridge — isolated sessions candidate

Canonical development: ci-bridge-dev; experiment: ci-bridge-experimental. Historical public-session commits are preserved. Current source is a release candidate, not proof of the deployed revision. Pilot/private instances are not changed by this increment.

Implemented foundation: each session gets a cryptographically random ID and separate web/MCP capability tokens. Server verifies CircleCI project access before issuing tokens, encrypts the configuration under a deployment key bound to the session ID, and stores it in a separate Durable Object per session. A token contains a locator and independently random proof; the locator alone is not authorization. Web and MCP access are distinct. Temporary sessions expire after 1 hour, explicit remembered sessions after 7 days; alarm cleanup and access-time expiry checks. Web capability revokes both tokens and deletes the active record. No cookies, public registry, global project config, OAuth or relay in this mode. This is access isolation, not user registration. Provider reads remain read-only.

The new publicSessionFetch function is intentionally not called by either existing Worker entrypoint. Next: separate entrypoint and Wrangler template; admission quotas and abuse controls (per-IP edge limiter is approximate, not a global budget), public discovery with safe token handling, browser creation/connection UX, configuration export/reconnection and explicit token revocation. Test real Durable Object concurrency, expiry, deployment cost caps, cross-user access including identical project IDs, run/job/artifact scoping and external MCP client. OAuth requires an independent per-session identity binding and must remain disabled until accepted. Never reuse the single-owner pilot credentials or enable shared webhook/relay. Do not promise immediate physical deletion from provider backups; active record deletion is distinct from storage retention. No public release until security, live acceptance and license gates pass.

Default TTL values are preliminary product choices; persistent mode is time-limited, not an indefinite account. A user can reconnect with their stored web/MCP capability until expiration, then create a new session. The current module and fixture tests alone do not supply a public website.

## Separate public Worker integration

The candidate now has src/public-worker.ts and wrangler.public.toml, a separate landing page, manual project input and token-based discovery, Standard/MCP panels, read-only dispatch with freshly constructed session-only environment, and deletion. Neither existing entrypoint nor automatic pilot deployment is redirected. Default Worker config disables public hostname and previews; no cron, OAuth, webhook or legacy shared credentials. User receives two temporary keys; keys are never passed in links and must be copied to the desired panel or compatible client. No automatic browser cookie login. Encrypted connection files can be used until expiry. Public discovery sends a personal CircleCI token to the server even before saving; the lookup does not persist it. Only use a trusted host. Closing a tab is not immediate revocation. An existing web key can revoke both capabilities from the landing page. In-flight requests may complete after revocation; no later request can authenticate.

CI branch is eligible for native validation and public Worker dry-run; deployment is not enabled. Remaining gates: browser and actual Durable Object acceptance, verified cross-user real read routes, global admission/cost limit and abuse prevention, privacy/retention and operator review, live external static MCP test, client eligibility/OAuth if pursued, license and publication. Do not deploy the template before those gates.

## Public abuse controls — candidate

Capabilities retain the random 256-bit locator and use a separate HMAC-SHA-256 proof for each web/MCP purpose, verified before any per-session object lookup. Existing encrypted stored credentials must still match. No cross-purpose fallback. This format supersedes the earlier unshipped random-proof prototype; no migration is needed before first deployment. Do not rotate the deployment key expecting existing sessions to survive.

The global quota object stores only a UTC-day counter, not identities or credentials. Initial conservative limits: 100 valid-shape setup/discovery attempts and 3,000 authenticated read admissions per UTC day, global across edge locations. Failed upstream calls count; malformed inputs and forged capabilities do not reach the global counter. Revocation bypasses the daily read quota but remains subject to edge rate limiting. Limits are intentionally provisional and may cause shared availability exhaustion; these are request-count limits, not a financial guarantee, concurrent-work cap, or a full DDoS solution. Verify actual Cloudflare concurrency, costs and upstream budgets before deployment. No public host is enabled.

## AI setup tutor footer

All three public pages include a short explanation and Copy instructions for AI. The copy operation contains only a fixed bilingual prompt, selected by UI language, never keys, selected projects, CI output, current URL or browser state. Clipboard-denied devices can reveal and manually select the full text. It asks an AI to act as a step-by-step tutor, check actual client support and distinguish manual report transfer from compatible static Bearer MCP; OAuth is not available in the public mode. The user manually pastes the text in their chosen chat. This does not connect an AI automatically. Existing private/pilot deployment remains unchanged.

## Public interface audit

The shared navigation helper accepts only the private root and MCP relative paths; the public renderer now maps the trusted root link to /connect/web after generating navigation. Both links remain enabled. Token changes clear discovery choices, organization changes clear project results, and setup fields are locked during provider requests. The static AI tutor remains available during those requests. 401/422/429 responses get separate localized messages. Native tests remain unconfirmed until a matching workflow result is obtained.

## Browser transport and quota correction

Browser MCP now uses the explicit /browser/mcp POST path with same-origin HTTPS, X-Znect-Browser and the session's MCP bearer capability. Only that verified browser dispatch is internally mapped to /mcp and has its validated Origin removed. No cookies or private browser session routes are enabled. External /mcp preserves its original request and transport checks. Deleted and expired capabilities no longer consume global read quota; per-IP admission limits still apply before storage access. Added fixture tests for foreign origin, missing marker, wrong key type, forwarded body and revoked-key quota accounting. Full native acceptance remains pending.

## 1.0.0 release designation

Maintainer selected 1.0.0 for this product milestone on 2026-11-27. The version is not a claim of publication or deployment. Previous source d8840bb passed TypeScript, Vitest, audit and the public Worker dry-run in [CI 535](https://github.com/Znect-god/znect-all-plugins/actions/runs/46056005959); independent Standard and MCP passed. Combined browser acceptance timed out waiting for Chrome debugger startup. Repeat exact-revision native CI; do not skip browser acceptance. See RELEASE_1_0_0.md.

## Outer access gateway compatibility

Public browser requests use same-origin credentials solely to allow a separately configured outer access gateway. The public entrypoint strips Cookie and the fixed Cloudflare Access identity/service-token headers before the session router. The session core still uses explicit bearer authorization only and does not trust edge identity. No Bridge cookie login is enabled; never interpret this change as configuring or verifying Cloudflare Access itself.

## 29 November — public discovery and selection

Public discovery now accepts an optional organization/Pipelines URL and project-name filter, displays partial-list and allowlisted provider error messages, invalidates stale results when inputs change, supports multi-selection with explicit Add selected projects, disables unresolved project identity, and allows manual completion of the GitHub URL. The form rejects duplicates and more than ten selected projects. The provider access check is still mandatory on save; discovery never registers a connection. Browser and API regression tests accompany the increment; exact CI and hosted Android/provider acceptance must be recorded separately.

Native checkpoint 49bb8a2d70c67212d0c0e6a78f47feaf224dfc0c: [CI 46260944625](https://github.com/Znect-god/znect-all-plugins/actions/runs/46260944625), 4/4 jobs successful including public Chromium and SQLite fixture, public staged SHA256SUMS verification. The physical Android device and actual provider remain unverified. No deployment made in this continuation.

## Public project verification diagnostics

When setup, saving an independent key or recovery cannot verify CircleCI access, the response exposes only an allowlisted error code, project position and whether project resolution or run reading failed. The browser translates the reason without showing provider response text. A CircleCI rate limit is reported as HTTP 429; a valid Retry-After is preserved. Saving both keys stops after a rate limit and marks the second registration not attempted. Existing saved keys and the active session are not replaced by a failed verification. Retry the affected operation later. This does not bypass CircleCI permissions.

## Manual key namespace and revocation update
New registrations use one keyed storage locator across Web and MCP, with explicit mode authorization and atomic conflict handling. Previously stored mode-specific connections remain readable/deletable, and their key cannot be newly registered in the opposite mode. Existing historical duplicate keys, if present, must be replaced by their owners; there is no global plaintext-key inventory and no automatic data deletion. Roll out all traffic to one revision (do not mix legacy and new registration writers); do not roll back to the old writer while accepting registrations without an explicit compatibility plan. Revocation has its own edge limit and bypasses exhausted daily lookup/read quotas; it still depends on service and storage availability.

Legacy temporary keys retain read/revoke access until their original expiry. Saving an independent connection from such a session requires a fresh key (no CircleCI re-entry required); the old legacy locator is never written again, avoiding a promotion/revocation race. New shared temporary keys can still be promoted in their own mode. Saved deletion is conditional on the encrypted record identity observed during authentication, so a delayed request cannot erase a newly registered connection. A concurrent change returns 409 and requires a fresh authenticated deletion. No automatic migration or bulk deletion of legacy records.

### Current known limitation (29 November 2026)
On the hosted candidate, direct sign-in with pre-existing Web/MCP keys from older or external installations is not reliably working. Prefer the CircleCI Personal API Token on the main setup page, select projects, and create/save separate Bridge keys. Local bundled Worker and browser acceptance verify persistent keys and independent login with fixture provider credentials; real hosted provider and physical Android acceptance remain unconfirmed. No need to disclose credentials in chat.
