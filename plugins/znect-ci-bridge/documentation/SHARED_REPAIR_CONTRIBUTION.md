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
