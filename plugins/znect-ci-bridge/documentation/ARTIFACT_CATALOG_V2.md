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
- For a v3 response with no pagination envelope, coverage is `provider_response_observed` unless a scoped inventory of more than 100 rows is independently corroborated through the bounded v2 artifact listing. The bridge verifies exact job/project/workflow ownership, requires explicit terminal v2 pagination and equality of the entire unique path/execution set, checks both URL allowlists, and retains v3 IDs and metadata. No equality based on counts alone. A mismatching observation remains non-authoritative; upstream authorization, throttling, malformed responses and budget errors propagate. `provider_pagination_end_observed` means an explicit terminal cursor was observed in v3 or in the corroborating v2 listing; the bridge does not attest that the provider exposed every artifact.
- Credential-like or unsafe paths and redacted identifiers are excluded; exclusions are counted. URLs and provider credentials are not projected.
- Descriptors are only emitted for eligible page rows when an explicit provider pagination end was observed; uniqueness is checked over the bounded inventory, not just the current page. Descriptor is neither a download grant nor evidence that a binary route is enabled. Exact download selection independently refetches and validates identity, path, execution and allowed HTTPS host. Larger unverified inventories cannot authorize exact selection; legacy <=100 observed behavior is preserved.
- The HTTP and MCP output remains untrusted CI metadata. No extra storage, deployment, provider job, or write operation is introduced.

## Browser and direct client integration

Authenticated Standard and MCP browsers negotiate the advertised v2 capability. Previous/Next reads a single 40-record page on demand, preserves the local filter and rejects stale or malformed snapshots; a failed page clears prior selection. Search and format filters operate only on the current page. Coverage and exclusions are explicitly shown. No background polling. Older servers without advertised v2 retain the legacy view; a failed v2 request never silently downgrades.

The Node artifact-client automatically negotiates v2 on a capable Standard server, reads at most 25 pages within its existing deadline, checks scope, snapshot, coordinates, unique row identities and exact candidate membership, then verifies exact path/execution and expected digest before publishing. Unknown coverage, duplicate identity, malformed capability, throttling or drift stop the operation without publishing. For older servers without v2, the legacy descriptor path remains supported. The native browser ticket may carry a catalog hint {snapshot, offset}; the server rereads the exact authorized 40-record page and verifies candidate identity before issuing a one-use ticket. The hint is not sealed, not a credential and not permission. Redemption still independently verifies the selected artifact.

Hosted read-only acceptance of the prior candidate verified 308 records across eight Web/MCP pages and independent v2 terminal enumeration (308/308 exact path/execution identities, no omissions or duplicates; CI47667990323 and CI47668383808). This evidence motivates the new runtime corroboration, but does not establish that the revised runtime has been deployed or that binary download or physical Android acceptance has passed. 
