# Consolidation checkpoint — 2026-11-29

Permanent CI Bridge refs:
- `ci-bridge` — previous baseline 0.1.0, unchanged (`d954bda55614fbac248ddda3389e2d349cb4d86d`); not asserted to be live production.
- `ci-bridge-dev` — sole 1.0.0 development candidate, `1d2b0538071e824dc689583a4f87f8a1e926caed`, derived from verified source `6ba2824813ca5abee6105a178a3d99c3ef8df32a`; CI branch filters and roadmap updated.
- `ci-bridge-experimental` — current candidate working tree plus [explicit historical reconciliation index](https://github.com/Znect-god/znect-all-plugins/blob/ci-bridge-experimental/plugins/znect-ci-bridge/documentation/history/BRANCH_CONSOLIDATION_2026-11-29.md), commit `9f6b63b525f4255dd7b2b8da44cb240f13dd6df1`. Ten divergent old heads are additional parents; history retention is not functional acceptance. Do not overwrite the canonical auth/relay source with obsolete alternatives.

Other permanent refs: `main`, `file-bridge`, `feature/znect-screen-bridge-foundation`, `catalog/znect-forge`.

Removed from main's working tree: nine stale plugin metadata/legal/doc files. All original bytes remain in the parent commit [historical snapshot](https://github.com/Znect-god/znect-all-plugins/tree/f46a4693d8daea0b1bb3fc6349c2645b35b6b8c0/plugins/znect-ci-bridge). The main workflow is only the manual-run UI entrypoint; actual validation lives in product branches. IP registry remains global and points to canonical docs. No deployment configuration changed.

Deletion is not yet performed; the connector has no ref-delete/rename/tag action. Old branch refs must be checked for open PRs, Cloudflare and CircleCI binding before deletion. In particular retain `deploy/cibridge-pilot-verified` and `work/cibridge-setup-wizard` until pilot bindings and PR #35/#36 are migrated; PR #28/#29/#30/#34/#35/#36 remain review records. All unique histories are now anchored in permanent refs; alternatives still require functional review. Revalidate exact new CI revision and hosted runtime; do not label it stable solely from the old green CI.

[Original audit and old head SHAs](BRANCH_AUDIT_2026-11-29.md).
