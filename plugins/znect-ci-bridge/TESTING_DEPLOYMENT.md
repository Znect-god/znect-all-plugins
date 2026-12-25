# CI Bridge 2.0 — isolated testing deployment

This profile is a copy of the `ci-bridge-2.0` source on `ci-bridge-2.0.0-testing`.
It is **not** a v1 source rollback. The 1.0 archive is used only as the resource/dependency inventory.

## Separate Worker set

| Edition | Test Worker | Config |
|---|---|---|
| Combined/native owner | `znect-ci-bridge-v2-testing` | `wrangler.testing.toml` |
| Standard | `znect-ci-bridge-standard-v2-testing` | `wrangler.standard.testing.toml` |
| Public | `znect-ci-bridge-public-v2-testing` | `wrangler.public.testing.toml` |

The Public test Worker calls only `znect-ci-bridge-v2-testing` through the `ZnectNativeReadV2` service entrypoint. It must not be pointed at `znect-ci-bridge` or `znect-ci-bridge-public-candidate`.

## Restored 1.0 dependency shape, recreated for 2.0

- Combined: `EVENT_STORE`, `SETUP_STORE`, `MCP_RATE_LIMITER`, scheduled trigger and observability.
- Standard: `EVENT_STORE`, `SETUP_STORE`, `ARTIFACT_QUOTA_STORE`, `API_RATE_LIMITER`.
- Public: `PUBLIC_SESSION_STORE`, `PUBLIC_QUOTA_STORE`, `PUBLIC_ADMISSION_LIMITER`, `PUBLIC_READ_LIMITER`, plus the private service binding to the test Combined Worker.
- Every Durable Object and rate-limit namespace uses new test-only identifiers or a newly provisioned namespace. No v1 or production state is shared.
- Test names and namespace identifiers deliberately differ from production and from the legacy pilot.

## Legacy Worker mapping

The archived 1.0 Original/Public snapshots are source archives, not separate live Worker deployments. The deployed 1.0-era Pilot is `znect-ci-bridge-pilot`; its `SETUP_STORE` dependency is mapped to the 2.0 `managed-setup` module and recreated in the Combined and Standard test Workers. The legacy Pilot Worker itself is not used as a backend and its existing Durable Object data is not shared.

All newly created Durable Object namespaces start empty. This recreates the 1.0 dependency shape, not historical event/session/quota records. No persistent data migration from any legacy or production namespace is attempted.

## Secret boundary

Cloudflare does not expose deployed encrypted secret values for copying. Production secrets must not be read back, exported, pasted into Git, or shared with the test Workers. The following test-only secrets must be provisioned independently before authenticated live report retrieval is accepted:

- Combined: `CIRCLECI_TOKEN`, `MCP_ACCESS_TOKEN`, `WEB_ACCESS_TOKEN`, `CIRCLECI_WEBHOOK_SECRET`; optional owner relay secrets only when explicitly needed.
- Setup: `ZNECT_SETUP_ADMIN_TOKEN` if using the isolated first-run setup flow.
- Public: `PUBLIC_SESSION_KEY` (new unique 64-character lowercase hexadecimal value).
- Standard: `WEB_ACCESS_TOKEN`, `CIRCLECI_TOKEN`, `CIRCLECI_WEBHOOK_SECRET`; add artifact quota key only if enabling that feature.

No production token, sealed grant, project registry, OAuth client ID, or private relay configuration is inherited. Project registrations must be explicitly recreated for the test environment.

## Production protection

Do not change, delete, redeploy, or alter traffic for `znect-ci-bridge`, `znect-ci-bridge-public-candidate`, or any other production Worker. Do not reuse the existing deploy hook or production routes/domains.
