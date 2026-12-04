# Znect CI Bridge project registry

**Schema version:** 1  
**Configuration variable:** `ZNECT_PROJECT_REGISTRY`  
**Maximum configuration size:** 64 KiB

The registry is non-secret routing metadata. Never place API tokens, webhook signing secrets, credentials, or private keys in it. Provider credentials remain in the runtime's secret store and are selected by the provider adapter.

## Example

The identifiers, repository names and slugs below are fictional examples. Replace them with your own registered CircleCI projects. No vendor-specific build infrastructure is required.

```json
{
  "version": 1,
  "projects": [
    {
      "id": "my-app",
      "name": "My Application",
      "repositories": [
        {
          "fullName": "example-org/my-app",
          "componentId": "app-component"
        }
      ],
      "components": [
        {
          "id": "app-component",
          "name": "Application component",
          "repository": "example-org/my-app",
          "pathPrefix": "app/"
        }
      ],
      "connections": [
        {
          "id": "circleci-app",
          "provider": "circleci",
          "projectSlug": "gh/example-org/my-app"
        }
      ]
    },
    {
      "id": "my-service",
      "name": "My Service",
      "repositories": [
        {
          "fullName": "example-org/my-service"
        }
      ],
      "components": [],
      "connections": [
        {
          "id": "circleci-service",
          "provider": "circleci",
          "projectSlug": "gh/example-org/my-service"
        }
      ]
    }
  ]
}
```

## Rules

- Project IDs and component IDs are stable lowercase identifiers.
- A project may own multiple repositories and components.
- A repository may be mapped to a component; multiple components may refer to the same repository for monorepo layouts.
- CircleCI connections require a unique provider-native `projectSlug` (`gh/owner/repository`, `github/owner/repository`, or `circleci/opaque-org/opaque-project`). Use the exact slug from CircleCI settings; do not infer opaque identifiers. The v1.1 and v3 read-only tools resolve the selected project's registered slug.
- Unknown keys at every schema level, unknown providers, duplicate project IDs, duplicate CircleCI slugs, invalid component references, and malformed/oversized configuration are rejected. This catches misspelled fields rather than silently ignoring them. Component `pathPrefix` values must be relative slash-separated paths with non-empty ASCII `[A-Za-z0-9._-]` segments; absolute paths, empty segments, `.` / `..`, backslashes, percent-encoded separators/traversal, query and fragment characters are rejected.
- If the variable is absent, an empty version-1 registry is loaded. No project or provider connection is injected implicitly.
- A project may have an empty `connections[]` array; its CI configuration state is `not_configured`.
- A registered project is not proof that its provider is reachable. The catalog reports provider availability as `not_checked` until a read-only probe is performed.
- A project may have several CircleCI connections. Callers must provide `connection_id` when more than one matching provider connection exists; the Bridge fails closed rather than selecting the first connection.

## Current integration boundary

The registry drives CircleCI webhook allowlisting, project-isolated event inbox routing, and project selection for CircleCI build/run/job/log/test/artifact/diagnostic tools and the read-only browser API. MCP project-scoped tools require `project_id` and accept optional `connection_id`; if there is more than one CircleCI connection, the ID is mandatory. The MCP `list_projects` tool and `GET /api/v1/projects` expose project status (`registered`), CI configuration status (`configured` / `not_configured`), and each connection's configured state and provider availability (`not_checked`). `check_connection` and `GET /api/v1/status` perform a live read-only probe and report `available` or `unavailable`. Browser API endpoints accept `project_id` and, where provider reads are needed, `connection_id` as query parameters. Each inbox retains at most 500 event records, while a separate replay-key table keeps event IDs for up to 30 days so duplicate deliveries remain detectable after an event leaves the visible history.

Before returning run diagnostics, the Bridge verifies run membership by searching the selected project's documented `filter[project_id]` runs collection, bounded to 400 recent runs. Runs older than this verification window fail closed rather than being fetched by an unscoped UUID alone. Before returning job data, it verifies the detail resource's `references.project.id`; when a job is inspected as part of a run, it also verifies `references.workflow.id`. Missing or mismatched ownership metadata is rejected rather than guessed. This protects against callers supplying a valid UUID belonging to another registered project.

A central build system, if used by your team, is registered like any other CircleCI project. Do not infer live connectivity merely because an entry appears in this registry.


## Adding a project

Preserve existing entries, assign a unique project ID and connection identifier, add the actual repository and CircleCI project slug, then validate the JSON. Configure the updated registry in the correct runtime environment and check live connectivity with the read-only status endpoint. The registry does not create projects, grant GitHub permissions or start pipelines. See [the universal guide](START_HERE.md).

