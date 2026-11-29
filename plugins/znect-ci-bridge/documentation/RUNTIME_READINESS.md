# CI Bridge runtime readiness

> **2026-11-25 — historical / subordinate to current dual-edition plan.** For current scope, build and acceptance see [architecture](DUAL_EDITION_ARCHITECTURE.md), [setup](DUAL_EDITION_SETUP.md) and [roadmap](IMPLEMENTATION_ROADMAP.md). Legacy MCP Worker and old CI policy described below are historical; Standard has no MCP, standalone MCP has no Cloudflare requirement. Existing evidence applies only to its stated source revision; do not infer current runtime readiness.

**Scope:** read-only verification of the deployed Cloudflare Worker and its CircleCI connection. This document does not authorize deployment, secret changes, webhook registration, or Production changes.

## What source inspection confirms

- The Worker reads the non-secret project registry from `ZNECT_PROJECT_REGISTRY`.
- If that optional binding is absent, `loadProjectRegistry()` deliberately loads an empty registry. A healthy Worker can therefore report zero registered projects.
- The CircleCI adapter requires `CIRCLECI_TOKEN`.
- The authenticated Browser JSON API requires `WEB_ACCESS_TOKEN` and the `MCP_RATE_LIMITER` binding.
- The event inbox and correlation routes require the `EVENT_STORE` Durable Object binding.
- The MCP transport also requires `MCP_ACCESS_TOKEN`.
- Signed webhook ingestion requires `CIRCLECI_WEBHOOK_SECRET`; the same secret must be configured on the CircleCI webhook side by an authorized operator. CI Bridge itself does not create or change CircleCI webhook settings.
- `wrangler.toml` declares `MCP_RATE_LIMITER` and `EVENT_STORE`; secrets and the registry are configured separately in the Cloudflare Worker environment.

## Required non-secret registry shape

The registry is JSON, version 1, limited to 32 KiB and 100 projects. Each CircleCI connection requires a unique project slug in `gh/owner/repo` or `github/owner/repo` form. The registry contains identifiers and repository metadata only; never put credentials in it.

Example structure (replace the illustrative IDs and repository with the actual registered project details; do not paste secrets here):

```json
{
  "version": 1,
  "projects": [
    {
      "id": "znect-build",
      "name": "Znect Build",
      "repositories": [
        { "fullName": "Znect-god/znect-build" }
      ],
      "components": [],
      "connections": [
        {
          "id": "circleci-main",
          "provider": "circleci",
          "projectSlug": "gh/Znect-god/znect-build"
        }
      ]
    }
  ]
}
```

Do not overwrite an existing registry with this example. Merge a verified entry into the existing registry while preserving every existing project and connection. Confirm the actual CircleCI slug in the CircleCI project before registering it.

## Read-only verification sequence

1. In the correct Cloudflare environment (Preview first), verify that the required bindings/secrets exist by **name only**. Do not display, export, or paste secret values.
2. Confirm `ZNECT_PROJECT_REGISTRY` parses and contains the intended project and a unique CircleCI connection. Do not modify Production.
3. Authenticate to the Browser API using the dashboard's secure session. Never put `WEB_ACCESS_TOKEN` in a URL, exported report, source file, or ChatGPT message.
4. Call `GET /api/v1/projects` and confirm the intended project and connection appear.
5. Call `GET /api/v1/status?project_id=<registered-project-id>&connection_id=<registered-connection-id>`. A successful response must show `connected: true`, `provider: circleci`, and `permissions: read-only`.
6. Only after status succeeds, inspect the bounded runs/report/diagnostics and allowlisted artifacts endpoints. Record response status, timestamps, project/connection IDs and redacted outcomes; do not record tokens or presigned artifact URLs.
7. Test the event inbox only after confirming the Durable Object binding. A synthetic signed event tests Worker validation/storage, not real CircleCI webhook delivery. Real delivery requires a separately authorized CircleCI webhook configuration and a real signed event.

## Interpretation

- `/health` is not proof of CircleCI connectivity. It is intentionally non-sensitive and may be healthy with an empty project registry.
- `/api/v1/projects` verifies registry visibility, not provider credentials.
- `/api/v1/status` is the read-only CircleCI connectivity probe.
- A successful CircleCI recipe status in the Znect Build repository validates the recipe-branch CI path; it does not prove that the deployed Worker has the required runtime secrets, registry or live API connectivity.
- The last historical Preview evidence recorded in `SECURITY_REVIEW.md` applies to an older commit and must not be represented as validation of the current `ci-bridge` head.

