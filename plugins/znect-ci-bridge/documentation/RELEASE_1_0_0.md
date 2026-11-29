# Znect CI Bridge 1.0.0 — release candidate

Version chosen by maintainer 2026-11-27. This document is a release gate, not a release announcement. Do not tag, publish, advertise a shared public hostname, or deploy an unaccepted revision as a finished public product.

## Intended scope
- Existing Standard, standalone MCP and self-hosted Combined modes remain available under their own configuration.
- Separate public Worker: one website, no registration; personal encrypted sessions, CircleCI project selection, separate web/MCP access keys, expiry and revocation. No public OAuth, webhooks or relay.
- Manual JSON report and copyable RU/EN AI tutor; no automatic transfer or promise of direct ChatGPT support.

## Evidence
Prior candidate d8840bb35bb15b68b9371625287cfdcac87c3ea7, GitHub Actions run 535 (46056005959): TypeScript/Vitest and dependency audit passed, independent Standard and MCP passed, public Worker dry-run passed. Combined workerd relay fixture passed before Chrome debugger startup timeout; full job failed. This evidence does not validate the subsequent 1.0.0 revision. Do not waive failed browser test.

## Release gate
1. Exact revision checks pass (all applicable native jobs; no browser test bypass). Record SHA, run, checksums and test counts. Validate the public-specific package; existing unified Standard/MCP archive alone is not public hosting distribution.
2. Closed staging on a separate hostname and Durable Object namespaces with fresh deployment key, no private credentials, cron or webhook. Review Cloudflare costs and abuse controls before enabling any external route. Verify actual alarms, two independent authorized test sessions, identical project IDs, cross-session run/job denial, revocation, expired keys, quotas, and no secret-bearing logs. No new CircleCI builds required.
3. Browser acceptance on physical Android, public form/discovery, navigation, copy/paste tutor in both languages, JSON export. Verify compatible static Bearer external MCP against the test host; otherwise document limitation. OAuth remains unavailable in public mode.
4. Rights-holder verification, dependency notices/package compliance, privacy and retention disclosures, permission to host under ZBL-1.0, operator approval. Do not assume that a license name or zero reported dependency vulnerabilities establishes legal clearance. Existing release/publication history is not proof of multi-user availability.
5. Freeze exact accepted revision, package inventory/checksums and release notes; publish 1.0.0 only after passing applicable gates. Keep private/pilot branch independent. Record separate public service URL and verified deployment version; if live external MCP remains unsupported, clearly state that limitation before publication.

## Rollback
Disable the public route, keep existing private Worker untouched, review sessions and revoke affected access; rotate the separate public deployment key if necessary (invalidates all existing sessions). Never silently migrate or copy personal tokens. A closed staging deployment is distinct from a public release.

## Engineering checkpoint

[CI 537](https://github.com/Znect-god/znect-all-plugins/actions/runs/46056614797) for bc975a9462e4c2238f43087fc4428b81c1044d79 completed success: TypeScript/Vitest, both independent packages, Combined browser acceptance and public dry-run. Previous Chrome startup timeout did not recur. Source-candidate publication and pilot promotion were skipped. New staging package and local SQLite public fixture added after this checkpoint; they require fresh exact-revision CI. Read PUBLIC_STAGING.md. No live deployment or public URL.

[CI 541](https://github.com/Znect-god/znect-all-plugins/actions/runs/46057011280) on f8ce24499526ae12aab213a4025686f471b713cb: independent Standard and MCP plus public Worker dry-run passed. Local public workerd acceptance did not start because its assumed output filename index.js did not exist. Corrected the invocation to select exactly one actual top-level JavaScript bundle, failing closed if ambiguous. This is a test harness correction, not evidence that session isolation or packaging passed. No deployment.

## Engineering checkpoint 543

[CI 543](https://github.com/Znect-god/znect-all-plugins/actions/runs/46057166686) succeeded; PR head e6a9829c444d9a88e03f89b1f938d32cd94a1117, tested merge 0587fda3c31f682cc1f7de4d4e69372c6126677c. Local bundled workerd fixture confirmed two independent SQLite sessions with identical internal project IDs, scoped run reads, encrypted storage, revocation and foreign-origin denial; eight fixture provider calls, no external network. Public source candidate artifact [15226353624](https://github.com/Znect-god/znect-all-plugins/actions/runs/46057166686/artifacts/15226353624), archive digest sha256:9818b4e6939537cab192faa7b4fff1e92af8d7d3b3a382ed6957f651d308b0ce (GitHub-reported; independent archive rehash pending). Staging and checksum validation passed in CI. Next correction: compatibility with external Access cookies while preserving mandatory separate Bridge bearer. New revision requires its own CI and hosted acceptance. No deployment, no legal approval.

## 29 November — consolidation and public project-selection acceptance

Canonical development is ci-bridge-dev; experimental history is ci-bridge-experimental; ci-bridge remains the previous baseline until a verified migration. Engineering 1d2b0538071e824dc689583a4f87f8a1e926caed [run 46258159643](https://github.com/Znect-god/znect-all-plugins/actions/runs/46258159643) passed 4/4 jobs. The subsequent public discovery/multi-select increment requires exact validation, and no new hosted deployment is implied. Source code is not equivalent to an accepted release.
