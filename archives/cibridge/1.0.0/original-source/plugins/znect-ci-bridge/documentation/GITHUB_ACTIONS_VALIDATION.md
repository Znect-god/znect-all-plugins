# GitHub Actions validation

> **2026-11-25 — historical / subordinate to current dual-edition plan.** For current scope, build and acceptance see [architecture](DUAL_EDITION_ARCHITECTURE.md), [setup](DUAL_EDITION_SETUP.md) and [roadmap](IMPLEMENTATION_ROADMAP.md). Legacy MCP Worker and old CI policy described below are historical; Standard has no MCP, standalone MCP has no Cloudflare requirement. Existing evidence applies only to its stated source revision; do not infer current runtime readiness.

## Purpose

GitHub Actions is the CI executor for developing and validating the Znect CI Bridge source code in this public repository. It replaces CircleCI as the executor for CI Bridge source checks.

This does **not** replace CircleCI as a provider monitored by the Bridge. The Worker continues to read CircleCI project data through its existing read-only CircleCI API adapter. It does not trigger, retry, cancel, approve or modify CircleCI pipelines.

## Workflow

Workflow: [Znect CI Bridge validation](https://github.com/Znect-god/znect-all-plugins/actions/workflows/znect-ci-bridge.yml)

File: `.github/workflows/znect-ci-bridge.yml`

Branch: `ci-bridge`

Triggers:
- Push to `ci-bridge` when `plugins/znect-ci-bridge/**` or the workflow file changes.
- Pull request targeting `ci-bridge` with those paths changed.
- Manual `workflow_dispatch`; the same workflow is also present on the default `main` branch solely to expose GitHub's Run workflow control. In the Actions page, select the `ci-bridge` branch before starting a manual run.

The workflow checks out the exact triggering SHA and runs on the standard `ubuntu-latest` GitHub-hosted runner:

1. `npm ci`
2. `npm audit --audit-level=high`
3. `npm run check` — TypeScript and Vitest
4. `node --check scripts/preview-smoke-test.mjs`
5. `npx --no-install wrangler deploy --dry-run`

The final command validates the Worker bundle only. It does not deploy to Cloudflare.

## Cost and permissions

The repository `Znect-god/znect-all-plugins` is public. Standard GitHub-hosted runners such as `ubuntu-latest` are free for public repositories. This workflow does not use larger runners, private-repository minutes, paid MCP services, CircleCI credits, or deployment secrets.

The workflow grants only `contents: read`. Checkout disables persisted credentials. No secrets are read or printed.

## Scope

- GitHub Actions: compile/typecheck, tests, dependency audit and non-deploying Worker dry-run for CI Bridge source.
- CircleCI: remains a read-only external CI data source that the running Bridge observes.
- Cloudflare: deployment remains a separate operation requiring explicit authorization; this workflow never deploys.