## Current execution limitation

The current development session has GitHub repository read/write access but no Cloudflare Worker environment/secret inspection or deployment control and no direct CircleCI API credential. Therefore runtime bindings, secret presence, live API reads and real webhook delivery cannot be truthfully marked verified from this session. No attempt should be made to bypass that boundary by exposing credentials or weakening authentication.

## Legacy Preview smoke-test boundary

The checked-in `scripts/preview-smoke-test.mjs` is pinned to the historical Preview alias `feat-ci-bridge-circleci-webhooks-znect-ci-bridge.znect699.workers.dev` and the fixed project/connection `znect-forge` / `forge-circleci`. It is not a generic current-head test and must not be treated as proof that the current `ci-bridge` source is deployed or that the Znect Build project is registered.

Both repository workflows `.github/workflows/znect-ci-bridge-preview.yml` and `.github/workflows/znect-ci-bridge.yml` are explicitly retired and inert (`if: false`, empty permissions). Central Znect Build owns source validation; Preview deployment is a separate manually authorized operation. Do not reactivate either retired workflow as a shortcut.

A public unauthenticated `GET /health` is a safe preliminary check, but it proves only that a responding Worker identifies itself as CI Bridge in read-only mode. It does not prove registry contents, secret presence or CircleCI API access. The current session could not reach the historical Preview hostname because outbound DNS resolution was unavailable; no runtime response is claimed.

## 30 November 2026 — hosted acceptance checkpoint (supersedes older readiness notes)

