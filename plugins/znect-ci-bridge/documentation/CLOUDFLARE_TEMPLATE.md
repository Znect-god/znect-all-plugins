# Standard: Cloudflare deployment template (engineering candidate)

## Maintainer: stage locally, without publishing

Use Node >=22.12 and a trusted clean checkout. Generate the unified source candidate and verify its exact SHA following START_HERE.md. Then:

```sh
node scripts/stage-cloudflare-template.mjs /tmp/znect-bridge /tmp/znect-cloudflare EXPECTED_FULL_SOURCE_SHA my-own-bridge 9876543210 9876543211
```

All names/IDs above are examples. Choose a new Worker name, and two namespace IDs unique in the operator account (production and preview). The tool verifies package integrity and source identity, generates an independent Standard directory, adds Cloudflare build/deploy commands and empty secret prompts, and does not upload anything. The output is a transformed candidate, not the original checksummed package; its provenance manifest is not a signature. Review its diff and contents, run npm ci, npm run check, npm run dry-run from the new root. Verify no private logs, credentials or undisclosed dependency notices before any distribution.

## Operator: configure your own account

- Open SETUP_WIZARD.html offline and generate a new registry using your own exact CircleCI project slugs.
- Use your own trusted Cloudflare account and authorize the GitHub connection only for the chosen repository. Review Cloudflare costs and resource names.
- Set CIRCLECI_TOKEN and WEB_ACCESS_TOKEN as runtime Secrets (not build variables, not Git); use unique random WEB_ACCESS_TOKEN. Empty .dev.vars.example values are placeholders only; never deploy with placeholders. Add ZNECT_PROJECT_REGISTRY and optional fragments as Text in the Worker environment. Do not copy production credentials or relay policy.
- Confirm the exact code revision, correct Worker name, Durable Object binding and unique rate limit namespace. Relay and Cron remain off. Configure optional webhook secret separately only if needed.
- For fresh installation, before real deployment run npm ci, npm run check, npm run dry-run in the generated root. Authorized operator then deploys in their account. Verify health, authenticated project list/status, unauthorized denial, real logs from two projects, cross-project rejection, UI on Android and rollback. Never infer provider success from health.

## Automated package acceptance

The same-repository engineering CI stages the standalone Standard template from the verified unified product, checks its file inventory, runtime isolation, secret placeholders and source identity, runs npm ci, npm run build and npm run dry-run from the generated root. It retains a separate checksummed source artifact only if these checks pass. The artifact has example Worker/namespace values for CI; choose your own account-unique values before any deployment. This is not a public release or a live test.

## One-click publishing gate

Cloudflare's official Deploy to Cloudflare buttons support a public, self-contained repository root/subdirectory, Wrangler bindings, and secret prompts from .dev.vars.example: https://developers.cloudflare.com/workers/platform/deploy-buttons/.

The generated root is the intended input to an isolated template repository after rights/distribution approval. Do not publish this template yet. After native CI, license approval and isolated end-to-end acceptance, use the Cloudflare dashboard share button to obtain the exact URL for the approved template repository. Verify that a new account creates its own repository/Worker, provisions its own Durable Object, configures its own secrets and never exposes them in browser logs, builds, or source. Confirm actual secret prompts and name/namespace behavior; do not assume the provider automatically rewrites namespace IDs. If the flow cannot enforce unique names and namespace IDs before deployment, keep manual configuration as the supported path. No active public Deploy button is included until these checks pass. MCP remains a separate Node runtime.
