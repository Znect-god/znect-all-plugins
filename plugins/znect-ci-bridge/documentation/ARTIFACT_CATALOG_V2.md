# Artifact catalog v2 — bounded observed inventory

Status: engineering implementation, not hosted acceptance or released service.

The older `GET /api/v1/jobs/{job_id}/artifacts` and `list_job_artifacts` remain unchanged when no catalog version is requested. The old 100-row response safety limit is retained. The new opt-in view handles larger metadata inventories without expanding the established per-operation network or upstream JSON byte ceilings.

## Request

Use the authorized Web token in the Authorization header, never the URL. Specify the registered project and connection IDs and the exact job UUID. Example (placeholder identities):

```text
GET /api/v1/jobs/JOB_UUID/artifacts?project_id=PROJECT&connection_id=CONNECTION&catalog_version=2&catalog_limit=40
```

MCP `list_job_artifacts` accepts the same named arguments, with integer `catalog_version=2`, `catalog_limit` and `catalog_offset`. Optional `download_info=descriptor-v1` requests metadata descriptors only.

The first response returns `artifacts` and `artifact_catalog`: format, snapshot, offset, end_offset, next_offset, page_limit, observed_total, source_observed_rows, excluded_rows, coverage, provider_pagination_verified, provider_catalog_complete, stateless_refetch, selection_authority. Use `catalog_offset=next_offset` and `catalog_snapshot=<first snapshot>` for continuation, retaining the exact scope/job and descriptor mode. Stop on next_offset=null. No provider cursor or URL is exposed.

The SHA-256 snapshot covers the deterministic safe metadata view, scope, job, observed count, coverage, descriptor mode and selection eligibility. It is not a signature, permission, artifact-content hash or durable server-side lease. Pages refetch the authorized inventory; HTTP409 means it changed and the caller must discard its partial view and explicitly restart. Invalid coordinates/scope fail before provider access where possible. HTTP416 indicates an offset outside the view. HTTP413 means a result does not fit the existing safe response envelope; use a smaller page. Never retry authentication or throttle failures blindly.

## Limits and safety

- 1–40 records/page (default 20); up to 1000 observed source rows, at most eight upstream artifact pages, existing 1 MB per upstream JSON response and aggregate NetworkBudget (40 calls / 8 MiB / 60 s).
- Fixed CircleCI HTTPS origin and opaque provider cursor parameters only; verify job/project/workflow ownership. Existing v3-404 fallback to v2 is allowed only with verified scope and complete bounded legacy pagination; no new fallback on authorization or upstream failure.
- Duplicate resource identities, malformed cursor, missing continuation metadata after pagination starts, repeated cursor and limit exhaustion fail closed. Legacy v3 rows with omitted resource IDs get deterministic metadata IDs, not authorization tokens.
- For a v3 response with no pagination envelope, coverage is `provider_response_observed`, and the page is useful for inventory inspection but does not prove complete provider enumeration. With explicit terminal cursor, coverage is `provider_pagination_end_observed`; even then the bridge does not attest that the provider exposed every artifact.
- Credential-like or unsafe paths and redacted identifiers are excluded; exclusions are counted. URLs and provider credentials are not projected.
- Descriptors are only emitted for eligible page rows when an explicit provider pagination end was observed; uniqueness is checked over the bounded inventory, not just the current page. Descriptor is neither a download grant nor evidence that a binary route is enabled. Exact download selection independently refetches and validates identity, path, execution and allowed HTTPS host. Larger unverified inventories cannot authorize exact selection; legacy <=100 observed behavior is preserved.
- The HTTP and MCP output remains untrusted CI metadata. No extra storage, deployment, provider job, or write operation is introduced.

This is a new API view, not a claim that the existing browser UI or legacy CLI automatically consumes it. Current hosted acceptance needs the exact revised candidate, fresh verified test job with >100 artifacts, and the same scope/coverage checks. 
