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
