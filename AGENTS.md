# Znect maintainer instructions — CI Bridge 2.0

This file is for agents working in the Znect project repository, not the universal product-user guide.

- The only current source and deployment branch is ci-bridge-2.0; path plugins/znect-ci-bridge. Main is a catalog/archive; all five former Cibridge refs, including experimental, are frozen for later safe deletion. Other products and refs are not part of this task.
- Owner decision 07.12.2026: for Znect development, acceptance and deployment verify actual 2.0 identity and authorization; no automatic fallback to 1.0/Public Candidate, no old grants or historical commands. If unavailable, record the blocker. Do not shut down the existing 1.0 service before separately verified safe migration and rollback.
- Start at documentation/ASSISTANT_SESSION_HANDOFF.md, IMPLEMENTATION_ROADMAP.md and RELEASE_ACCEPTANCE_MATRIX.md under the plugin. Read current HEAD and All Information project checkpoint; retain exact source/recipe pin and authorized evidence. No new branches.
- P5: use the guarded isolated 2.0 central reader described in documentation/P5_CENTRAL_RECEIPT_V2.md; do not use the historical 1.0 operator reader for P5. No broad grants, secret disclosure, generic dispatch or release claims from synthetic tests.
- Public README_FOR_AI.md, AUTONOMOUS_CIRCLECI_FOR_AI.md, template README_FOR_AI.md and embedded tutor are canonical universal bilingual user material, never include maintainer-specific branch, infrastructure or routing rules. Keep exact synchronization tests intact.
- [Archive and queue](https://github.com/Znect-god/znect-all-plugins/blob/main/archives/cibridge/README.md) · [All Information](https://github.com/Znect-god/znect-all-information/blob/main/projects/Znect-CI-Bridge.md).
