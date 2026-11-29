# Consolidation checkpoint — 2026-11-29

Permanent CI Bridge refs:
- `ci-bridge` — previous baseline 0.1.0, unchanged (`d954bda55614fbac248ddda3389e2d349cb4d86d`); not asserted to be live production.
- `ci-bridge-dev` — sole 1.0.0 development candidate, `1d2b0538071e824dc689583a4f87f8a1e926caed`, derived from verified source `6ba2824813ca5abee6105a178a3d99c3ef8df32a`; CI branch filters and roadmap updated.
- `ci-bridge-experimental` — current candidate working tree plus [explicit historical reconciliation index](https://github.com/Znect-god/znect-all-plugins/blob/ci-bridge-experimental/plugins/znect-ci-bridge/documentation/history/BRANCH_CONSOLIDATION_2026-11-29.md), commit `9f6b63b525f4255dd7b2b8da44cb240f13dd6df1`. Ten divergent old heads are additional parents; history retention is not functional acceptance. Do not overwrite the canonical auth/relay source with obsolete alternatives.

Other permanent refs: `main`, `file-bridge`, `feature/znect-screen-bridge-foundation`, `catalog/znect-forge`.

Removed from main's working tree: nine stale plugin metadata/legal/doc files. All original bytes remain in the parent commit [historical snapshot](https://github.com/Znect-god/znect-all-plugins/tree/f46a4693d8daea0b1bb3fc6349c2645b35b6b8c0/plugins/znect-ci-bridge). The main workflow is only the manual-run UI entrypoint; actual validation lives in product branches. IP registry remains global and points to canonical docs. No deployment configuration changed.

Deletion is not yet performed; the connector has no ref-delete/rename/tag action. Old branch refs must be checked for open PRs, Cloudflare and CircleCI binding before deletion. In particular retain `deploy/cibridge-pilot-verified` and `work/cibridge-setup-wizard` until pilot bindings and PR #35/#36 are migrated; PR #28/#29/#30/#34/#35/#36 remain review records. All unique histories are now anchored in permanent refs; alternatives still require functional review. Revalidate exact new CI revision and hosted runtime; do not label it stable solely from the old green CI.

[Original audit and old head SHAs](BRANCH_AUDIT_2026-11-29.md).

## Final engineering checkpoint of this migration

- Exact new development SHA `1d2b0538071e824dc689583a4f87f8a1e926caed`: [Actions 46258159643](https://github.com/Znect-god/znect-all-plugins/actions/runs/46258159643), 4/4 jobs successful.
- Exact experimental SHA `9f6b63b525f4255dd7b2b8da44cb240f13dd6df1`: [Actions 46258214658](https://github.com/Znect-god/znect-all-plugins/actions/runs/46258214658), 4/4 jobs successful.
- Git tree audit confirmed that development differs from the original candidate only in the workflow and roadmap. Experiment differs from development only in the history index. main contains no plugin files. No live production acceptance implied.
- PRs #28, #29, #30, #34, #35 and #36 closed as superseded, not merged by this operation; all remaining reviews transferred to [issue #40](https://github.com/Znect-god/znect-all-plugins/issues/40). Open PRs: zero.

### Old refs eligible for removal from Git-history perspective (42)

Before deleting each ref, confirm no external deployment/build binding and that its current SHA still equals this snapshot. All histories are anchored in the permanent branches (or main), not all alternatives are functionally accepted. No ref deletion has been performed.

| Ref | Expected SHA |
|---|---|
| `docs/cibridge-znect-support` | `0ccaa9d22c43236200a7d33c100b8b466cf1f48d` |
| `docs/cybridge-beta-license` | `d4906408605cc46f1a4ca13db070fee6032f0c65` |
| `docs/cybridge-catalog-sync` | `356b71c5844e00eb7c8812b38ef50205977f346a` |
| `docs/cybridge-release-audit` | `d44d62c62fd473122aabb68bdbb347e0b03ec951` |
| `docs/cybridge-znect-beta-license` | `5db87b0180b9a8b3fc30805be82424d605696e4f` |
| `docs/znect-ip-register` | `899c635a9cb760e41f4ed6163bdc985d2c50da6a` |
| `fix/ci-bridge-persistent-theme` | `2fe01c2f625ddafc4a5e0066eaefa1ab6943298a` |
| `fix/relay-build-diagnostic-codes` | `da901463a562c3eac154d232526c270888066cee` |
| `work/ci-bridge-acceptance-polish` | `00aef14ca0ac3e8e22b0bb3fc51ba244809a85ba` |
| `work/ci-bridge-deploy-receipts` | `abcf859d39ef742d0ac2ce09da772a76b86196bd` |
| `work/ci-bridge-fast-dashboard-connect` | `fb2e4b64e0fa791f61e6089dc83707a7b8b7a4f3` |
| `work/ci-bridge-interactive-diagnostics` | `7e36915b5c3de757584b80be3e1e84f2349f1dfa` |
| `work/ci-bridge-mcp-detail-scroll` | `0a3db5b0d9f584dd119ea28a5cf77e8b2afb78a9` |
| `work/ci-bridge-mcp-rendered-scroll` | `16d76423c3e085f2d17bb664fba457ef87a08b50` |
| `work/ci-bridge-mode-panel` | `ed4df985d725ab43ca6fba244a7f060ae10684e9` |
| `work/ci-bridge-partial-run-details` | `cb10c27859f3dbce06630c7ce232b2ce6ad15898` |
| `work/ci-bridge-pipeline-error-observation` | `b9858e19f27260ad0e9bc34da89f591179b62d13` |
| `work/ci-bridge-pipeline-observation-ui` | `c5cc361c7b6a772d46d0337bfd4d1800ce1a5b71` |
| `work/ci-bridge-private-request-inbox` | `719a10286f6d7446cf589bdf056c6cf66f855954` |
| `work/ci-bridge-public-beta` | `5d22a0b5b4a41e9cf08bb308e08feab4001b8b51` |
| `work/ci-bridge-step-labels` | `10f399664099e624fd7ba11fdc23937aba631d4f` |
| `work/ci-bridge-terminal-phase-guard` | `b9da73a314b45ef43319fc1972d2454dcbce70cf` |
| `work/ci-bridge-verified-job-execution` | `b52c8532de9d01249ddd03c3e3282f757eb90a33` |
| `work/ci-bridge-verified-partial-workflows` | `41701bd892fa3634a93bc54b36dc9fb15c59a689` |
| `work/cibridge-configured-relay` | `c58b4f3f7f3c3925f3806217ad73da0f912f1d7f` |
| `work/cibridge-multiproject-relay` | `08d9012c5f786f3a03f9582110e415fdfbb5a71c` |
| `work/cibridge-public-auth-audit` | `8bffd2f6846a4cd98ffdb26134f2f8b4a5f8800d` |
| `work/cibridge-public-direct-circleci` | `6ba2824813ca5abee6105a178a3d99c3ef8df32a` |
| `work/cibridge-public-existing-key-import` | `7310987407ad9c4d8840bf4a32556600dab7a251` |
| `work/cibridge-public-existing-tokens` | `eafd7efb42b9ba3b71741740b2bc3f9523f5faee` |
| `work/cibridge-public-independent-login` | `0ebf6767dd4a91b628b44f994bcb9537cd61620b` |
| `work/cibridge-public-key-copy` | `dea0beb0e65429e9669d959d45aff2a5d7e273c5` |
| `work/cibridge-public-key-generator` | `692962c6372d0092294af162fc16c0544d00b6e1` |
| `work/cibridge-public-key-management` | `1791f85921cca864f75cd5c4b6a2d47007f41941` |
| `work/cibridge-public-manual-restore` | `ffef219879ed452f2feae48ab8ad4e9c31937828` |
| `work/cibridge-public-mcp-manual` | `48d21c8757365c77fcf22e6cfa1d843a2d4b681b` |
| `work/cibridge-public-nav-placement` | `01e7b120ff359ec7f55f81ad4887cafae5445b95` |
| `work/cibridge-public-navigation` | `4d84e82648f9b1d7e3826edc9c059c813fcb3886` |
| `work/cibridge-public-recovery` | `ef95aff272d65ab1c2a69b81504f42885f9a4350` |
| `work/cibridge-public-save-confirmation` | `0f47061f3743250f94f4f28996d958255a399c5f` |
| `work/cibridge-public-sessions` | `7310987407ad9c4d8840bf4a32556600dab7a251` |
| `work/cibridge-public-single-token` | `79d218e72db11c13d510a0352bd2645fe8f480a0` |

### Temporarily keep two deployment-related refs

- `deploy/cibridge-pilot-verified`
- `work/cibridge-setup-wizard`

Both heads are already ancestors of development; remove them after confirming external branch migration and preserving the live deployment. Final count: 7 permanent refs. Current count: 51 until actual deletion. Only seven permanent refs must remain; do not create more.

## 29 November — post-cleanup inventory and 1.0.0 checkpoint (supersedes the 51-ref snapshot above)

10 branches remain, 41 historical refs removed by owner; no new branches created. Keep the 7 permanent refs: main, ci-bridge, ci-bridge-dev, ci-bridge-experimental, file-bridge, feature/znect-screen-bridge-foundation, catalog/znect-forge. Three extras remain:

| Ref | SHA | Unique commits vs develop | Decision |
|---|---|---|---|
| work/ci-bridge-pipeline-observation-ui | c5cc361c7b6a772d46d0337bfd4d1800ce1a5b71 | 0 | Remove after external build binding check |
| deploy/cibridge-pilot-verified | 9b9f7e021e2612d5f4f9ad16d397c96ad17bb14c | 0 | Hold until Cloudflare pilot branch mapping migrated |
| work/cibridge-setup-wizard | 9b9f7e021e2612d5f4f9ad16d397c96ad17bb14c | 0 | Same head as pilot; hold until external mapping checked |

No open PRs at audit. Other product branches untouched. File Bridge has Android source/Gradle but no plugin.json at the catalog path; Screen Bridge prototype is documentation only; Forge catalog remains an unsigned empty template. Historical CI Bridge stub docs inherited in these other branches are not canonical sources and not modified in this CI Bridge task.

Development ace652a698ffad87d59dc96c74a166caabac2373 — [exact CI 46261338671](https://github.com/Znect-god/znect-all-plugins/actions/runs/46261338671) completed success, 4/4 jobs, 503/503 core Vitest, zero reported npm vulnerabilities, public HTTPS Chromium and native clipboard, isolated SQLite sessions, independent Standard/MCP and source/package checks. Initial 20e7051 failed 3 clipboard mock tests; fixed in 49bb8a2, then reconciled theme storage edge cases in final candidate. Experimental 946b230b2a9fa531a84f29ef30ad0d8d9110fa4f is synchronized with verified development except history index; all archival parents retained. Independent CI on the newly synchronized experiment is not yet asserted.

Implemented public checkboxes/bulk add, optional Pipelines link and name filter, duplicate/capacity guard, unresolved identity disabled, manual GitHub URL completion, stale discovery invalidation and allowlisted localized provider errors. Guide and branch policy updated. The existing independent login modes and configured relay architecture supersede old alternative branches. Historical support, legal and packaging changes reviewed at feature level; approved ZBL retained and notice tamper checks passed. Do not copy obsolete alternatives wholesale. Exhaustive line-by-line functional equivalence and final rights review are not asserted.

Release artifacts (CI-reported digest, not independently downloaded/rehashed):
- [znect-ci-bridge-source-candidate-ace652a698ffad87d59dc96c74a166caabac2373](https://github.com/Znect-god/znect-all-plugins/actions/runs/46261338671/artifacts/15310511437) — sha256:43fd63b49b6f018e164e9f72fa022dd782641943ba2484793ce784b0022547fa
- [znect-ci-bridge-public-candidate-ace652a698ffad87d59dc96c74a166caabac2373](https://github.com/Znect-god/znect-all-plugins/actions/runs/46261338671/artifacts/15309803908) — sha256:f14d83ed6114789d810434f7da7fd2fc899700ad08e0eb30aaf820f78ed9f154

Remaining: Cloudflare branch mapping and exact hosted revision; actual CircleCI personal token with own projects; two independent mode logins, physical Android export/clipboard, external compatible MCP, applicable webhook/relay and rollback, privacy/rights and shipped notice review, release/tag. No actual hosted deployment or new CircleCI build performed. Public health fetches through available web tool were inaccessible, not proof of outage. No tag or stable promotion until applicable live gates pass. See issue #40.
