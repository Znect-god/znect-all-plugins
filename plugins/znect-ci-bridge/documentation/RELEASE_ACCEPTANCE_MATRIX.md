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
| License, release version/tag and publication | ZBL-1.0 non-commercial beta terms approved by maintainer; rights verification, dependency compliance, package license inclusion, final version/tag and publication pending |
 
Do not mark 1.0 complete based on mocked provider tests. One product release manifest lists availability of each mode; do not claim unsupported live scenarios. No deployment or CircleCI mutation. See STANDARD_RUNTIME_ACCEPTANCE.md, MCP_REMOTE_ACCEPTANCE.md and UI_ACCEPTANCE.md.

Stage 8: unified source candidate archive is prepared only after all existing engineering jobs succeed; CI retention is not public release. Verify inventory/checksums and exact source SHA; authenticity and live status remain separate. START_HERE.md and RECOVERY_AND_ROLLBACK.md are included. ZBL-1.0 non-commercial beta terms approved by maintainer; distribution remains gated by rights verification, dependency compliance and license/notice inclusion.

## Latest engineering baseline (2026-11-26)
Exact source a95320aac07a25573ccfe6c82947eaeda72fffd6: [GitHub Actions run 45755562200](https://github.com/Znect-god/znect-all-plugins/actions/runs/45755562200), all four jobs success: core TypeScript/tests/audit/Worker dry-run, independent MCP (previous TS2307 resolved), independent Standard, unified verified source candidate (not a release). This supersedes the older engineering baseline only. New diagnostic working branch is not covered by that CI run; 40 scheduler/relay test bodies passed via isolated mock JS harness on 9c13dd9, native exact-SHA CI remains pending. Live private metadata receipt transfer is observed; real source access, successful APK, full production parity, MCP external linking, Android acceptance and release still unverified. No production change or new external build was authorized in this continuation.

## Current practical acceptance — 2026-11-26

Production source 7b13877b0ebcc1b3cd0a31196dd47803578fa2a4, engineering [run 45833217438](https://github.com/Znect-god/znect-all-plugins/actions/runs/45833217438): four jobs successful (core/legacy, independent Standard, independent MCP, unified source candidate); Cloudflare production deployment version d74fecbd-fc5a-445e-b46b-b215971403b6. The older matrix above is historical; current acceptance is below.

| Gate | Current evidence |
| --- | --- |
| Combined Worker Standard and browser MCP console | Owner's Android screenshots and JSON establish scoped run/workflow/job listing in both modes; pagination remains partial on missing_cursor. |
| Granular CircleCI logs | Owner verified stdout for a successful relay probe, and stderr exit 128 plus stdout Repository not found for the failed Forge source-fetch job. No claim that all executions or all artifact types were accepted live. |
| GitHub push integration and source access (Znect Build, separate product) | Successful context write probe and authenticated private source read; real owner-authorized [workflow](https://app.circleci.com/workflow/0d6f8d02-f7f7-41ff-b93f-3495a287c2d3) at recipe SHA 0cf5a00e3e835fca7686de65c4201a16d1cc15bd: validation, unique claim, fetch passed; APK job failed. Claim marker verified in private ci-reports. Pipeline ID b4b35db1-74b5-4e0c-a648-af7ff7663c66. Bridge itself remains read-only. |
| Automatic diagnosis | Candidate adds explicit mode=observed to diagnostics route and both MCP servers, browser MCP diagnosis and reviewed Standard detailed export. Strict default and internal relay remain unchanged. Missing cursor can yield individually verified observations, unknown totals, incomplete=true, provenance unavailable; only independently verified execution indices can recover missing singleton indices. No new build. Exact-head tests and live acceptance pending. |
| Complete workflow enumeration and strict relay | Still blocked by upstream missing_cursor; never claim full coverage from observed results. |
| External AI MCP authentication | Browser MCP console is not an external AI client. Need actual supported account/client, selected compatible IdP, HTTPS host and authorization/revocation tests; no new purchases or deployment authorized. |
| Separate Standard/MCP deployment and data migration | Independently packaged/engineering tested; live standalone deployments and migration unverified. |
| Android UI / signed webhook / test and artifact reads | Some phone interactions accepted; comprehensive device/accessibility, real signed webhooks and live test/artifact cases remain pending. Earlier isolated browser fixture is not a verified physical-device end-to-end test. |
| Release | 0.1.0 engineering candidate; non-commercial beta terms approved; rights and packaging acceptance, final version/tag and publication remain pending. |

Acceptance of the new observed mode requires native exact-head CI and preview, then production metadata and actual diagnosis of the existing failed Forge pipeline (no rerun). A successful partial diagnosis is not a successful APK or strict/provenance acceptance.

## 27.11 — configured relay candidate
New host-configured mode replaces project-specific route extensions. Generic third-party fixtures passed 11/11 in isolated V8; native runtime, preview and live private report remain pending. See CONFIGURED_RELAY.md. The previous PR #31 must not be merged as the universal implementation. License and packaging fixes selected from PR #29 were carried into this candidate, still require exact-SHA engineering and rights acceptance. No 1.0 release or production deployment claimed.

## 27.11 — native scalability, browser and license evidence
Head 18d38ae815203b521a6a019c03352390809a8035, tested merge 54c3afe0c8a5446314b6c18c717992beb5fb84bc: [run 45947437560](https://github.com/Znect-god/znect-all-plugins/actions/runs/45947437560), five jobs passed, core 383 + 58 relay, independent Standard 305 + 58, MCP 11. Both workerd editions register 200 configured projects with two exercised export routes; both Chromium suites pass 30 layout/language/theme cases, log rendering, scope clear and no stored token. Not a real Android device or external provider test. Source candidate artifact 15175043894 (116 files). Original installed license evidence: combined 159 installed / 145 notice files / 23 review items (15175276756), Standard 78 / 67 / 18 (15174899288), MCP 14 / 13 / 1 (15175765386). Counts overlap across editions; no bundled inventory or legal compliance claim. Real immutable 0f2efd1 Preview HTTP 200, production 200, unauthenticated 401; missing dedicated Preview token and registry empty. No hosted Cron verification or production update. New topology test covers shared central CI plus direct repositories; validate the next head before merge.

## 27.11 — current candidate acceptance checkpoint

Runtime head `3704b332551687ec5b0f4834ce8929602876e5d7`, tested PR merge `2cb80b7746b7552cedce2ece8daa9b4105ebc377`, [native run 45957244163](https://github.com/Znect-god/znect-all-plugins/actions/runs/45957244163): all five jobs passed. This supersedes older engineering baselines above, not their distinct historical live observations.

| Gate | Status and next action |
| --- | --- |
| Core, independent Standard, independent MCP | PASS — 393 + 62, 315 + 62, 11 respectively. Counts overlap; do not sum as unique tests. |
| Partial diagnosis and provider throttle | PASS in fixtures — preserve unknown totals on missing_cursor, verified ownership, 429/Retry-After for workflow/job detail, logs, tests and artifacts; no raw provider error body. |
| Dependency audit | PASS — npm audit reported zero vulnerabilities; not legal clearance or proof of absence of all vulnerabilities. |
| Source package and bundle metadata | PASS in CI — source candidate artifact 15179665845; combined bundle evidence 15179017719, Standard 15178603958, license evidence 15179007593 / 15178778405 / 15178499370. Exact current artifacts have not been independently rehashed. |
| Existing Production | Prior owner-provided authenticated run details demonstrate read access and partial enumeration; not evidence for the new candidate. Public health in current CI: HTTP 200, one registered project. Do not repeat old version testing. |
| Candidate hosted acceptance | BLOCKED — current CI checks older immutable Preview 0f2efd1 (HTTP 200, zero projects, unauthenticated 401; missing dedicated Actions token). Exact new deployment and authenticated read are not proven by a green engineering job. Do not reset or copy existing Production credentials. |
| Live private relay / Cron / rollback | OPEN — verify in approved isolated staging, with scoped provider reads and private destination; never write a synthetic Production event or trigger an external CI build to prove the bridge. |
| Remote external MCP, Android device, rights / notices | OPEN — prior fixture/browser/installed and bundled evidence is not final device, client or legal acceptance. |

Release sequence: confirm exact approved candidate deployment and scoped existing-run diagnostics; verify private relay separately before enabling it; record rollback evidence and rights/package approval; only then authorize migration/release. Preserve existing registry, access credentials, event storage, rate-limit namespace and legacy relay state. No production modification, new CI build, merge or tag in this checkpoint. Documentation-only commits after the cited runtime head require fresh package verification before publication.


## 27.11 — pilot wizard and beginner instructions

- Exact engineering revision [05435f0](https://github.com/Znect-god/znect-all-plugins/commit/05435f024fcd10ef1beb58b4c0d1f1bd79aa0c9d), [CI 525](https://github.com/Znect-god/znect-all-plugins/actions/runs/46052383945): success; verified deploy branch points to that revision at observation. Cloudflare deployment identity is not yet independently verified.
- Operator Android observation: selected znect-build and received scoped run metadata (not_run, ended) with missing_cursor and unknown workflow total, no reported pipeline errors. This establishes access in the tested case, not complete workflow enumeration. Do not equate no reported errors with a successful build.
- Beginner RU/EN instructions include CircleCI token creation, separate web/MCP credentials, configuration saving and manual JSON versus direct AI access. Direct external ChatGPT OAuth still requires a compatible IdP, account and real authorization/revocation acceptance.
- This follow-up adds localized missing-cursor explanation and tests for managed save/reconnect, stale revision, token replacement and failed verification preserving existing state, using simulated storage/provider. Exact-revision CI and physical-device save/reconnect remain pending. No new CircleCI build or production mutation.
- Public Beta is a proposed label, not a released product. Before distributing, verify rights and package notices; users need their own trusted instance. Do not share the private pilot as a multi-tenant service or claim direct external AI support that has not passed live acceptance.

## 29.11 — actual development acceptance checkpoint

Canonical source `49bb8a2d70c67212d0c0e6a78f47feaf224dfc0c`: [run 46260944625](https://github.com/Znect-god/znect-all-plugins/actions/runs/46260944625) 4/4 success. Core 502/502 Vitest (26 public sessions included), 63 relay and 5 pilot gate tests. Public HTTPS Chromium: clipboard integrity, generation/import, saved Web/MCP connections, recovery, navigation, project checkbox selection and explicit bulk add, safe discovery errors and stale token clearing. Local workerd: two SQLite isolated sessions with overlapping project IDs, scoped reads, revocation and foreign origin denial. Dependency audit reported zero vulnerabilities. Public source template and unified independent packages verified by CI. Source package integrity is not publisher authenticity or live acceptance. No external provider call or physical Android device was involved in the new browser fixtures.

| Release gate | State |
|---|---|
| Current native source and local/browser fixtures | PASS at cited SHA; revalidate new exact SHA after changes |
| Actual Cloudflare production/pilot/public deployment metadata and branch bindings | Pending authorized Cloudflare access; direct public health reads could not be verified in this session |
| Actual CircleCI project discovery and independent login | Pending hosted acceptance using own credentials in browser, never chat |
| External MCP/ChatGPT direct connection | Pending compatible client verification; public OAuth explicitly unavailable |
| Physical Android, file selection and export | Pending physical device |
| Rights and shipped notices, operational privacy, release tag | Pending approval and exact release artifacts |

Do not promote stable until the applicable gates pass. No deployment, token rotation, or new CircleCI builds performed.

## 30 November 2026 — hosted acceptance checkpoint (supersedes older readiness notes)

- Current deployed candidate source: `f4c5af29b3acff735896c6674560b8fecb4126d1`; Cloudflare version `fc84c646-4972-4918-a2dd-73dd872a0a2a`; URL https://znect-ci-bridge-public-candidate.znect699.workers.dev/. Development remains `ci-bridge-dev`; stable `ci-bridge` and original/pilot Workers were not changed.
- GitHub reauthorization of CircleCI restored project visibility without PAT rotation or an authorization bypass. Actual hosted run [46306908515](https://github.com/Znect-god/znect-all-plugins/actions/runs/46306908515) passed 20/20; guidance-only deployment [46307160950](https://github.com/Znect-god/znect-all-plugins/actions/runs/46307160950) followed. The original cause of the GitHub access interruption is not independently established.
- [Engineering 46313167785](https://github.com/Znect-god/znect-all-plugins/actions/runs/46313167785): 4/4 jobs, 574/574 Vitest across 47 files, separate and combined packages, TypeScript, dependency audit (zero reported vulnerabilities), local Chromium HTTPS and clipboard, two bundled Workers/service binding, SQLite restart, session/key revocation and isolation. Browser fixtures are not a physical Android or external ChatGPT connector test.
- [Deployment 46313381526](https://github.com/Znect-god/znect-all-plugins/actions/runs/46313381526): version upload preserved binding fingerprints; the immediate post-activation health check failed, but the always-run health step and subsequent independent authenticated acceptance observed the intended active source and healthy legacy binding. Do not retry activation blindly or report the original deployment job as green.
- [Live 46313492965](https://github.com/Znect-god/znect-all-plugins/actions/runs/46313492965): 20/20 auth checks, all temporary test keys removed, direct Web/MCP four sampled jobs: three verified empty artifact collections and one collection of three artifacts; one nonempty text artifact returned identical 41 characters through both modes, no presigned URL exposed. Initial job-scoped Circle-Token is sent only to the exact approved output endpoint, not across redirects.
- [Final isolated-session audit 46313772503](https://github.com/Znect-god/znect-all-plugins/actions/runs/46313772503): 17/17 checks; 30 matching run IDs/statuses, browser/external MCP identity, failed/successful run details, observed diagnostics, 1904-character matching log, empty test results response, 3 empty and 1 nonempty artifact list, identical text download, anonymous/wrong-mode and cross-scope denial, unsafe artifact path denial, summary and diagnostic JSON export, temporary session deletion confirmed. No checked credential values were present in responses/exports. No new CircleCI pipelines triggered.
- Remaining limitations: actual workflow pages in both API versions lack a terminal cursor; v3 returns HTTP 200 with limit 20 or no limit (earlier probe with limit 50 returned 400). Observed diagnostics must remain explicitly incomplete; strict enumeration is not proven. The original Worker still returns HTTP 503 through legacy Web delegation on the tested empty artifact collection; current candidate with direct or newly generated session keys succeeds. Never silently transfer legacy credentials or update the original Worker without a separately verified scoped deployment plan. Actual nonempty structured test records, full physical Android file/clipboard round trip, independent security review, real external ChatGPT client connection and applicable release gates remain unverified.
- Status: hosted functional release candidate, not stable 1.0.0. No new branches, release tag or stable promotion. Operator harness changes on development do not imply a new runtime revision.
