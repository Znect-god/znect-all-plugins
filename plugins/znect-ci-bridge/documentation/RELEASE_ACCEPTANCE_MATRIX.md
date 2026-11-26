# Unified CI Bridge — acceptance matrix
Engineering candidate baseline c75cd048d14888c5049aaf84c78471d938b4920c: [run 45604285441](https://github.com/Znect-god/znect-all-plugins/actions/runs/45604285441), 339 core/legacy, 266 Standard, 11 MCP tests passed, zero reported dependency vulnerabilities, separate SBOMs, Worker dry-run. This is not release certification. Later changes require their own exact-SHA check.
 
| Gate | Evidence / status |
| --- | --- |
| Product version parity, independent dependency locks, staging SHA256SUMS | Engineering tests passed |
| Read-only provider scope, negative inputs, partial results, redaction and 429 | Engineering mocks passed |
| STDIO/loopback HTTP/HTTPS with mock IdP, authenticated identity | Engineering process/TLS tests passed |
| UI event logic, scope switch, reviewed export, preferences | VM tests passed; real browser/device pending |
| Standard actual deployment SHA/registry/bindings | Pending operator-approved preview and authoritative metadata |
| Live CircleCI reads including run/workflow/job/log/test/artifact | Pending approved credentials and explicit selection; use extended operator probe |
| Real signed webhook, deduplication, retained history | Pending operator approval, no synthetic production events |
| MCP real public TLS + IdP/client registration/revocation | Pending host/IdP selection and end-to-end client tests |
| ChatGPT account eligibility and linking | Pending actual account verification; no guarantee |
| Android rendering/touch/export/attachment/accessibility | Pending device acceptance |
| License, release version/tag and publication | Pending explicit decision; no release yet |
 
Do not mark 1.0 complete based on mocked provider tests. One product release manifest lists availability of each mode; do not claim unsupported live scenarios. No deployment or CircleCI mutation. See STANDARD_RUNTIME_ACCEPTANCE.md, MCP_REMOTE_ACCEPTANCE.md and UI_ACCEPTANCE.md.

Stage 8: unified source candidate archive is prepared only after all existing engineering jobs succeed; CI retention is not public release. Verify inventory/checksums and exact source SHA; authenticity and live status remain separate. START_HERE.md and RECOVERY_AND_ROLLBACK.md are included. License undecided.

## Latest engineering baseline (2026-11-26)
Exact source a95320aac07a25573ccfe6c82947eaeda72fffd6: [GitHub Actions run 45755562200](https://github.com/Znect-god/znect-all-plugins/actions/runs/45755562200), all four jobs success: core TypeScript/tests/audit/Worker dry-run, independent MCP (previous TS2307 resolved), independent Standard, unified verified source candidate (not a release). This supersedes the older engineering baseline only. New diagnostic working branch is not covered by that CI run; 40 scheduler/relay test bodies passed via isolated mock JS harness on 9c13dd9, native exact-SHA CI remains pending. Live private metadata receipt transfer is observed; real source access, successful APK, full production parity, MCP external linking, Android acceptance and release still unverified. No production change or new external build was authorized in this continuation.
