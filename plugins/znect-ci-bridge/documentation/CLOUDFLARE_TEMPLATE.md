# Standard: Cloudflare deployment template (engineering candidate)

## Maintainer: stage locally, without publishing

Use Node >=22.12 and a trusted clean checkout. Generate the unified source candidate and verify its exact SHA following START_HERE.md. Then:

```sh
node scripts/stage-cloudflare-template.mjs /tmp/znect-bridge /tmp/znect-cloudflare EXPECTED_FULL_SOURCE_SHA my-own-bridge 9876543210 9876543211
```

All names/IDs above are examples. Choose a new Worker name, and two namespace IDs unique in the operator account (production and preview). The tool verifies package integrity and source identity, generates an independent Standard directory, adds Cloudflare build/deploy commands and an empty setup-key prompt, and does not upload anything. The output is a transformed candidate, not the original checksummed package; its provenance manifest is not a signature. Review its diff and contents, run npm ci, npm run check, npm run dry-run from the new root. Verify no private logs, credentials or undisclosed dependency notices before any distribution.

## Operator: configure your own account

- For the new hosted wizard, set only ZNECT_SETUP_ADMIN_TOKEN in Cloudflare Secrets, then open the Worker root. The offline wizard and manual configuration remain alternatives, not prerequisites.
- Use your own trusted Cloudflare account and authorize the GitHub connection only for the chosen repository. Review Cloudflare costs and resource names.
- In manual mode only, set CIRCLECI_TOKEN and WEB_ACCESS_TOKEN as runtime Secrets and registry as Text. Do not set these together with managed setup; do not copy production credentials or relay policy. The generated .dev.vars.example prompts for the setup key only.
- Confirm the exact code revision, correct Worker name, Durable Object binding and unique rate limit namespace. Relay and Cron remain off. Configure optional webhook secret separately only if needed.
- For fresh installation, before real deployment run npm ci, npm run check, npm run dry-run in the generated root. Authorized operator then deploys in their account. Verify health, authenticated project list/status, unauthorized denial, real logs from two projects, cross-project rejection, UI on Android and rollback. Never infer provider success from health.

## Automated package acceptance

The same-repository engineering CI stages the standalone Standard template from the verified unified product, checks its file inventory, runtime isolation, secret placeholders and source identity, runs npm ci, npm run build and npm run dry-run from the generated root. It retains a separate checksummed source artifact only if these checks pass. The artifact has example Worker/namespace values for CI; choose your own account-unique values before any deployment. This is not a public release or a live test.

## Two-project live acceptance (operator, read-only)

After actual authorized Standard deployment, from the generated root run `node scripts/two-project-live-probe.mjs` with STANDARD_ORIGIN (exact HTTPS origin), WEB_ACCESS_TOKEN (protected environment only), EXPECTED_SOURCE_SHA (configured source SHA, separately confirm dashboard deployment identity) and BRIDGE_SCOPES (JSON array of exactly two different registered projects, each with project_id and connection_id). Use actual CircleCI slugs in the registry; IDs in BRIDGE_SCOPES are local registry IDs, not slugs. Znect Forge and Znect Pro are internal pilot examples only. Do not start new pipelines; use existing runs. The script confirms unauthenticated denial, Standard runtime identity, both provider statuses and run ownership, observed diagnostics, and specific cross-scope ownership denial in both directions. A generic 502 or unavailable provider does not count as isolation. Output contains metadata only. Incomplete diagnostics, absent logs and untested webhook/device are explicit; full log acceptance needs observed nonempty failed-step logs in both projects or separate authorized granular probes per STANDARD_RUNTIME_ACCEPTANCE.md in the unified package. Do not send tokens in chat or commit them. No production modification, external data forwarding or deployment is performed by this probe.

## One-click publishing gate

Cloudflare's official Deploy to Cloudflare buttons support a public, self-contained repository root/subdirectory, Wrangler bindings, and secret prompts from .dev.vars.example: https://developers.cloudflare.com/workers/platform/deploy-buttons/.

The generated root is the intended input to an isolated template repository after rights/distribution approval. Do not publish this template yet. After native CI, license approval and isolated end-to-end acceptance, use the Cloudflare dashboard share button to obtain the exact URL for the approved template repository. Verify that a new account creates its own repository/Worker, provisions its own Durable Object, configures its own secrets and never exposes them in browser logs, builds, or source. Confirm actual secret prompts and name/namespace behavior; do not assume the provider automatically rewrites namespace IDs. If the flow cannot enforce unique names and namespace IDs before deployment, keep manual configuration as the supported path. No active public Deploy button is included until these checks pass. MCP remains a separate Node runtime.

## First-run managed setup candidate

New empty Worker only: set ZNECT_SETUP_ADMIN_TOKEN as a strong random secret (32+ ASCII characters) and provision SETUP_STORE. Do not set CIRCLECI_TOKEN, WEB_ACCESS_TOKEN, MCP_ACCESS_TOKEN, ZNECT_PROJECT_REGISTRY, relay configuration or webhook secret in this mode. Open your Worker root; the first-run form appears. Enter setup key, your own repository URL and exact CircleCI project URL/slug, CircleCI API token and independent access tokens (use the secure random generator buttons if desired). Save the access tokens before proceeding; they are requested again for dashboard/client authorization. The Worker verifies actual read access to each project before the atomic first-write of an AES-GCM encrypted configuration in its own Durable Object; no Cloudflare management token is used. It redirects to the dashboard. Combined has both tabs; Standard is independent and only offers MCP if an independent peer is configured. Up to 10 direct projects at initial setup. Existing env-configured instances are unchanged. Keep setup secret securely: it is also the encryption root, rotation/recovery are not yet implemented. Webhooks and automatic relay are not enabled in managed mode. Existing offline wizard remains available. Theme is persisted per browser origin only, never credentials. External OAuth/client linking remains separate. Live Cloudflare acceptance and security review are required before enabling public one-click installation.

After first-run setup, Settings opens the managed configuration page. Enter the setup key, load the current project list, edit/add/remove projects, optionally replace CircleCI/web/MCP tokens, and save. Existing tokens are never returned to the browser. Deletions require explicit confirmation; unchanged project IDs are preserved. Changes to provider connections or CircleCI credentials are reverified, up to 10 changed projects per operation; more than 10 require batches (rotating CircleCI for a larger registry currently requires an alternative controlled migration). Total registry cap is 200. A stale revision cannot overwrite a concurrent change. Replaced web/MCP tokens are revoked for subsequent requests. The setup key itself is not rotatable through the UI; keep it securely. All pages use the same same-origin theme preference. Independent hosts do not share browser storage. Managed mode remains separate from static environment configuration and does not enable webhook/relay automatically.

For the Combined runtime only, an optional external OAuth-only endpoint /mcp/oauth can be configured following MCP_REMOTE_ACCEPTANCE.md. Standard remains independent and has no OAuth MCP route. The existing browser MCP access token remains separate. Live IdP and AI client verification are mandatory; this is not a one-click OAuth issuer.
