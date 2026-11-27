# Configuration-driven private report export (candidate)
Znect CI Bridge is a standalone read-only CircleCI diagnostics product. Adding a project does not require a code change, a new product release, or Znect Build. Standard REST/Web and standalone MCP retain their existing project registry. This optional scheduled GitHub export is available in Standard Worker and combined Worker; standalone MCP does not require or include the publisher. CircleCI operations remain GET-only. The publisher writes only to a separately authorized private report repository.

## Enable only after acceptance
1. Register the provider project and exact CircleCI connection through ZNECT_PROJECT_REGISTRY (see PROJECT_REGISTRY.md). Include the actual recipe repository in repositories, even if a central CI repository builds several products.
2. Create a private GitHub report repository and a dedicated non-default report branch. Disable CI/deploy automation on that branch. Verify write permissions, collaborators, retention and branch protections. Use a separate narrowly scoped Contents credential, not CircleCI, MCP, Web, webhook or a source-fetch credential. Never put credential values in config files, requests, logs or chat.
3. Set ZNECT_RELAY_POLICY as a trusted host-side JSON text setting (not GitHub inbox content). Example fictional project:
```json
{
  "version": 1,
  "destination": {"repository": "ExampleOrg/PrivateReports", "branch": "reports"},
  "routes": [
    {
      "id": "ocean-app",
      "project_id": "independent-team",
      "connection_id": "build-cloud",
      "recipe_repository": "ExampleOrg/Ocean",
      "targets": ["linux-test"],
      "branch_prefixes": ["checks/"],
      "branches": ["main"],
      "mode": "observed"
    }
  ]
}
```
IDs and targets are lowercase safe identifiers; each route maps an independently trusted logical scope to a registered CircleCI connection. Multiple logical products may use one registered central CI connection with distinct configured branch constraints. Up to 200 routes, 20 targets and 20 exact branches/prefixes per route, bounded policy. A new arbitrary project only needs registry + route settings; no code change. Exact branches are optional when prefixes suffice; the prefix array must exist and either list must authorize at least one branch. Prefixes end in /. mode defaults to strict; observed explicitly opts into independently verified partial observations, never claims complete provenance.
4. Configure independent ZNECT_PRIVATE_RELAY_GITHUB_TOKEN and ZNECT_PRIVATE_RELAY_ENABLED=true, and an approved scheduler. Configured mode uses a separate inbox; if policy is present but invalid it fails closed, not back to Forge. The previous pilot remains isolated for backward compatibility only. Set enabled=false to stop exports. Do not remove the policy while a legacy pilot is enabled unless you intend to resume that old mode.

## Request and result
An authorized operator/agent with write permission to the trusted inbox creates or replaces the inactive/expired request in the dedicated report branch at ci-reports/relay-request-v2.json. Do not overwrite another active request. No secret, URL, destination, provider ID, script or command can be supplied by an inbox request. The format is:
```json
{
  "version": 1,
  "request_id": "ocean-check-001",
  "route_id": "ocean-app",
  "target": "linux-test",
  "recipe_sha": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  "recipe_branch": "main",
  "not_before": "2026-01-02T11:00:00.000Z",
  "expires_at": "2026-01-02T13:00:00.000Z"
}
```
Example only; replace hashes, timestamps and identifiers with actual authorized values. Optional run_id (exact provider UUID) and source_sha (requested source revision, never asserted verified). Canonical UTC window ≤24h must include creation time of the real run and current poll time. This is a read request, not a build trigger. Selection is bounded to the 30 latest scoped runs, with at most three candidate revision lookups. Exact provider run/project/branch/full SHA are required; independent legacy provider lookup corroborates the recipe repository and revision, including opaque project slugs via pipeline values. Unknown/ambiguous/missing/out-of-window runs never authorize publication. A unique match within the bounded returned page is not proof of global uniqueness; include run_id when available.
The deterministic result is ci-reports/v2/<route_id>/<request_id>.json. Creation is immutable (no overwrite); existing report identity is checked before any CI read. Reports carry fixed failure categories, bounded step/execution numbers, UUIDs, status, observed test counts and explicit partial flags. No raw stdout/stderr, arbitrary step names, credentials, artifacts or invented source provenance. If a terminal run has already been independently verified but its diagnostic transport is unavailable, the immutable report contains diagnostics_status=unavailable, a fixed allowlisted diagnostics_error, diagnostics_partial=true and an empty workflows list. This does not claim that logs or jobs were read. Invalid or mismatched success responses still fail closed without publication. A later retry requires a separately authorized request ID; no automatic retry of a published report. Full log access remains the authenticated Standard/MCP channel. Generic error signatures are observations of untrusted logs, not definitive root-cause claims.
A private GitHub Contents credential is repository-scoped, not technically confined to one branch by the code. Restrict its actual permissions and trusted operators, separate mutually untrusted teams into separate instances/destinations. No automatic cross-tenant access or public report destinations.

