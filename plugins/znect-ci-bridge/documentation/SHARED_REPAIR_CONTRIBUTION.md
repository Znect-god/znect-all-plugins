# Shared repair contributions — optional, default off (2.0 candidate)

CI Bridge remains usable without participation. This new optional Node 22+ operator CLI works alongside both Web and MCP; it does not grant GitHub/Core access, does not run CI, and does not send anything merely by inspecting logs. Public hosted integration and enrollment are not yet accepted. Use only a separately authorized deployment after actual review of privacy, rights, transport and isolation. The existing diagnostic/export paths are unchanged.

## Before contributing

Use actual authorized CI reports for the same repository and equivalent check. Confirm a failure followed by a different source revision/run and successful regression tests. An operator must assess equivalent configuration/coverage and the actual correction; reported CI metadata is not provider proof. No source identities are sent. Only the project owner's explicit permission to share a generalized correction permits preview. Never include full logs, source code, private repository/path/URL, personal data or credentials. The heuristic is deliberately restrictive (English ASCII pilot, short fields, fixed categories and tools) and is not guaranteed anonymization. Inspect the exact preview and reject proprietary or uncertain content; opt-out is always available.

Use private mode-0600 input outside Git and trusted parent directory. Example is synthetic, not an actual run or authorization:

```json
{
 "enabled": true,
 "origin": "https://intake.example.invalid",
 "authorization": "owner-approved-sharing",
 "before": {"provider":"circleci","repository":"example/repo","check":"unit-test","revision":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","run_id":"example-run-1","result":"failure","tests_passed":false},
 "after": {"provider":"circleci","repository":"example/repo","check":"unit-test","revision":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","run_id":"example-run-2","result":"success","tests_passed":true},
 "knowledge": {"category":"dependency","signature":"gradle-resolution","tool":"gradle","version":"8.10","symptom":"Dependency resolution failed","remedy":"Align compatible toolchain versions","verification":"Same check passed after correction","limitations":"Reproduce with the declared version"}
}
```

```sh
node scripts/repair-contribution.mjs preview /private/draft.json /private/new-preview.json
# Read exact private preview and verify its trusted destination. Set the separately enrolled
# submission credential using a protected environment, never the CI/GitHub/Web/MCP key.
node scripts/repair-contribution.mjs submit /private/new-preview.json "$APPROVED_DIGEST"
```

The preview command generates a random idempotency ID and binds the exact payload and HTTPS origin to the review digest. Submission requires an explicit digest and a separately enrolled ZNECT_REPAIR_TOKEN environment variable. No redirect, one bounded HTTPS POST to /v1/repairs; no automatic retry. An identical accepted replay with the same submission ID may return the same quarantine receipt; a changed payload must not reuse it. A response of quarantined is not proof of admission into Core. No public read endpoint, no shared secrets in packaged files. At present review/evidence collection is operator-assisted, not automatically linked to the UI or independently verified by the client.

## Maintainer acceptance

The isolated receiver and trusted reviewer/publisher belong to Znect AI Core. Their own storage and credentials must remain isolated from the public Bridge. The GitHub archive contains only approved independently reproduced generalized cards in the scoped records group; never grant public clients read or write access. For deployment use a separate TLS edge and OS/network isolation, bounded rate/body/time policies, separately provisioned credentials, data-protection review and actual adversarial acceptance. No automatic external submissions before release gates. This is a new product feature under existing product license; no new separate commercial technology grant is inferred. No service is provisioned or activated by this documentation.


## Automatic read-only preparation for CircleCI (P0-K)

In addition to the operator-attested preview above, use `prepare` to retrieve two explicitly selected finished runs and their job-scoped test reports directly from an authorized Bridge Web endpoint. No search across unrelated projects, no automatic upload or execution. The receiver destination must be a different trusted HTTPS origin. Input is a new mode-0600 JSON file, outside Git, with the following shape (fictional identifiers; no real token):

```json
{
  "enabled": true,
  "authorization": "owner-approved-sharing",
  "origin": "https://intake.example.invalid",
  "bridge_origin": "https://bridge.example.invalid",
  "repository": "example/repo",
  "scope": {
    "provider": "circleci",
    "project_id": "example-project",
    "connection_id": "example-connection",
    "before_run_id": "00000000-0000-4000-8000-000000000001",
    "after_run_id": "00000000-0000-4000-8000-000000000002",
    "workflow_name": "unit-workflow",
    "job_name": "unit-tests"
  },
  "knowledge": {
    "category": "test", "signature": "assertion-failure",
    "tool": "node", "version": "22.16",
    "symptom": "An assertion failed",
    "remedy": "Correct the boundary calculation",
    "limitations": "Applicable to the declared runtime"
  }
}
```

```sh
node scripts/repair-contribution.mjs prepare /private/evidence-config.json /private/new-preview.json
node scripts/repair-contribution.mjs review /private/new-preview.json
# Only after inspecting and approving the exact payload and destination:
node scripts/repair-contribution.mjs submit /private/new-preview.json "$APPROVED_DIGEST"
```