## Large registries on Cloudflare
The JSON parser supports up to 200 projects within 64 KiB of UTF-8 data. Cloudflare Workers' per-variable size limit is 5 KB (https://developers.cloudflare.com/workers/platform/limits/#environment-variables). A single variable is therefore not enough for every valid registry. For larger configs use the same JSON, partitioned into 1–16 ordered fragments of at most 4096 UTF-8 bytes each, with no gaps or extra fragments. Set ZNECT_PROJECT_REGISTRY to @parts:N and ZNECT_PROJECT_REGISTRY_PART_01 through ZNECT_PROJECT_REGISTRY_PART_NN to consecutive pieces of the original JSON text. Concatenation must reproduce the original JSON byte-for-byte; preserve Unicode characters and whitespace. Do not mix the inline JSON and fragments. The full joined document still goes through the original schema, duplicate ID/slug checks and 64 KiB limit. Existing small inline configuration remains valid. Works in Standard, combined Worker and standalone MCP process environment. Prepare and validate the entire config before publishing a new environment version; disable scheduled export while editing it. No secrets in these fields. A new project changes configuration only, not product code. Actual capacity depends on entry sizes; do not claim 200 large arbitrary entries fit within the byte cap.

For larger registries, plan a trusted storage-backed registry (e.g. versioned KV/D1) with pagination and migration, rather than deleting existing registrations. This is a future extension, not currently implemented. A rejected oversized update leaves the existing deployment intact if the operator validates before applying it. Two full fragmented documents use up to 34 text variables including manifests; Cloudflare Free allows 64 total variables (including secrets), so account for all other settings.

Центральная, распределённая и смешанная организация с несколькими исходными репозиториями и CI connections: [REPOSITORY_TOPOLOGY.md](REPOSITORY_TOPOLOGY.md). Один реальный CircleCI slug регистрируется один раз; логические маршруты отчётов могут разделять одно подключение. Не путать маршрутизацию с изоляцией прав доступа.

## GitHub Actions — experimental E5 private metadata configuration

The existing version-1 registry now permits `{"id":"github-ci","provider":"github-actions","repository":"owner/repo","repositoryId":123}` only for a repository already registered in the same project. Repository ID and case-folded name must be globally unique for this provider. CircleCI connections keep their existing `projectSlug`; do not combine provider fields. Credentials are NEVER part of this nonsecret registry. Explicit operator opt-in `ZNECT_GITHUB_ACTIONS_ENABLED=true` and separate secret `ZNECT_GITHUB_ACTIONS_CREDENTIALS` (JSON `{"version":1,"connections":[{"projectId":"project-id","connectionId":"github-ci","token":"<separate scoped credential>"}]}`) are required. No fallback to CircleCI or Build provenance tokens; configure only a fine-grained Actions read token or scoped installation token. Prefix alone cannot verify permissions. Initial read-only experimental private REST namespace `/api/v1/github-actions/runs` and `/api/v1/github-actions/runs/gha-run:<id>:<attempt>[/jobs|/artifacts]` uses explicit `project_id`/`connection_id`, optional `limit` 1–30 and `page` 1–10 for lists. Existing authenticated Web API only; no public session/managed setup/MCP activation, no actual deployment or acceptance yet. Artifact metadata is run-level, attempt/job unverified, no downloads. No secrets in URL or reports.

Experimental private combined job log projection: `GET /api/v1/github-actions/jobs/gha-job:<run>:<attempt>:<job>/logs?project_id=...&connection_id=...&log_version=2&view=scan` (or tail/range; existing v2 bounded options). Only verified completed job, no separate stdout/stderr or step coordinates, no signed URL returned, max 25 MiB inspected, response bounded. Storage allowlist is intentionally narrow until live acceptance. Source-only, not deployed.

Experimental diagnostic test summary: GET /api/v1/github-actions/artifacts/gha-artifact:<run>:<artifact>/test-summary?project_id=...&connection_id=... . Run-only metadata ownership and SHA-256/size verification required, ZIP up to 2 MiB, bounded selected JUnit XML reports only. Returns observed counts, not raw archive, paths or test names; attempt/job attribution and total run test coverage are not verified. Other archives and binary transfer remain unsupported. Source-only, not deployed.

Experimental large GitHub Actions ZIP transfer: private self-hosted Standard only, requires existing `STANDARD_ARTIFACT_DOWNLOADS=true`, configured quota store/key, `ZNECT_GITHUB_ACTIONS_ENABLED=true`, `ZNECT_GITHUB_ACTIONS_BINARY_DOWNLOADS=true` and verified Web authorization. GET `/api/v1/github-actions/artifacts/gha-artifact:<run>:<artifact>/download?project_id=...&connection_id=...`. Exact declared size and SHA-256 required, maximum 3 GB subject to existing quotas/host, no ranges or native browser ticket yet, no raw signed URL. Final chunk withheld until verified EOF/digest; interrupted partial files are not successful. Source-only, not deployed/accepted.

