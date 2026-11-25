# Znect CI Bridge
Version 0.1.0 — in development. Canonical branch ci-bridge in Znect-god/znect-all-plugins.
 
One product and version, two independent connection modes share the read-only CircleCI diagnostic core:
- **Standard:** no MCP SDK or agents; Cloudflare Worker, authenticated REST, browser dashboard, signed webhook inbox and user-reviewed JSON. Future Forge integration through REST/export.
- **MCP:** independent Node.js server, stdio and local HTTP, no Cloudflare or Standard runtime. Twelve read-only tools (including authenticated bridge identity). Remote OAuth/HTTPS and supported ChatGPT account verification pending.
 
Start with [installation guide](documentation/START_HERE.md) and [recovery](documentation/RECOVERY_AND_ROLLBACK.md). See [unified product architecture](documentation/UNIFIED_PRODUCT_ARCHITECTURE.md), [architecture](documentation/DUAL_EDITION_ARCHITECTURE.md), [setup](documentation/DUAL_EDITION_SETUP.md), [roadmap](documentation/IMPLEMENTATION_ROADMAP.md), [continuation checkpoint](documentation/ASSISTANT_SESSION_HANDOFF.md).
 
From the plugin root with Node >=22.12, prepare the unified source distribution with `node scripts/stage-product.mjs /tmp/znect-bridge`. It contains PRODUCT.json, both optional runtime packages, documentation and checksums; no install or deploy. To prepare only one mode:
- `node scripts/stage-edition.mjs standard /tmp/znect-standard`
- `node scripts/stage-edition.mjs mcp /tmp/znect-mcp`
Use a fresh absolute directory outside the checkout. In each staging directory: `npm ci`, `npm run check`. Standard: `npm run dry-run` (no deploy); MCP: `npm run stdio` or `npm run http` only after setting local secret environment per setup guide. Do not send secrets in chat or commit them.
 
Verified pre-unification baseline: [71abb5b / engineering run 45602083303](https://github.com/Znect-god/znect-all-plugins/actions/runs/45602083303), 323 legacy/core tests, 251 isolated Standard tests, 11 isolated MCP tests, successful audits, typechecks and Standard Worker dry-run. Unified mode changes await exact-SHA checks. No live deployment or provider proof. Root legacy package remains for migration.
 
Never trigger/retry/cancel/approve CircleCI from Bridge; never deploy or change external settings without separate approval.