Set only the separately authorized ZNECT_WEB_TOKEN in the protected environment for preparation. Submission uses ZNECT_REPAIR_TOKEN, never the Web/MCP/CI/GitHub key; equal environment keys are rejected. The repository label is a local declaration; actual reads are bound to project_id/connection_id, not a proof of repository label. Preparation makes at most eight sequential GETs to the Bridge origin: two runs and selected job tests, then a second observation of both. It requires ended runs, distinct exact commits/IDs, same branch, chronological creation, complete matching workflow/job name inventory, one target failure followed by all successful jobs, same nonempty observed test identities, no skipped/unknown/duplicate/redacted/truncated test records, and stable re-read. Limit 45 s, 512 KiB per response, tests max 40000 chars, no redirects, no retry after error/429. Private run/job/workflow/branch/test identifiers and known credential excluded from public prose; raw records not written or forwarded. The operator supplies a generalized diagnosis/remedy; the tool adds its bounded observation automatically. `review` prints only exact local preview, destination and digest, no upload. Consent and review remain mandatory. This does not establish immutable provider snapshots, full suite coverage, equivalent CI config or causality; independent review is still required. Compilation failures without a comparable observed test pair use the operator-attested preview and independent reproduction, not automatic success. GitHub Actions automatic path fails closed because available run-level test artifacts do not establish job/attempt coverage. Existing operator-attested path remains supported for either provider; it is not proof of actual CI. Do not treat either preview or quarantine as admission.

Local Node 22.16.0 exact client and test blobs: 6af2feadbfda305cfd83438f2a516638b1070524 and afc684d332e6d2f2f9f3009d7d45631c65feb72b, 11/11 methods PASS, including synthetic scoped Web response contracts, drift, reduced/unknown test coverage, duplicates, token/origin separation, privacy filtering and throttle stop. No real remote run read in this test. Production/hosted and actual Core integration remain unaccepted.


## 06.12.2026 — P0-K: unified evidence preparation and isolated mobile review

Owner-approved 2.0 scope. Preserved concurrent implementation and reconciled browser/CLI instead of replacing either. CLI prepare uses eight bounded scoped CircleCI reads (two terminal runs and exact job test reports, then re-read); rejects changed scope/branch, incompatible workflow/job inventory, missing or different observed test identity sets, redaction, duplicate/unknown/skipped records, truncation, drift, credential/origin collision. Distinct revisions, target failure then success and matching observed tests are evidence, not proof of causality or full suite coverage. Operator attests equivalent checks and supplies generalized remedy; independent reproduction/review remains mandatory. GitHub Actions automatic path remains BLOCKED: run artifacts do not establish job/attempt test identity. Compilation-only failures and GitHub Actions can use operator-attested candidate path, not automatic confirmation.

Standard/Combined/Public Web dashboard adds closed-by-default optional repair review panel; exact owner consent and equivalent-test confirmation, private scoped reads, minimized preview and destination-bound SHA-256 digest. Uses identical pure evidence validation as Node collector; filters known private identifiers and current Web credential. No submission or contribution credential in Bridge. User explicitly reviews card and opens separate trusted intake /review (no payload in URL). Card/digest copied by user; separate same-origin static review page validates exact card and digest, requires fresh confirmation, clears key on edit/withdrawal/page hide, POSTs only /v1/repairs, accepts bounded quarantine receipt, rejects late responses, no automatic retry/storage. No public read access or live enrollment. Dedicated intake origin must be provisioned and verified before use.

Evidence: exact Node22.16.0 CLI 11/11 methods PASS, client blob 0ff4b77f0a193efd04250f3898128c25e9d0e9af, tests be61d8a70be98800e3e912824d4315a45de2f9c7. Exact Python3.13.5 targeted receiver/publisher/enrollment 14/14 methods PASS, current v2 receiver blob 28dddd393e09589483a2ea9647e250f578be6fb4. Isolated review native Node 6/6 methods PASS (DOM fixture, WebCrypto and synthetic transport), JS blob 8fee98e3d7d93038f9785c5f6c57c24be70cd983, tests aa873dd49b5f9198ceb89b9e0bc3e750c5620773; actual CLI preview -> reviewCard digest parity PASS. Local Node/TLS/Python SQLite quarantine integration PASS, replay/disable/discard verified; test proxy can emit BrokenPipe when client closes, not a hosted receiver result. Exact browser pure helper synthetic V8: positive eight reads, 32/32 adverse mutations rejected, cancellation PASS, private test names excluded; helper 8ed5787e3db3bba5cda066e83c178d46a54232fd, test d50d29f6cbb16353dfe8fdfe09bb5f4f738f8cd1, dashboard 31c7e9bdbf1bf56de94d53f1f20b389a996d4470. Full Vitest/TypeScript, exact edition packaging, real browser/Android, full Core HTTP/Outbox/bare Git integration, remote permissions and independent privacy/rights/security/hosted isolation remain NOT RUN. Current tests are not release acceptance. No new branches, CI dispatch, hosted activation or real keys. P0-K remains OPEN. Next run remaining local exact integration/packaging where available, then single consolidated P1 on final source; update source/runtime guards and resume P2-P5. Prior P1 is historical only. Stable 1.0 untouched.
