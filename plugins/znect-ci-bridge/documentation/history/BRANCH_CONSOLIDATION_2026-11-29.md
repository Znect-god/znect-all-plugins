# Historical branch consolidation — 2026-11-29

This is a history-preservation commit, not a functional merge of the alternatives. The working implementation is exactly the canonical 1.0.0 development candidate, including its current independent Web/MCP credential flow. The old branch heads below are additional parents, so the complete unique commit histories remain reachable even after their old branch names are deleted. No alternative runtime source was copied over the active implementation. Before deleting, verify ancestry, open PRs and deployment dependencies. Do not fast-forward or merge this archival commit as a substitute for functional acceptance. Future experiments should start from development, preserving this archival commit in history or via a verified tag before any reset. Apply only reviewed changes and test them.

| Former branch | Immutable SHA | Reconciliation status |
|---|---|---|
| docs/cibridge-znect-support | [0ccaa9d22c43236200a7d33c100b8b466cf1f48d](https://github.com/Znect-god/znect-all-plugins/commit/0ccaa9d22c43236200a7d33c100b8b466cf1f48d) | Support/license text; current support file already identical. |
| docs/cybridge-beta-license | [d4906408605cc46f1a4ca13db070fee6032f0c65](https://github.com/Znect-god/znect-all-plugins/commit/d4906408605cc46f1a4ca13db070fee6032f0c65) | Historical license and packaging alternatives; reconcile against current approved terms. |
| docs/cybridge-catalog-sync | [356b71c5844e00eb7c8812b38ef50205977f346a](https://github.com/Znect-god/znect-all-plugins/commit/356b71c5844e00eb7c8812b38ef50205977f346a) | Catalog and release metadata; do not overwrite current manifest. |
| docs/cybridge-release-audit | [d44d62c62fd473122aabb68bdbb347e0b03ec951](https://github.com/Znect-god/znect-all-plugins/commit/d44d62c62fd473122aabb68bdbb347e0b03ec951) | Historical release evidence and packaging changes; verify differences. |
| docs/znect-ip-register | [899c635a9cb760e41f4ed6163bdc985d2c50da6a](https://github.com/Znect-god/znect-all-plugins/commit/899c635a9cb760e41f4ed6163bdc985d2c50da6a) | IP register history also reachable from main. |
| fix/ci-bridge-persistent-theme | [2fe01c2f625ddafc4a5e0066eaefa1ab6943298a](https://github.com/Znect-god/znect-all-plugins/commit/2fe01c2f625ddafc4a5e0066eaefa1ab6943298a) | Theme alternative and regression tests; check against current implementation. |
| work/ci-bridge-public-beta | [5d22a0b5b4a41e9cf08bb308e08feab4001b8b51](https://github.com/Znect-god/znect-all-plugins/commit/5d22a0b5b4a41e9cf08bb308e08feab4001b8b51) | Historical public beta guide, acceptance and legacy relay; current development contains fail-closed relay corrections, review remaining documentation. |
| work/cibridge-multiproject-relay | [08d9012c5f786f3a03f9582110e415fdfbb5a71c](https://github.com/Znect-god/znect-all-plugins/commit/08d9012c5f786f3a03f9582110e415fdfbb5a71c) | Alternative private relay scheduler, scripts and tests; do not restore obsolete routes. |
| work/cibridge-public-existing-tokens | [eafd7efb42b9ba3b71741740b2bc3f9523f5faee](https://github.com/Znect-god/znect-all-plugins/commit/eafd7efb42b9ba3b71741740b2bc3f9523f5faee) | Alternative existing-token flow; compare semantics and regression tests. |
| work/cibridge-public-single-token | [79d218e72db11c13d510a0352bd2645fe8f480a0](https://github.com/Znect-god/znect-all-plugins/commit/79d218e72db11c13d510a0352bd2645fe8f480a0) | Alternative single-token flow; do not replace separate Web/MCP authentication. |

The pilot/setup branch and previous experimental branch are already ancestors of development. Their deployment/PR bindings must be handled separately. Source baseline: 6ba2824813ca5abee6105a178a3d99c3ef8df32a; no live deployment switched.

## Synchronized candidate — 29 November

Development `49bb8a2d70c67212d0c0e6a78f47feaf224dfc0c` passed [CI 46260944625](https://github.com/Znect-god/znect-all-plugins/actions/runs/46260944625) (all 4 jobs). The experiment tree now matches it except for this history index. All archival parents remain reachable; no obsolete auth or relay code was applied. Do not reset without preserving the archive.

## Final engineering checkpoint of this session

Development `ace652a698ffad87d59dc96c74a166caabac2373` passed [CI 46261338671](https://github.com/Znect-god/znect-all-plugins/actions/runs/46261338671) (all 4 jobs; 503/503 core Vitest, Chromium and workerd fixture, independent runtimes and staged source packages). Experimental tree synchronized to this revision except for this archive index. Historical alternatives remain reachable. No hosted deployment, release approval or physical-device claim.