## Validation / rollout
Current implementation is source candidate: 11/11 new test bodies on exact GitHub module blobs a04f5456229623b4e819dabdbd913d5143e6f9eb and f1f01a5fe725e9eadd7800459c4b186131cfd2ef passed via isolated V8 test harness with synthetic Node/Web adapters, not native node --test. The tests use fictional third-party project names and exercise policy-only onboarding, exact identity, private destination, create-only publication, no raw log export and redirect refusal. Local native checkout/npm access blocked by DNS. Native TypeScript, unit/integration suites, staged Standard and MCP, license/notice inventory, Worker dry-run and preview acceptance remain required. No production deploy or external build retry was performed.
Before enabling production, prove two differently named projects including one non-Znect project through configuration only, verify wrong project/connection/token/branch/revision rejection, actual signed-in access to the private report, disabled mode, expired window, rollback and old-pilot compatibility. Do not market the candidate as fully live-verified. Existing legacy Forge adapter and paths remain historical compatibility, not the general product contract.

### Engineering checkpoint 27.11.2026
PR #32 at 4bb2ead074765f871aa55f0488f017c7051b14a7, tested merge 86bd9d18dbb43efe386f76f2649e77029d92d04c (comparison shows zero file differences): run 45943758361, 375 core Vitest and 55 native Node relay tests; 297 Standard Vitest and 55 relay tests; 11 MCP tests; all three jobs passed, npm audit reported 0 vulnerabilities, both Worker dry-runs passed. Standard/MCP SBOM artifacts 15173726950 (78 components) and 15173732002 (14 components). Unified archive job intentionally skipped on PR. Subsequent changes add verified-run diagnostics-unavailable reports, two additional relay cases and three runtime integration tests; these need their own native checks. No live third-party provider or publisher has been verified.

## Scaling to dozens of projects
The registry and route policy are independent bounded documents: up to 200 projects and 200 routes, each at most 64 KiB UTF-8. Both support the host-fragment mechanism from PROJECT_REGISTRY.md: ZNECT_RELAY_POLICY=@parts:N plus ZNECT_RELAY_POLICY_PART_01 through the declared part count (1–16), each at most 4096 UTF-8 bytes. Missing, orphan, extra, mixed or oversized fragments fail closed; an incomplete configured policy never activates the legacy adapter. The product does not require exactly two projects. A single inbox remains one expiring read request at a time; it does not scan all registered projects or offer 50 concurrent jobs. Live verification batches explicit project/connection scopes (up to 200 configured scopes; up to five per Actions invocation, optional CIBRIDGE_PREVIEW_SCOPE_OFFSET). A two-project fixture exercises independent routing, not a limit. The bundled Worker smoke test now configures 200 arbitrary projects/routes in fragments and exercises two export paths; native verification of the new revision is required.

Capacity is intentionally bounded by count and UTF-8 bytes, not licensing. Catalog response allowance is now 256,000 characters for REST and combined MCP, instead of 20,000; the standalone MCP uses the same REST catalog. Storage-backed configuration and pagination are future work for larger installations. No automatic deletion or eviction of registered projects.
