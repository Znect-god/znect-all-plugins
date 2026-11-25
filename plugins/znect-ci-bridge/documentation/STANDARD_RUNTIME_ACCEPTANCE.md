# Standard — runtime acceptance and migration (2026-11-25)
## Source vs runtime
Engineering validation at dddb03297f06fcb749eadb0474616939e2d8a489: GitHub run 45598896281, 312 legacy/core tests, 240 isolated Standard tests, 5 MCP tests including real local processes. Both SBOMs and audits succeeded. This is not live CircleCI proof. The current Standard candidate is not deployed by this work. The historical production endpoint public health could not be fetched from this session; no claim of outage or configuration change.
 
## Operator preflight (no secrets shared)
1. Confirm actual Cloudflare connected repository, production branch, root directory, build/deploy command and deployed version/source commit using dashboard metadata. Earlier evidence points to a different branch/old health shape; do not infer current deployed revision.
2. Keep legacy Worker and event Durable Object namespace intact until a separate authorized migration. Standard candidate uses its own Worker name and rate limit namespaces; check uniqueness, billing and SQLite migration. Never reuse/overwrite existing namespace or delete event history without verified migration and rollback.
3. Prepare the isolated Standard staging directory and run npm ci, npm run check, npm run dry-run. Configure secret values only through operator-controlled environment/Cloudflare. Nonsecret BUILD_SOURCE_SHA may be set to the exact checked-out commit; runtime echo is operator-configured evidence only, not cryptographic deployment proof. Project registry must be nonempty; select actual CircleCI slug (GitHub OAuth or opaque GitHub App).
4. After separate authorization, deploy to an isolated preview host; verify Cloudflare deployment/version metadata, then run the operator probe. No automatic production deployment or CircleCI pipeline trigger.
 
## Read-only probe
From isolated Standard package (or source root): `node scripts/standard-runtime-probe.mjs`.
Set `STANDARD_ORIGIN` to the explicitly approved HTTPS host (or loopback local HTTP), `WEB_ACCESS_TOKEN` in protected process environment, `BRIDGE_PROJECT_ID` and `BRIDGE_CONNECTION_ID` to registered IDs. Optional `EXPECTED_SOURCE_SHA` (40 hex) and `BRIDGE_RUN_ID` (specific known UUID for details and diagnostic reads). Never pass token on command line, in URL, in Git or chat. Script sends only bounded GETs to the exact origin, rejects redirects and legacy health identity before sending token, checks /mcp = 404 and protected runtime = 401, then registry, status and runs. Outputs metadata only; no raw logs. Configured SHA and webhook secret/binding presence are not proof of deployment or webhook delivery.
 
## Acceptance and rollback
- Record exact deployed version ID, source SHA from authoritative deployment metadata, redacted probe output and time. Verify real known run (logs/tests/artifacts, parallel execution) and source SHA; mark partial results honestly.
- Actual signed webhook delivery must be authorized separately and checked against an existing completed workflow; no synthetic production event insertion. Confirm deduplication and preserved history.
- Test mobile browser export and review secret redaction; confirm no MCP endpoint/dependencies in Standard.
- If migration fails, retain/restore previous verified Worker version and registry; do not delete Durable Object storage. Production switching is a separate decision. Standalone MCP remote OAuth/tunnel and ChatGPT account support are independent tasks.

### Extended optional job acceptance
Set BRIDGE_JOB_ID only with an explicit BRIDGE_RUN_ID. The job must appear in the selected run's bounded workflows before reading its details, tests and artifact list. Optional BRIDGE_STEP_NUM and BRIDGE_EXECUTION select an observed stderr step; BRIDGE_ARTIFACT_PATH and optional BRIDGE_ARTIFACT_EXECUTION select a unique listed diagnostic text artifact. Reads are bounded, sequential and same-origin, and stop on HTTP errors including 429. Outputs only verification metadata and partial markers. Do not use a sensitive log/artifact without authorization. An empty or omitted step/artifact does not count as verified. Live testing still requires operator-approved endpoint and token.