Public GitHub-only experimental Web session: deployment opt-in `PUBLIC_GITHUB_ACTIONS_ENABLED=true`. POST `/public/github-actions/session` from same origin with JSON `{repository:"owner/repo",repositoryId:123,token:"<scoped GitHub token>"}`. Exact repository ownership and Actions read checked, one-hour `gha-web:` bearer returned, no CircleCI credential or MCP capability. GET catalog and GitHub read routes only; DELETE same session endpoint with Web bearer and same origin revokes. No saved aliases, raw provider key direct auth, binary downloads or UI yet. Source-only, not deployed/accepted.

Public GitHub-only experimental MCP: additionally enable `PUBLIC_GITHUB_ACTIONS_MCP_ENABLED=true`; same-origin POST `/public/github-actions/mcp/session` with the same repository/ID/token JSON returns one-hour `gha-mcp:` bearer only. DELETE that exact endpoint revokes. `/mcp` and same-origin `/browser/mcp` accepted, no Web/legacy/alias or binary capability. Standalone MCP local config accepts explicit `ZNECT_GITHUB_ACTIONS_ENABLED=true`, scoped credentials and registry even without CIRCLECI_TOKEN; six provider-specific tools use common read-only projection. Source only, not deployed/accepted.

Opt-in saved GitHub connections: additionally `PUBLIC_GITHUB_ACTIONS_SAVED_ENABLED=true`. POST `/public/github-actions/web/connection` or `/public/github-actions/mcp/connection` with exact repo/ID/fine-grained PAT and `retain:true`; separate server-generated `gha-saved-web:` or `gha-saved-mcp:` bearer returned. Existing encrypted private connection store, retained until explicit DELETE to matching endpoint; upstream token expiration still applies and is not verified. No installation tokens for saved mode, no automatic promotion from temporary mode, no custom alias, no Web/MCP key sharing, no binary or write operations. Disabled flag prevents access but not revocation. Source-only, not deployed/accepted.

Public Web/MCP pages expose a GitHub Actions section when the respective deployment feature is enabled. Independent create or paste, copy, disconnect and revoke controls, explicit saved consent, observed run/job/artifact pages, combined logs and aggregate JUnit reports. Keys remain in page memory, are not stored in localStorage/sessionStorage; copy issued keys before navigation. Public large binary remains unavailable. Source implementation pending browser acceptance.

Public GitHub REST binary transfer additionally requires `PUBLIC_ARTIFACT_DOWNLOADS=true` and `PUBLIC_GITHUB_ACTIONS_BINARY_DOWNLOADS=true`. Only authenticated GitHub Web sessions and retained Web connections can call the run-scoped download endpoint. Existing token-based quota/admission, 3 GB architectural ceiling, SHA-256/full-length fence, periodic authorization recheck; no Range, native browser ticket or MCP binary access. Default off; integration verification pending.

GitHub Web native download uses the same `/artifact-transfer/ticket` and `/artifact-transfer/redeem` endpoints with selection `{provider:"github-actions",project_id,connection_id,artifact_id}`. Verified metadata descriptor, credential/registry/artifact-bound encrypted one-use grant, same-origin confirmation, no resume. Private Standard and public Web only when binary flags/admission enabled. Source-only until CI acceptance.

Flag-enabled self-hosted Standard and Combined dashboards reuse the GitHub panel with existing authenticated Web/MCP access and explicit registered project/connection selectors, rather than asking for another provider token. Private mode does not create public sessions. Standard native download uses the same admitted browser ticket. Combined private binary remains unavailable unless configured separately; no MCP binary. Source-only pending mixed browser acceptance.

GitHub read diagnostics: `/api/v1/github-actions/runs/gha-run:<run>:<attempt>/diagnostics` and `/api/v1/github-actions/comparison` with explicit scoped `baseline_run_id`/`current_run_id`. MCP: `github_actions_diagnose_run`, `github_actions_compare_runs`. Shared deterministic signatures on bounded redacted failed combined-job excerpts, no step attribution or verified complete run coverage. Exact attempt IDs, observed unique same-workflow/branch jobs, no confirmed resolution. Public/private UI controls use same provider-scoped reads.

Text artifact read: `/api/v1/github-actions/artifacts/gha-artifact:<run>:<artifact>/text` with exact `artifact_path`, or MCP `github_actions_read_text_artifact`. Only explicit diagnostic filenames `build.log`, `error.log`, `diagnostics.txt`, `build-report.txt`, `test-summary.txt` and safe directory components; 2 MiB archive / 64 KiB selected entry / 12000-character redacted output. No arbitrary extraction or full log coverage claim.