- Current deployed candidate source: `f4c5af29b3acff735896c6674560b8fecb4126d1`; Cloudflare version `fc84c646-4972-4918-a2dd-73dd872a0a2a`; URL https://znect-ci-bridge-public-candidate.znect699.workers.dev/. Development remains `ci-bridge-dev`; stable `ci-bridge` and original/pilot Workers were not changed.
- GitHub reauthorization of CircleCI restored project visibility without PAT rotation or an authorization bypass. Actual hosted run [46306908515](https://github.com/Znect-god/znect-all-plugins/actions/runs/46306908515) passed 20/20; guidance-only deployment [46307160950](https://github.com/Znect-god/znect-all-plugins/actions/runs/46307160950) followed. The original cause of the GitHub access interruption is not independently established.
- [Engineering 46313167785](https://github.com/Znect-god/znect-all-plugins/actions/runs/46313167785): 4/4 jobs, 574/574 Vitest across 47 files, separate and combined packages, TypeScript, dependency audit (zero reported vulnerabilities), local Chromium HTTPS and clipboard, two bundled Workers/service binding, SQLite restart, session/key revocation and isolation. Browser fixtures are not a physical Android or external ChatGPT connector test.
- [Deployment 46313381526](https://github.com/Znect-god/znect-all-plugins/actions/runs/46313381526): version upload preserved binding fingerprints; the immediate post-activation health check failed, but the always-run health step and subsequent independent authenticated acceptance observed the intended active source and healthy legacy binding. Do not retry activation blindly or report the original deployment job as green.
- [Live 46313492965](https://github.com/Znect-god/znect-all-plugins/actions/runs/46313492965): 20/20 auth checks, all temporary test keys removed, direct Web/MCP four sampled jobs: three verified empty artifact collections and one collection of three artifacts; one nonempty text artifact returned identical 41 characters through both modes, no presigned URL exposed. Initial job-scoped Circle-Token is sent only to the exact approved output endpoint, not across redirects.
- [Final isolated-session audit 46313772503](https://github.com/Znect-god/znect-all-plugins/actions/runs/46313772503): 17/17 checks; 30 matching run IDs/statuses, browser/external MCP identity, failed/successful run details, observed diagnostics, 1904-character matching log, empty test results response, 3 empty and 1 nonempty artifact list, identical text download, anonymous/wrong-mode and cross-scope denial, unsafe artifact path denial, summary and diagnostic JSON export, temporary session deletion confirmed. No checked credential values were present in responses/exports. No new CircleCI pipelines triggered.
- Remaining limitations: actual workflow pages in both API versions lack a terminal cursor; v3 returns HTTP 200 with limit 20 or no limit (earlier probe with limit 50 returned 400). Observed diagnostics must remain explicitly incomplete; strict enumeration is not proven. The original Worker still returns HTTP 503 through legacy Web delegation on the tested empty artifact collection; current candidate with direct or newly generated session keys succeeds. Never silently transfer legacy credentials or update the original Worker without a separately verified scoped deployment plan. Actual nonempty structured test records, full physical Android file/clipboard round trip, independent security review, real external ChatGPT client connection and applicable release gates remain unverified.
- Status: hosted functional release candidate, not stable 1.0.0. No new branches, release tag or stable promotion. Operator harness changes on development do not imply a new runtime revision.

## 30 November 2026 — original Worker migration and final functional acceptance

**Current acceptance status:** hosted 1.0.0 candidate, ready for the maintainer's physical-device review; no stable tag or public-release announcement yet. Both runtime services now use the engineering-verified shared source `f4c5af29b3acff735896c6674560b8fecb4126d1` (574/574 Vitest, 47 files, 4/4 engineering jobs, 0 reported dependency vulnerabilities in [46313167785](https://github.com/Znect-god/znect-all-plugins/actions/runs/46313167785)). The isolated-session candidate remains version `fc84c646-4972-4918-a2dd-73dd872a0a2a` at https://znect-ci-bridge-public-candidate.znect699.workers.dev/. Original compatibility Worker is now version `7002604c-3354-435b-b4a7-7700ef69b5c1` at its unchanged address. Pilot unchanged.

- [Baseline 46314826875](https://github.com/Znect-god/znect-all-plugins/actions/runs/46314826875) verified original active version `8b2733d1-f4a7-437b-823a-a599055caaf8`, eight existing secret bindings, original EVENT_STORE namespace, rate limiter, migration v1 and one existing cron. No secret values were read or printed.
- [Upload 46315187549](https://github.com/Znect-god/znect-all-plugins/actions/runs/46315187549) verified preservation of binding fingerprint and source tag. The Version URL returned 404, so production activation was not attempted. Cloudflare documents that Version URLs are unavailable for Workers implementing Durable Objects; see https://developers.cloudflare.com/workers/versions-and-deployments/version-urls/.
- [Migration 46315439510](https://github.com/Znect-god/znect-all-plugins/actions/runs/46315439510) used the documented 0% version override (https://developers.cloudflare.com/workers/versions-and-deployments/version-overrides/), proved that the old artifact request failed before the update and the pinned new version succeeded. After activation both direct original reads and candidate legacy-delegated reads passed: 30 matching runs, three confirmed empty artifact lists and one nonempty list, matching nonempty text artifact content, 1904-character matching logs, and a valid assistant report. No new namespace, migration, cron, route, key rotation or CircleCI pipeline. The previous version remains the rollback target; one-time mutation route is retired after successful migration.
- [Post-migration acceptance 46315679196](https://github.com/Znect-god/znect-all-plugins/actions/runs/46315679196) passed 20/20 live auth and 17/17 isolated-session diagnostics/security checks; temporary credentials and sessions deleted and rejection verified. Legacy artifact read explicitly available. Anonymous and wrong-mode credentials denied, cross-scope and unsafe file path denied, response secrets checked, 30 identical Web/MCP run IDs and statuses, matching logs, text artifact, summary/diagnostic export. Original, pilot and public candidate health HTTP 200. No runtime source, public UI or keys changed in final documentation freeze.
- Remaining provider limitation: workflow pagination completeness cannot be proved (missing terminal cursor); observed data is marked incomplete, strict reads intentionally fail closed. Empty test result responses are verified, but a real nonempty test-result fixture and complete workflow pagination remain unverified. Only supported diagnostic text artifacts are retrieved, not arbitrary binaries.
- Release gates still open: maintainer's Android browser/file/clipboard and final visual check; actual target ChatGPT client connection (static Bearer MCP protocol tested, public OAuth unavailable); independent security and rights-holder/license/hosting review. Existing maintainer-approved ZBL-1.0 terms explicitly cover noncommercial **beta** use; do not silently extend them to stable distribution. The operator's approval of a stable version number is not independent legal clearance. Existing scheduled relay configuration retained and fixture-tested; its actual production delivery not newly invoked or certified.
- Stable `ci-bridge` remains `d954bda55614fbac248ddda3389e2d349cb4d86d`; active development `ci-bridge-dev`; no new branches, no deletion, no stable promotion before user acceptance. Preserve the prior stable and all unique work. Source package verification and GitHub-reported artifact checksums are not publisher authenticity or a legal approval.
