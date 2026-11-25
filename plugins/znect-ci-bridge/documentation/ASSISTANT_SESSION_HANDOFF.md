# CI Bridge — continuation checkpoint (2026-11-25)
Only Znect-god/znect-all-plugins, ci-bridge, plugins/znect-ci-bridge. Do not modify main, Forge, Clockwork, Znect Build or Cloudflare from this task. User superseded the two-edition product decision: one product/version, two independent modes (Standard no MCP; standalone MCP without mandatory Worker); manual report or future Forge handoff accepted. Read IMPLEMENTATION_ROADMAP.md, DUAL_EDITION_ARCHITECTURE.md, DUAL_EDITION_SETUP.md before starting. Historical context and operational evidence preserved in history/ASSISTANT_SESSION_HANDOFF_2026-11-19.md; do not carry unrelated Forge tasks into this project.
 
Latest verified unified product staging 4393df3ca1578cc1e1eca6bdc85164ba640e4f18, run https://github.com/Znect-god/znect-all-plugins/actions/runs/45602876198: 327 legacy/core, 254 Standard, 11 MCP, all three jobs passed. No live deployment or device verification.
 
Next: check latest stage 6 UI exact-SHA CI, fix failures, complete localization of dynamic labels and real browser/device acceptance when possible. Source job diagnostics and UI preferences added; external live gates pending separately.

User decision after stage 5: one product/version, two independent modes with shared connection panel, public health, authenticated bridge identity; read UNIFIED_PRODUCT_ARCHITECTURE.md first. Current engineering changes require CI; proceed with one release package manifest, UI accessibility/localization, actual acceptance. No live deployment or Forge changes.

UI acceptance guide: UI_ACCEPTANCE.md. Next verify new revision, then resolve browser/device gates and stage 7 acceptance. Main controls bilingual; raw provider data is deliberately unchanged; composed statuses may require refresh. Do not mark physical device or real provider verified.

First UI candidate e41ff452dafed09a18e2411804d4c3b3e747066e passed all engineering checks (45603410954: 332 core, 259 Standard, 11 MCP); 302c35a Standard 260 passed. Latest adds executed actual dashboard event/state regression (DOM adapter, not real browser) and bundles UI acceptance doc; verify exact SHA before moving to stage 7.

Stage 7: 99a8cd4 all three checks passed. Security changes: redact JSON values structurally, redact introspection secret, stop on artifact 429, local HTTP strict media/body/admission, require sole OAuth audience. Verify current exact SHA before acceptance; no live provider or device proof.

Verified stage 7 security baseline c21e2c6c051ceca5a494fea0383b02aaeabf1846, run 45604067381: 337 core, 264 Standard, 11 MCP, all passed. Latest adds scoped operator probe through granular job endpoints and RELEASE_ACCEPTANCE_MATRIX.md. Next verify exact SHA and prepare release candidate (not publish), resolve live gates with operator. No external live tests performed.

Stage 8 baseline c75cd048d14888c5049aaf84c78471d938b4920c, run 45604285441: 339 core, 266 Standard, 11 MCP passed. New unified source candidate staging/verification and gated internal CI artifact; exact-SHA checks pending. START_HERE.md, RECOVERY_AND_ROLLBACK.md. No release/tag, no license decision, no live deployment or provider tests. Next verify gated artifact, record evidence, then operator acceptance.

## 2026-11-25 — Production read acceptance and next no-MCP channel
Owner configured WEB_ACCESS_TOKEN and ZNECT_PROJECT_REGISTRY in Production. Dashboard confirmed read-only connection to znect-build/circleci-main. Owner-provided summary JSON from 14:45:12Z contained 10 observed CircleCI runs (2 failed, 8 unknown), no diagnostics/events; UI separately displayed not_run. Runtime source SHA and live detailed diagnostics/webhook delivery still unverified. Source commit 5d817af039c87b79a54ad730211a75cf8c7cd146 fixes missing not_run in summary allowlist; isolated browser-helper check passed; not deployed. This checkpoint adds size-limited whole-diagnostic retention with explicit partial markers; isolated synthetic UTF-8 checks passed (2, 1, 0 retained reports), full Vitest/Worker checks pending. No live deploy or pipeline triggered.
Owner wants automatic report reading and build requests without MCP; manual export remains fallback. GitHub connector verified Znect-god/znect-build is private and readable/writable, Znect-god/znect-all-plugins is PUBLIC. Never put real report or private logs in all-plugins. Next use a single Forge test request through Znect Build, a private scoped report relay, exact source/recipe/run identities, least privilege, no credentials in chat, no GitHub Actions executor; see roadmap. No report relay, automatic launch, or production config change implemented by this checkpoint.

## Private relay source increment
Added opt-in one-shot trusted Node relay, fixed private Znect Build destination and create-only branch/path, terminal exact recipe SHA and scope checks, metadata-only allowlist and synthetic Node test source. See PRIVATE_REPORT_RELAY.md. No branch provisioning, credentials, deployment, real report write or build trigger. Requested Forge source SHA not verified; detailed log transport remains pending. Run standalone Node tests and exact-SHA full checks before runtime wiring.

## Private relay hardening
Corrected stage identification to action.name rather than parallel execution name; added report existence probe before CircleCI read, safe create-only write remains; incomplete failed-job observations marked partial; Web API encoding. Isolated mock HTTP checks passed; full suite and real deployment still pending.
