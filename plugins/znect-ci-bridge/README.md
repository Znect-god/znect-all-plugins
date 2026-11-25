# Znect CI Bridge

> **Актуальное решение 2026-11-25:** две независимые редакции Standard (без MCP) и MCP (Node без обязательного Worker). См. [архитектуру](documentation/DUAL_EDITION_ARCHITECTURE.md), [инструкцию](documentation/DUAL_EDITION_SETUP.md) и [единую дорожную карту](documentation/IMPLEMENTATION_ROADMAP.md). Ниже — историческое описание переходного комбинированного Worker; оно не является целевой архитектурой. Новые кандидаты не развёрнуты и не проверены отдельной сборкой.

**Status:** `in-development` — experimental; not production-ready.  
**Version:** `0.1.0`  
**Source repository:** `Znect-god/znect-all-plugins`  
**Active branch:** `ci-bridge` — the single permanent development branch for all CI Bridge work.

**Repository/branch clarification:** This is the same Znect CI Bridge plugin intended for the shared `znect-all-plugins` repository, not a separate Android application. The complete current plugin source lives on `ci-bridge`. `main` is reserved for the shared plugin repository and is not the CI Bridge development branch. The ten obsolete CI Bridge branches were removed after consolidation on 2026-11-18; `ci-bridge` is now the only permanent CI Bridge development branch.

Znect CI Bridge is a free-tier-first, read-only Cloudflare Worker for inspecting registered CircleCI projects and collecting signed CI events. The existing CircleCI API v3 adapter, bounded diagnostics, webhook inbox, private Browser JSON API, dashboard and assistant-report export are retained and developed incrementally; this is not a rewrite.

## Current architecture

- **CircleCI:** the CI execution environment that runs builds and validation workflows; CI Bridge only observes it through a read-only API adapter.
- **Znect Build:** separate build-infrastructure repository containing central build recipes and validation configuration; it is not a second CI Bridge source repository.
- **CI Bridge:** reads CircleCI through a bounded read-only API v3 adapter. It never triggers, retries, cancels, approves or modifies CircleCI pipelines, jobs or settings.
- **GitHub Actions:** the free standard GitHub-hosted runner path for CI Bridge source validation in this public repository. It runs tests, audit and a Cloudflare Worker dry-run only; it does not deploy or access production secrets. This replaces CircleCI as the CI Bridge development-validation executor.
- **ChatGPT access:** MCP is optional/legacy and not required. The private Browser JSON API uses a separate Bearer token; the dashboard can export a bounded JSON report for explicit user-reviewed handoff. Direct authenticated ChatGPT Free access to the private API remains unverified.

## Current implementation state — 2026-11-19

- The existing Worker and provider-neutral CircleCI read-only adapter are preserved.
- The Browser JSON API provides project-scoped status, runs, run details, diagnostics, events, event correlations and aggregate reports.
- The dashboard exports one bounded JSON report, including up to three failed-run diagnostic bundles, with a 600 KB byte-size ceiling and partial-data markers. Each job diagnostic includes normalized JSONL/JUnit test counts; the report declares that handoff is a user-reviewed JSON attachment, not automatic ChatGPT API access.
- Znect Build's CircleCI exact-SHA workflow and the central validation recipe are implemented on an isolated feature branch. The workflow defaults to disabled and records source SHA, recipe SHA and CircleCI pipeline identity.
- The automatic CircleCI push connection for `Znect-god/znect-build` is now verified by a successful `ci/circleci: validate-ci-bridge-source` status on recipe commit `50aa518e87894d99b332d764e59bd0e58cead6bd` (job `06b87f8a-f766-44eb-bd2a-e37d3dc25fd0`). The recipe targeted source HEAD `988bb2594d5429df3cedabf9aca08c017bbac3f7`. The source repository does not yet contain a fresh run log or retrieved provenance manifest, so the exact source SHA recorded by CircleCI's artifact is not independently confirmed. This verifies the repository push-to-CircleCI path, not the Bridge runtime's CircleCI API connection.
- GitHub Actions validates the CI Bridge source repository; it is not a replacement for the runtime CircleCI provider. The Bridge continues to inspect CircleCI projects through its existing read-only API adapter.
- Direct ChatGPT Free authentication to the private Browser API is unresolved. Manual JSON export remains the honest fallback; it is not automatic connectivity.
- No current-branch Preview deployment, Production change, release or live CircleCI event round-trip is claimed.

## Core capabilities

- Multi-project registry and explicit CircleCI connection selection.
- CircleCI API v3 read-only access to runs, workflows, jobs, step outcomes, logs, structured test results and allowlisted artifacts.
- Legacy CircleCI v1.1 compatibility tools, kept separate from v3 UUID identifiers.
- Signed CircleCI webhook ingestion, bounded durable event history, deduplication and conservative event-to-run correlation.
- Authenticated GET-only Browser JSON API and dashboard.
- Bounded assistant report export for manual handoff.

## Validation flow

CI Bridge source validation runs directly in this public repository through [GitHub Actions](https://github.com/Znect-god/znect-all-plugins/actions/workflows/znect-ci-bridge.yml). A push to `ci-bridge` that changes the plugin or this workflow, a pull request targeting `ci-bridge`, or a manual `workflow_dispatch` starts the same validation job. It checks out the exact triggering commit and runs:

1. `npm ci`
2. `npm audit --audit-level=high`
3. `npm run check` (TypeScript and Vitest)
4. `node --check scripts/preview-smoke-test.mjs`
5. `npx --no-install wrangler deploy --dry-run`

The workflow uses only the standard GitHub-hosted `ubuntu-latest` runner and read-only repository permissions. It does not deploy, require Cloudflare secrets, or invoke CircleCI. The existing CircleCI adapter remains the runtime data source that CI Bridge observes; the switch applies only to building and validating CI Bridge itself. See [GitHub Actions validation](documentation/GITHUB_ACTIONS_VALIDATION.md).

## Security boundaries

- The assistant-facing Browser API is authenticated and GET-only.
- CircleCI provider calls from CI Bridge are read-only.
- No Bearer token is stored in localStorage, exported JSON or query strings.
- No public unauthenticated report endpoint is provided.
- No CI Bridge operation triggers, retries, cancels or changes CircleCI.
- No Preview or Production deployment is authorized by this repository's development work.

## Current next steps

- Verify the Znect Build CircleCI project connection and free-plan quota availability.
- After separate explicit authorization, run the exact-SHA validation workflow and inspect the real CircleCI manifest/artifact evidence.
- Confirm the deployed Worker has a non-empty `ZNECT_PROJECT_REGISTRY` and a valid `CIRCLECI_TOKEN`; source defaults to an empty project registry when the optional variable is absent. Then register the Znect Build CircleCI project without replacing existing entries and verify run/job/manifest-artifact reads through the generic CircleCI adapter.
- Verify live CircleCI run/job/log/test/artifact reads and real webhook delivery through the existing CircleCI adapter.
- Establish a supported private ChatGPT Free authentication/handoff path without MCP or weakened authentication.
- Complete independent security review and release readiness.

See [the implementation roadmap](documentation/IMPLEMENTATION_ROADMAP.md), [assistant-channel guide](documentation/ASSISTANT_CHANNEL.md), [usage guide](documentation/USAGE_GUIDE.md), and [provider adapter architecture](documentation/PROVIDER_ADAPTERS.md).
