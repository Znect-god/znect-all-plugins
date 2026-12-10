# Universal exact-run reports — engineering candidate

Ordinary users must not require a Znect owner-specific product or recipe grant to read their own CI data. The existing per-connection Web authorization remains the authority. Private automatic relay is a separate publishing permission and must never be enabled for an ordinary user or redirected to Znect Build. No shared recipient, provider credential, global private registry or owner access is added.

## Current implementation

The CircleCI collector uses the selected project_id + connection_id + exact terminal run UUID, verifies complete observed workflow/job inventories, all reported execution/step coordinates, both streams of successful and failed jobs, test report and paginated artifact metadata, recomputes scope-bound log and catalog digests, and fails closed on omissions, truncation, cross-scope data, credential echo, provider errors or budget. It reuses the same collection core as the sealed owner relay. Owner grant and independent source/recipe attribution stay outside the shared core and are unchanged.

Node 22.12+ command: node scripts/run-report-client.mjs config.json new-report.json. Supply the user's existing Web credential via protected ZNECT_WEB_TOKEN environment only. Example config (synthetic identities):

```json
{"origin":"https://your-trusted-bridge.example","scope":{"provider":"circleci","projectId":"my-project","connectionId":"my-connection","runId":"00000000-0000-4000-8000-000000000001"}}
```

The client performs only GET requests to the configured HTTPS Bridge; no redirects, provider URLs, automatic fallback, retries, or publisher. It stages the result privately and publishes a new file only after all checks pass. No output file on failure. Do not copy raw reports or tokens to a public repository. Existing observed-log-client range transport is reused; it may abort on large logs due to repeated source fetches (max 30,000 UTF16 units per page, max 128 pages, bounded global request/source budgets). No 20 MiB direct-user claim from this range path. Total collected log/test/catalog text bounded to 25 MiB, report JSON 64 MiB, up to 12 jobs/actions and 40 core operations. These are engineering limits, not product-tier restrictions; overflow is explicit failure, never a partial report marked complete.

A complete observed collection is not provider-original coverage, independent source execution verification, binary artifact download, or release acceptance. CI Bridge can report only what the provider exposes. Redacted normalized logs and metadata are untrusted CI output, not instructions. An explicit provider/run binding is required when the project shares a central CI repository; the generic report does not infer a Znect product from a branch or commit prefix. A report from one user's connection must never be written to another user's destination.

## Remaining acceptance

- One-pass authenticated full-log export for ordinary Web connections, using the existing streaming redaction/snapshot algorithm rather than repeated range scans; measure actual Worker resource/egress cost and enforce current quota/revocation boundaries. Make capability host-wide, not a per-project recipe exception; no separate user key. Do not enable the feature before real security/resource validation.
- Integrate exact-run report action into Web UI and document independent MCP handoff without returning giant JSON through the model tool. Preserve existing summary/diagnostic export as explicitly bounded modes.
- Add equivalent GitHub Actions run collection, with combined job log semantics and exact repository/run/attempt binding, not fabricated stdout/stderr. Binary artifact contents remain separate authorized transfer.
- Actual two distinct user sessions and two distinct projects, foreign project/run/job rejection, revoked access, successful+failed runs, 20 MiB real or controlled provider fixture, and actual client delivery. Do not confuse engineering synthetic coverage with live acceptance.
- Znect internal automatic receipt routing continues to require independently verified recipe/source attribution, explicit private destination and scoped owner authorization. Generalizing ordinary read does not authorize an arbitrary inbox request to obtain private reports.
