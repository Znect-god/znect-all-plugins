# Technology origin and licensing audit — 2026-12-05

Checked branch ci-bridge-2.0, immutable pre-change HEAD 90f33bb927d6a849b3054ce71b4b9ccf7d3d3797. The historical internal audit at 9df94ebe2a8361bea3ffc2dc3fdae9d027e9bf08 covered 263 files, 2,060 commit-history entries, 151 official CircleCI MCP upstream blobs and 187 literal-token comparisons: no exact blob or substantial token match in its tested scope. It is not proof of global novelty or legal title. See IP_ORIGIN_AUDIT_2026-12-04.md.

Current Git tree cross-check in this session: complete trees at c83bd9c4937bfa68ecfc02f0bcd4308cb269628a and 90f33bb927d6a849b3054ce71b4b9ccf7d3d3797; 51 source occurrences / 48 distinct files match both pinned and current blobs, 14/14 guide blobs match current catalog, 365 project files in current tree. No source changes among licensed files since pinned snapshot. This verifies identity, not authorship. Did not rerun full historical token scan, inspect every current file, or perform a patent search. Current source audit not a comprehensive third-party legal review.

| IDs | Assessment | Known prior techniques / protected scope |
|---|---|---|
| 001–003 | Specific implementation and integration, not worldwide novelty | CI adapters, token scopes, OAuth/PKCE, encryption, configuration import/export and session expiry preexist; only original project code and concrete architecture within rights held. |
| 004–006 | Specific rule catalog, scope checks, comparison and log projection; not worldwide novelty | Log correlation, fingerprints, delta encoding, streaming and masking preexist; exact rules and implementation only. |
| 007–010 | Specific admission, replay, relay and provider integration; not worldwide novelty | HTTP Range/validators, signed webhooks, CI scheduling, Git, ZIP and API adapters are known. |
| 011 | Specific operator measurement tool | Network timing and telemetry are known. Not runtime feature. |
| 012 | Research | Priority admission and scheduling are established; no integrated product or world-first claim. |
| 013 | Research | Regex prefiltering is established; RE2 FilteredRE2 is an example of a related general technique, not proof of copied source or an identical optimization. Specific delimiter gate and tests only. |
| 014 | Rejected | Historical negative result, not a commercially granted technology. |

External comparison references: https://circleci.com/docs/api/v2/ ; https://datatracker.ietf.org/doc/html/rfc7636 ; https://www.rfc-editor.org/rfc/rfc9110.html ; https://circleci.com/docs/guides/server/integration/outbound-webhooks/ ; https://opentelemetry.io/docs/specs/otel/logs/ ; https://github.com/google/re2/blob/main/re2/filtered_re2.h . Legal context: https://eur-lex.europa.eu/eli/dir/2009/24/oj/eng (Art. 1), https://www.copyright.gov/newsnet/2025/1060.html (human authorship and AI assistance), https://opensource.org/osd (source-available distinction). These are illustrative sources, not comprehensive dated prior-art or patent clearance.

Decision: retain original contribution attribution for the 11 implemented mechanisms, 2 research entries; no patent/absolute originality assertion, no new grant for rejected entry. Prior grants unchanged. New prospective ZTAL-1.1 75% condition only for new expressly catalogued materials; legal interpretation and enforceability require counsel, title and human contribution verification. Existing exact materials remain under ZTAL-1.0. Public contact https://github.com/Znect-god/znect-all-plugins/issues/41. Product license register moved, no runtime changes or deployment. Full independent rights/title review, pre-Git provenance, exhaustive similarity/patent search, exact updated package checks and CI acceptance remain open. No release approval.
