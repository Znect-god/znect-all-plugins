# Security review notes

> **2026-11-25 — historical / subordinate to current dual-edition plan.** For current scope, build and acceptance see [architecture](DUAL_EDITION_ARCHITECTURE.md), [setup](DUAL_EDITION_SETUP.md) and [roadmap](IMPLEMENTATION_ROADMAP.md). Legacy MCP Worker and old CI policy described below are historical; Standard has no MCP, standalone MCP has no Cloudflare requirement. Existing evidence applies only to its stated source revision; do not infer current runtime readiness.

> **Current channel boundary (2026-11-18):** ChatGPT-facing access uses the private authenticated Browser JSON API; the dashboard's bounded JSON download is an explicit manual fallback handoff. MCP is legacy optional functionality, not the ChatGPT channel. CircleCI is the CI execution platform and observed provider; CI Bridge reads CircleCI only. Znect Build is the development and central recipe repository, and its `.circleci/config.yml` executes validation. GitHub Actions is not used as an executor. No repository-local CI executor or Android exporter is present in all-plugins. The MCP-specific findings below apply only to the legacy optional surface; they do not make MCP a requirement.

**Review date:** 2026-11-18  
**Scope:** source-level review of the prototype Worker and its security helpers  
**Result:** targeted hardening applied; not a complete security audit


**Review date:** 2026-11-18  
**Scope:** source-level review of the prototype Worker and its security helpers  
**Result:** targeted hardening applied; not a complete security audit


**Canonical source status (2026-11-18):** the single permanent development branch is `ci-bridge` in `Znect-god/znect-all-plugins`. The ten obsolete CI Bridge branches have been removed. `main` remains unchanged. The latest source-audit corrections add an event-store response-envelope allowlist and a regression test; these changes have not yet been executed by the test suite.
## Findings and decisions

### Artifact host allowlist was broader than necessary — addressed

The original rule accepted every hostname ending in `.amazonaws.com`. CircleCI documentation describes non-HTML artifacts as redirects to S3, while HTML/XHTML artifacts use project-specific `*.circle-artifacts.com` subdomains.

The allowlist now accepts:
- project-specific subdomains of `circle-artifacts.com`;
- S3-style AWS endpoints, including regional S3 endpoints.

The fixed-origin CircleCI HTTP client was also isolated and given mocked tests for path confinement, authentication errors, sanitized upstream failures, and bounded JSON parsing.

It no longer accepts unrelated AWS service hosts such as `ec2.amazonaws.com` or arbitrary `attacker.amazonaws.com` hosts. Regression tests cover both accepted S3 patterns and rejected unrelated AWS hosts.

Reference: https://circleci.com/docs/guides/security/security/

### Failed authentication attempts are rate-limited — partially addressed

Failed Bearer authentication on both MCP and browser API routes now consumes a separate Cloudflare rate-limit bucket keyed by a SHA-256 digest of the Cloudflare-provided client-IP header. The raw address is not used as the limiter key. The configured threshold is 60 requests per 60 seconds per Cloudflare location, matching the existing binding.

This mitigates repeated token guesses from one address, but Cloudflare's built-in limiter is approximate and location-local. Clients behind a shared NAT also share a bucket, and distributed attempts can use multiple locations or addresses. A dedicated Cloudflare WAF/rate-limiting rule with monitoring remains a useful additional edge control.

### Browser dashboard DOM and credential handling — addressed

The dashboard renders CircleCI-controlled values through `textContent` and DOM node creation; no HTML injection sinks are used. The Web token remains in tab memory only, is cleared on disconnect or failed authentication, and is never placed in browser storage or the URL. Dashboard API requests now omit ambient cookies, reject redirects, suppress referrers, and use `cache: no-store`. Static regression tests cover these properties.

### Browser API error responses redact configured credentials — addressed

The browser JSON API now applies configured-secret redaction to upstream exception messages before returning an HTTP 502 response. A regression test injects all three configured credentials into a synthetic transport error and verifies that none is returned.

### Automatic diagnostic output remains valid JSON when bounded — addressed

The `diagnose_run` response now shortens the largest string fields when its 120,000-character response budget is exceeded, records `response_truncated: true`, and preserves valid JSON instead of cutting the serialized document mid-token. A regression test parses an oversized diagnostic response and checks the budget and truncation flag.

### Log redaction remains best-effort — open

Configured Worker secrets and common credential patterns are redacted, but custom formats, encoded values, split secrets, binary content, and unknown upstream credentials may evade detection. Treat returned logs as sensitive. Never claim that redaction guarantees secrets cannot appear.

### CircleCI API v3 integration — implemented, live verification open

The read-only v3 adapter is the primary CircleCI provider path. It is exposed through the authenticated Browser JSON API and optional MCP compatibility tools for project resolution, recent runs, run/workflow/job details, step stdout/stderr, structured test results, artifact metadata/downloads, and bounded diagnostics. A small legacy v1.1 compatibility surface remains separate and GET-only; build numbers must never be treated as API v3 UUIDs or silently translated. The configured CircleCI token has not yet been verified against the current live v3 project endpoint, and the documented Forge failure has not yet been re-diagnosed through the Bridge.

### MCP Origin validation — addressed by the transport wrapper

The Worker delegates Streamable HTTP handling to Cloudflare Agents SDK v2 `createMcpHandler`. The SDK validates every present `Origin` header, rejects malformed and opaque origins, and applies its default hostname allowlist. Regression tests verify rejection of an untrusted web origin, `null`, and a `file:` origin with HTTP 403. Requests from non-browser MCP clients without an Origin header remain supported. This control is distinct from CORS; `corsOptions: false` disables CORS handling but does not opt out of the SDK's Origin validation.

Reference: https://developers.cloudflare.com/agents/model-context-protocol/protocol/transport/

### Other controls reviewed

- CircleCI API calls are GET-only, use a fixed project path, have a 15-second timeout, normalize network/TLS failures without reflecting runtime details, parse Retry-After hints, and have a streaming JSON body ceiling.
- Nested MCP and browser run inspection use explicit workflow/job budgets designed to remain below Cloudflare Workers Free's 50-subrequest invocation limit. Legacy log retrieval is capped at 10 actions, accounting for up to three artifact redirects per action.
- MCP and browser authentication are checked before dispatch; authenticated traffic uses per-token digest keys, while failed attempts use a separate per-client-IP digest key.
- Artifact redirects are manual, revalidated at every hop, limited to three hops, and use HTTPS/default-port checks.
- Log streams and final output have byte/character budgets.
- CORS is disabled and caller-supplied artifact URLs are not accepted.
- CI workflow uses read-only repository permissions and performs dry-run validation only.
- Dashboard requests use an explicit Bearer header with `credentials: omit`, `redirect: error`, `referrerPolicy: no-referrer`, and `cache: no-store`; user-controlled and CircleCI-controlled strings are rendered as text nodes.

## Remaining verification

- Mocked CircleCI adapter tests now cover normalized timeout/network failures, numeric and HTTP-date Retry-After values, 401/403/429, malformed/oversized responses, and fixed-origin path validation.
- Verify the artifact URL patterns against actual CircleCI responses without exposing presigned URLs.
- Consider an additional Cloudflare WAF/rate-limiting rule for distributed failed-authentication attempts and monitor shared-NAT effects.
- Review MCP transport behavior and SDK security advisories before production use; Origin validation is covered by mocked Worker regression tests.
- Complete token/project compatibility checks and API v3 parity tests.
- The latest explicitly confirmed Cloudflare Preview deployment remains commit `51ea70791fa1f2862095653dd4ffd6a4664f5d3e`; the current PR head has not been independently deployed to Preview. GitHub Actions success and Wrangler dry-run do not establish a Preview deployment. The Preview also requires its own isolated `CIRCLECI_TOKEN`, `MCP_ACCESS_TOKEN`, and `WEB_ACCESS_TOKEN`; Production secrets are not inherited.
- Confirm that the actual CircleCI account/token can resolve `gh/Znect-god/znect-forge` and read run, job, test, and artifact resources.
- Verify actual production workload patterns against the bounded 40-job per-workflow and diagnostic inspection limits; large runs intentionally return bounded/incomplete diagnostics or a clear collection-limit error. Browser run details now report workflow truncation explicitly, while collections exceeding 40 resources per workflow fail with a clear collection-limit error.
- Perform a separate independent security review before any production deployment.

No deployment or real-secret test was performed during this review. The current source-level review does not establish live CircleCI connectivity.


### Signed CircleCI webhook ingress and durable event inbox — implemented, live verification pending

The feature branch adds `POST /webhooks/circleci` with the following controls:

- Verifies the `circleci-signature` v1 HMAC-SHA256 digest against the exact raw request bytes before JSON parsing.
- Rejects unknown/newer signature versions instead of accepting a v1 downgrade when a higher version is present.
- Requires `application/json`, caps the body at 64 KiB, and rate-limits failed signatures using the existing hashed client-IP limiter.
- Requires the webhook event type header to match the JSON payload type.
- Accepts only workflow/job completion events whose CircleCI project slug is present in the configured Znect project registry; supports the CircleCI GitHub OAuth and API v3 slug spellings when explicitly registered. Registry validation now explicitly accepts both supported `gh/` and `github/` forms; each exact slug must still be uniquely registered.
- Extracts only a small allowlist of fields. It does not store the raw payload, author emails, arbitrary URLs, or webhook signing secret.
- Restricts workflow links to HTTPS `app.circleci.com` URLs.
- Deduplicates by CircleCI event ID in a SQLite-backed Durable Object, retains at most 500 events, and prunes records older than 30 days.
- Exposes the inbox through a read-only MCP tool and the authenticated browser API.

The signing secret must be configured independently as Cloudflare Preview/Production Worker Secret `CIRCLECI_WEBHOOK_SECRET` and as the CircleCI project webhook's Secret token. The Bridge does not create or mutate CircleCI webhook settings; that is a deliberate read-only boundary.

### 2026-11-17 source review — event-store trust boundary hardened

The current isolated engineering branch adds a second validation boundary inside the Durable Object, rather than relying exclusively on the webhook Worker to normalize input:

- Internal append requests require JSON and are streamed with an 8 KiB maximum body size; declared oversize or malformed content lengths are rejected.
- Stored records must have a valid UUID, supported event type, registered-slug syntax, canonical ISO timestamp within the accepted age/future window, and bounded optional fields.
- Workflow URLs are revalidated as HTTPS `app.circleci.com` URLs and numeric fields must be non-negative safe integers.
- An explicit stored-field allowlist rejects unknown properties, including accidental personal-data fields such as `author_email`.
- Browser/MCP event-page readers independently validate registered project ownership, UUID/type/timestamp fields, cursor uniqueness/order, page cursor consistency and empty-page cursor stability.
- Browser/MCP readers also enforce an explicit output-field allowlist, optional string/number bounds and CircleCI-only workflow URLs. Unknown stored properties are rejected rather than serialized, protecting against legacy or corrupted rows that contain unapproved personal data.

Focused regression tests have been authored for these cases. They have **not** been executed on the current branch head; no typecheck, CI workflow, Preview deployment or live provider verification was performed for these changes. This is source-level hardening only, not a claim of validated or deployed behavior.

### 2026-11-18 source review — slug resolution and workflow URL port consistency

- The registry and webhook path explicitly accept both `gh/` and `github/` CircleCI GitHub slug forms. The API v3 resolver previously accepted only `gh/`, creating a configuration that could validate and receive webhooks but fail its live API project-resolution step. The resolver now accepts both forms and rejects other prefixes before network access.
- Normalized workflow URLs are now restricted to HTTPS `app.circleci.com` on the default HTTPS port. Explicit port 443 is accepted; non-default ports are rejected both before storage and when reading stored events through Browser/MCP.
- Regression tests were added for the alias resolver and the two URL validation boundaries. They have not been executed on the current head. No CI, Preview, deployment or live CircleCI request was performed.

### Remaining webhook/notification verification

- Run the latest typecheck, unit tests, and Wrangler dry-run for the event-inbox branch.
- Confirm the SQLite Durable Object binding/migration deploys to the isolated Cloudflare Preview and the event inbox endpoint works against its real storage.
- Configure the Preview `CIRCLECI_WEBHOOK_SECRET` and register a CircleCI project webhook for `workflow-completed`.
- Verify a real signed event arrives, duplicate delivery is idempotent, and the MCP/browser event cursors return the stored event.
- The inbox is not a push channel into an open ChatGPT conversation. A supported polling/delivery integration is still required before proactive assistant notifications can be claimed.

The event receiver has not been promoted to Production. No webhook secret values or CircleCI credentials are stored in Git.


### 2026-11-14 Preview validation update

The feature-branch head `e15809bce835408e3b93745255c47d8ac3332257` was deployed to an isolated Cloudflare Worker Preview by GitHub Actions run [43566730976](https://github.com/Znect-god/znect-all-plugins/actions/runs/43566730976). The run passed dependency installation, TypeScript/unit checks, Preview deployment, Preview-only installation of `CIRCLECI_WEBHOOK_SECRET`, secret-name diagnostics, and the authenticated read-only smoke test.

The smoke test confirmed live CircleCI API v3 authentication and read access to the fixed Forge project, all 13 MCP tools marked read-only, the authenticated browser event inbox, and the SQLite-backed Durable Object binding. It sent a synthetic event signed with the configured webhook secret, confirmed first delivery acceptance and duplicate suppression, and verified retrieval through both the browser API and MCP `list_recent_events` tool. This verifies the Preview webhook implementation and storage path, but is not evidence that CircleCI itself has been configured to send webhooks.

The earlier pending items concerning Preview deployment, Preview secret installation, and synthetic signed-webhook/storage verification are therefore resolved for this commit. The following remain open:

- Register the real CircleCI project webhook for `workflow-completed` and verify an actual CircleCI-signed delivery and retry.
- Verify broader live CircleCI API v3 run/workflow/job/log/artifact response handling beyond project access.
- Implement a supported polling/delivery path before claiming proactive notifications into an open assistant conversation.
- Complete an independent security review before any Production deployment.

Production was not deployed or modified. PR #5 remains Draft and unmerged. The branch remains separate from `main`.

### Historical Znect Build GitHub Actions read-only adapter — superseded and removed

The following design was an earlier experiment and is not part of the current architecture. It used a fixed GitHub REST origin, workflow/run identity checks and a repository-scoped read-only token. It was superseded when Znect Build moved to CircleCI and the Bridge GitHub Actions adapter, routes, tests and runtime token requirement were removed in implementation roadmap stage 53. Do not restore this adapter or treat GitHub Actions evidence as CI Bridge validation. Current source reads Znect Build through the generic read-only CircleCI API v3 adapter. The old GitHub Actions implementation details are retained here only as historical review context.

## 30 November 2026 — hosted acceptance checkpoint (supersedes older readiness notes)

- Current deployed candidate source: `f4c5af29b3acff735896c6674560b8fecb4126d1`; Cloudflare version `fc84c646-4972-4918-a2dd-73dd872a0a2a`; URL https://znect-ci-bridge-public-candidate.znect699.workers.dev/. Development remains `ci-bridge-dev`; stable `ci-bridge` and original/pilot Workers were not changed.
- GitHub reauthorization of CircleCI restored project visibility without PAT rotation or an authorization bypass. Actual hosted run [46306908515](https://github.com/Znect-god/znect-all-plugins/actions/runs/46306908515) passed 20/20; guidance-only deployment [46307160950](https://github.com/Znect-god/znect-all-plugins/actions/runs/46307160950) followed. The original cause of the GitHub access interruption is not independently established.
- [Engineering 46313167785](https://github.com/Znect-god/znect-all-plugins/actions/runs/46313167785): 4/4 jobs, 574/574 Vitest across 47 files, separate and combined packages, TypeScript, dependency audit (zero reported vulnerabilities), local Chromium HTTPS and clipboard, two bundled Workers/service binding, SQLite restart, session/key revocation and isolation. Browser fixtures are not a physical Android or external ChatGPT connector test.
- [Deployment 46313381526](https://github.com/Znect-god/znect-all-plugins/actions/runs/46313381526): version upload preserved binding fingerprints; the immediate post-activation health check failed, but the always-run health step and subsequent independent authenticated acceptance observed the intended active source and healthy legacy binding. Do not retry activation blindly or report the original deployment job as green.
- [Live 46313492965](https://github.com/Znect-god/znect-all-plugins/actions/runs/46313492965): 20/20 auth checks, all temporary test keys removed, direct Web/MCP four sampled jobs: three verified empty artifact collections and one collection of three artifacts; one nonempty text artifact returned identical 41 characters through both modes, no presigned URL exposed. Initial job-scoped Circle-Token is sent only to the exact approved output endpoint, not across redirects.
- [Final isolated-session audit 46313772503](https://github.com/Znect-god/znect-all-plugins/actions/runs/46313772503): 17/17 checks; 30 matching run IDs/statuses, browser/external MCP identity, failed/successful run details, observed diagnostics, 1904-character matching log, empty test results response, 3 empty and 1 nonempty artifact list, identical text download, anonymous/wrong-mode and cross-scope denial, unsafe artifact path denial, summary and diagnostic JSON export, temporary session deletion confirmed. No checked credential values were present in responses/exports. No new CircleCI pipelines triggered.
- Remaining limitations: actual workflow pages in both API versions lack a terminal cursor; v3 returns HTTP 200 with limit 20 or no limit (earlier probe with limit 50 returned 400). Observed diagnostics must remain explicitly incomplete; strict enumeration is not proven. The original Worker still returns HTTP 503 through legacy Web delegation on the tested empty artifact collection; current candidate with direct or newly generated session keys succeeds. Never silently transfer legacy credentials or update the original Worker without a separately verified scoped deployment plan. Actual nonempty structured test records, full physical Android file/clipboard round trip, independent security review, real external ChatGPT client connection and applicable release gates remain unverified.
- Status: hosted functional release candidate, not stable 1.0.0. No new branches, release tag or stable promotion. Operator harness changes on development do not imply a new runtime revision.

Security review scope: verified artifact job/project/workflow identity, no token forwarding on redirects, bounded exact text retrieval, denial of traversal and out-of-scope reads, known-secret redaction, dependency checks and tested session lifecycle. This is engineering evidence, not an independent penetration-test certification.

## 30 November 2026 — original Worker migration and final functional acceptance

**Current acceptance status:** hosted 1.0.0 candidate, ready for the maintainer's physical-device review; no stable tag or public-release announcement yet. Both runtime services now use the engineering-verified shared source `f4c5af29b3acff735896c6674560b8fecb4126d1` (574/574 Vitest, 47 files, 4/4 engineering jobs, 0 reported dependency vulnerabilities in [46313167785](https://github.com/Znect-god/znect-all-plugins/actions/runs/46313167785)). The isolated-session candidate remains version `fc84c646-4972-4918-a2dd-73dd872a0a2a` at https://znect-ci-bridge-public-candidate.znect699.workers.dev/. Original compatibility Worker is now version `7002604c-3354-435b-b4a7-7700ef69b5c1` at its unchanged address. Pilot unchanged.

- [Baseline 46314826875](https://github.com/Znect-god/znect-all-plugins/actions/runs/46314826875) verified original active version `8b2733d1-f4a7-437b-823a-a599055caaf8`, eight existing secret bindings, original EVENT_STORE namespace, rate limiter, migration v1 and one existing cron. No secret values were read or printed.
- [Upload 46315187549](https://github.com/Znect-god/znect-all-plugins/actions/runs/46315187549) verified preservation of binding fingerprint and source tag. The Version URL returned 404, so production activation was not attempted. Cloudflare documents that Version URLs are unavailable for Workers implementing Durable Objects; see https://developers.cloudflare.com/workers/versions-and-deployments/version-urls/.
- [Migration 46315439510](https://github.com/Znect-god/znect-all-plugins/actions/runs/46315439510) used the documented 0% version override (https://developers.cloudflare.com/workers/versions-and-deployments/version-overrides/), proved that the old artifact request failed before the update and the pinned new version succeeded. After activation both direct original reads and candidate legacy-delegated reads passed: 30 matching runs, three confirmed empty artifact lists and one nonempty list, matching nonempty text artifact content, 1904-character matching logs, and a valid assistant report. No new namespace, migration, cron, route, key rotation or CircleCI pipeline. The previous version remains the rollback target; one-time mutation route is retired after successful migration.
- [Post-migration acceptance 46315679196](https://github.com/Znect-god/znect-all-plugins/actions/runs/46315679196) passed 20/20 live auth and 17/17 isolated-session diagnostics/security checks; temporary credentials and sessions deleted and rejection verified. Legacy artifact read explicitly available. Anonymous and wrong-mode credentials denied, cross-scope and unsafe file path denied, response secrets checked, 30 identical Web/MCP run IDs and statuses, matching logs, text artifact, summary/diagnostic export. Original, pilot and public candidate health HTTP 200. No runtime source, public UI or keys changed in final documentation freeze.
- Remaining provider limitation: workflow pagination completeness cannot be proved (missing terminal cursor); observed data is marked incomplete, strict reads intentionally fail closed. Empty test result responses are verified, but a real nonempty test-result fixture and complete workflow pagination remain unverified. Only supported diagnostic text artifacts are retrieved, not arbitrary binaries.
- Release gates still open: maintainer's Android browser/file/clipboard and final visual check; actual target ChatGPT client connection (static Bearer MCP protocol tested, public OAuth unavailable); independent security and rights-holder/license/hosting review. Existing maintainer-approved ZBL-1.0 terms explicitly cover noncommercial **beta** use; do not silently extend them to stable distribution. The operator's approval of a stable version number is not independent legal clearance. Existing scheduled relay configuration retained and fixture-tested; its actual production delivery not newly invoked or certified.
- Stable `ci-bridge` remains `d954bda55614fbac248ddda3389e2d349cb4d86d`; active development `ci-bridge-dev`; no new branches, no deletion, no stable promotion before user acceptance. Preserve the prior stable and all unique work. Source package verification and GitHub-reported artifact checksums are not publisher authenticity or a legal approval.


### 01.12.2026 — dependency audit gate reopened
Engineering smoke [46732709872](https://github.com/Znect-god/znect-all-plugins/actions/runs/46732709872), jobs 142948146996 and 142948147218, failed `npm audit --audit-level=high`: GHSA-37g9-w4hg-h9qr (ws, unbounded automatic pong response memory exhaustion; audit reports affected range 8.0.0–8.22.2), transitive via miniflare/wrangler, three high findings. Separate protected read-only Cibridge control [46732817531](https://github.com/Znect-god/znect-all-plugins/actions/runs/46732817531) succeeded. Audit failure is not proof of exploitability of deployed Worker; investigate runtime vs development reachability, compatible fixed release and both edition lockfiles. Do not `npm audit fix --force` or downgrade Wrangler blindly; no deployment or security acceptance while this gate is open. No source or stable promotion in this documentation note. iCore work continues independently.

### 03.12.2026 — 2.0.0 comprehensive security/acceptance checkpoint

[47077972404](https://github.com/Znect-god/znect-all-plugins/actions/runs/47077972404) passed all four exact engineering jobs for 373fe433. Identified gaps in best-effort log redaction: quoted values with spaces, prefixed credential fields, truncated PEM material and overlapping configured tokens. Hardened the shared redactor for text and structured JSON with targeted negative fixtures; no new dependencies. Redaction remains best effort, not permission to transmit unrestricted logs. Actual hosted release still gated. Prepared fresh original upload-only grant original-2-0-0-upload-20261203, restricted to confirmed old-only lease 9430531f and latest inactive b58f4438, exact CI, immutable source, dry run and binding/routing fingerprint. Old upload grant denied; historical preview lease pinned and not advanced. No activation, traffic change, secret rotation, relay-policy mutation or product dispatch. Exact regression of this revision required before upload. Existing live 1.0.0 remains active.

### 03.12.2026 — verified security build and inactive 2.0.0 upload

[47078888418](https://github.com/Znect-god/znect-all-plugins/actions/runs/47078888418) 4/4 PASS, 590/590 Vitest, 47 files, dependency audit zero reported, local public HTTPS Chromium/key restore/clipboard/isolation and both independent packages. [47079468374](https://github.com/Znect-god/znect-all-plugins/actions/runs/47079468374) successful upload-only: original version 3bbd88c3-5a65-4339-a6f5-4810a6d6e1d4, source b6990ee0bca46826a2a1dc6eaa1d076055cb562e, previous active 7002604c-3354-435b-b4a7-7700ef69b5c1, deployment 9430531f-fbb5-452e-ae79-a2f76b267265, binding metadata preserved, activated=false, secret values not read, all three health HTTP200. Do not upload again. Fresh preview-only grant original-2-0-0-preview-20261203, exact source/IDs and unchanged runtime, old lease rejected. Candidate traffic must remain 0%; require exact archived-policy digest equality and registered routes, reject mismatch even if reads pass; before restoration require stage identity and exact 100/0 allocation. Recheck old deployment after rollback. Control-only regression required before request. No policy change or product dispatch. Public isolated-session Worker remains 1.0.0; release not accepted.


### 03.12.2026 — единая ветка 2.0 (решение владельца)

[Действующий регламент](BRANCH_POLICY.md) заменяет прежнюю схему stable/develop/experiments. ci-bridge-dev — единственная рабочая ветка 2.0. Все наработки и документы сохраняются здесь; исторические альтернативы сохраняются в Git-истории и архивном индексе, не в отдельных активных реализациях. Старые refs — только для безопасного перехода, удалить после проверки внешних связей и подтверждённого сохранения. Техническое имя пока не меняется: защищённые workflows, Cloudflare и Build используют точную ветку ci-bridge-dev. Не создавать новых веток. Приватные данные остаются в приватном хранилище; не копировать их в публичный репозиторий.

[47080612589](https://github.com/Znect-god/znect-all-plugins/actions/runs/47080612589) завершён SUCCESS: source b6990ee0, inactive 3bbd88c3, 0% preview passed, restored 6ca95d01 old-only, archive_policy_matches=true, 30 runs, 3 fixtures (1 empty, 2 nonempty, 1 downloaded), 4000 log chars, export verified, 3 health HTTP200. Не повторять завершённые проверки или grants. Следующие gates: безопасная migration sender/policy, public Worker 2.0, авторитетная итоговая Build-приёмка и independent release acceptance. Никакой активации, мутации политики, ротации credentials или dispatch этим коммитом.


## 03.12.2026 — окончательная структура Cibridge 2.0

Прямое решение владельца: единственная каноническая ветка `ci-bridge-2.0`, содержащая все исходники, lockfiles, варианты Standard/MCP/Combined/Public, конфигурацию, тесты, аудит безопасности, CI и защищённые инструменты развёртывания, документацию и историю. Историческая точка консолидации `1fe12ca5cafde221b390b6e7255ac5ba0eb4afb9` сохраняется предком. Старые названия в исторических разделах относятся к прежним ревизиям и НЕ являются рабочими маршрутами. В main только общая документация и архивные снимки; не вести вторую разработку. Git не поддерживает вложенные ветки под существующим ref; эксперименты по умолчанию в каталогах этой ветки, дополнительные временные refs только при необходимости и с последующим объединением, без постоянных параллельных реализаций. Секреты и приватные отчёты остаются в защищённых хранилищах.

Перенос workflow/CI gates на точную ветку ci-bridge-2.0, без wildcard и без автоматического deployment: Cloudflare control пропускает создание ветки, требует существующее protected environment znect-cloudflare и явную переменную репозитория ZNECT_CIBRIDGE_CONTROL_BRANCH=ci-bridge-2.0 после проверки/переноса внешних привязок; старый request заменён безопасным inspect-hold. Исторические grants из предыдущих операций не повторять; проверки старых CI SHA принадлежат прежним веткам и не являются новым разрешением. Pilot bootstrap остаётся историческим механизмом, до переноса Cloudflare Git integration не запускать; текущий пилот не изменён. Существующий manifest provenance v1 проверяет исторический source_ref ci-bridge; для новой ветки отдельный проверенный центральный рецепт/receipt обязателен, не расширять доверие автоматически. Build registry identity and candidate policy должны быть согласованы отдельно без выдачи новых прав. Live 1.0.0, проверенный неактивный 2.0.0 b6990ee0, old-only lease 6ca95d01 сохранены; не повторять upload/preview. Новая CI-ревизия требует инженерной проверки. Внешние environment/Cloudflare ветки не подтверждены через доступный интерфейс; это блокер live cutover, а не повод обходить защиту.


### 03.12.2026 — verified branch migration acceptance

Canonical ci-bridge-2.0 exact tested commit e1120d367210aee9ec329ee68f2168dff27b0a2e, tree d7f70bc0e9142fce4f938284591dd5f26fb03547. [47086542346](https://github.com/Znect-god/znect-all-plugins/actions/runs/47086542346) all 4/4 jobs SUCCESS, 590/590 Vitest in 47 files, dependency audit zero reported, Standard/MCP and unified candidate including local Worker/Chromium fixtures. [47086542364](https://github.com/Znect-god/znect-all-plugins/actions/runs/47086542364) cloud control SKIPPED on creation as designed; no cloud mutation. Tree comparison 249→249 files, zero missing; all five old branch tips verified ancestors (ahead=0); main [8879021191bad84c906a2807d1584dd526e10711](https://github.com/Znect-god/znect-all-plugins/commit/8879021191bad84c906a2807d1584dd526e10711) holds three exact historical full trees, documentation index, canonical links and default manual dispatcher. Build registry only Cibridge source_ref migrated [9ec3a9df](https://github.com/Znect-god/znect-build/commit/9ec3a9df3a33f9c9551e5164abed30e18d4166f0), disabled build permissions unchanged, inactive policy candidates aligned [31f2043d](https://github.com/Znect-god/znect-build/commit/31f2043d93865e14364b3e99420358f9d93bea9d), workspace and retirement list [086e7ccf](https://github.com/Znect-god/znect-all-information/commit/086e7ccf25804e6eaf6840868d55d31cbf838d69), AI Core MEM-201. No other product ref or live policy modified.

**Remaining external cutover:** inspect existing GitHub environment znect-cloudflare deployment-branch policies and actual Cloudflare Git/build source bindings for public, original and pilot. The accessible connector cannot read or modify environment policies or delete refs; do not infer absence. Transfer only required branch selection to ci-bridge-2.0, preserve existing secrets and exact permission limits; set repository Actions variable ZNECT_CIBRIDGE_CONTROL_BRANCH=ci-bridge-2.0 only after confirmed protected environment policy. Pilot has separate explicit opt-in ZNECT_CIBRIDGE_PILOT_BRANCH; keep inactive unless independently approved. First new control request read-only and unique, confirm health/identity; do not replay uploaded/previewed 2.0 grants or historic deployment. After verified bindings/ancestry/no open PR, retire ci-bridge, ci-bridge-dev, ci-bridge-experimental, deploy/cibridge-pilot-verified, work/cibridge-setup-wizard via authorized interface. No deletion until external checks. Historical archive trees and receipts remain reachable. Continue exact product policy migration, public Worker 2.0 and authoritative acceptance. Source migration PASS is not stable release; live 1.0.0 remains active. This checkpoint is documentation-only, no new runtime change, no rerun required just to record evidence.


### 03.12.2026 — verified public cloud and cross-version storage acceptance (current)

- Owner configured the existing protected environment and exact branch variable. [47091162721](https://github.com/Znect-god/znect-all-plugins/actions/runs/47091162721) read-only inspect SUCCESS on ci-bridge-2.0. [47091281319](https://github.com/Znect-god/znect-all-plugins/actions/runs/47091281319) upload-only SUCCESS, exact source f0649cb2791872bb20cdce168ba9843c9d2347f0, inactive a4e4a051-7dcc-4f96-b293-37653a337133; bindings metadata preserved. [47088989287](https://github.com/Znect-god/znect-all-plugins/actions/runs/47088989287) exact source engineering 4/4 PASS, 590/590 Vitest, audit zero reported.
- [47091505940](https://github.com/Znect-god/znect-all-plugins/actions/runs/47091505940) public zero-traffic preview PASS: 20/20 live auth checks, four cleanup confirmations, old-only restoration. No promotion.
- [47093389114](https://github.com/Znect-god/znect-all-plugins/actions/runs/47093389114) exact controller 500a9c116db22b5f3485441a9967f1ef6227b4f1, 4/4 engineering PASS, 590/590 Vitest plus five storage-grant/probe cases. [47093942085](https://github.com/Znect-god/znect-all-plugins/actions/runs/47093942085) public storage acceptance SUCCESS, same inactive runtime; old saved Web/MCP and temporary session records read by 2.0 and after rollback; one new 2.0 saved connection read by 1.0; cleanup confirmed 4 removed/0 unconfirmed. storage_compatibility_verified=true (sampled), storage_migration_verified=false (no full migration or comprehensive user data audit). Restored public lease 50ea77ed-b827-479a-97a6-c10881159324 / dbcf1693-628f-4ffd-b8ec-33242fccc2d8, source 16e293eab69e6522392627084ba4090f30ac4dc9. All three health HTTP200. Do not replay upload/preview/storage grants. Original preview PASS remains valid for exact b6990ee0 inactive 3bbd88c3 and old-only lease 6ca95d01. Both production versions remain 1.0.0.
- Private sender inventory b8dacb35618e36d25c151ecba132fe493fd21ced: expired configured/legacy inboxes; four historical explicit configured inbox commits; no dedicated relay producer filenames in four current complete product trees. Forge historical issue-comment collector independent, not configured v2 writer. Existing offline producer CLI requires explicit product and independent provider receipt. External/embedded producer coverage not established. No real request replayed or new product run dispatched. Candidate policy matches all five current Build product registry entries; removing product fields returns exactly archived policy (digest previously checked against live). No shared-main route; API attribution remains unverified. Only approved candidate private blob 4cf462e5e7b4e59ffe935bf572f5a11bea914041 and canonical digest eeaa89b87079678f9597110a320637a3e99717c7407e2aa480010371551f4abc, do not publish private payload.
- Next: version-only policy change through existing protected control, verify exact inactive source and old lease/digest, secure candidate transfer, 0% preview and rollback, actual scheduled delivery for fresh independently verified terminal receipt. Do not use immediate secret put; see https://developers.cloudflare.com/workers/configuration/secrets/. Do not broaden permissions or claim all external senders migrated. Dedicated credential-isolated central Build acceptance, safe promotion with exact receipts and rollback, independent release gates remain. No branch deletion before fully working accepted 2.0; keep experimental. AI Core MEM-201. This is a docs-only checkpoint, not a new tested/uploaded runtime.


### 03.12.2026 — verified product-bound policy preview and recovery (current)

Owner configured the existing protected environment secret; exact controller 155ec55662485a9dae6604b1446d27144696b74e passed [engineering CI 47096189626](https://github.com/Znect-god/znect-all-plugins/actions/runs/47096189626) 4/4, 590/590 Vitest and nine policy-specific Node regression tests. [47097410923](https://github.com/Znect-god/znect-all-plugins/actions/runs/47097410923) SUCCESS: configuration-only inactive original Worker version 3feb6a8f-5d74-4367-b288-700925c59b04, cloned from 3bbd88c3-5a65-4339-a6f5-4810a6d6e1d4, runtime source b6990ee0bca46826a2a1dc6eaa1d076055cb562e. Binding metadata and executable content hash preserved, live lease unchanged. Exact private input digest eeaa89b87079678f9597110a320637a3e99717c7407e2aa480010371551f4abc; no raw policy or secrets logged.

[47097892301](https://github.com/Znect-god/znect-all-plugins/actions/runs/47097892301) 4/4 PASS for 8ad96ad9b59e5bd999aef6d9f150862c207521bb; 590/590 Vitest, three additional policy preview regression cases. [47098438809](https://github.com/Znect-god/znect-all-plugins/actions/runs/47098438809) policy probe PASS: 5 registered / 5 product-bound / 0 shared-main routes, candidate digest matched and negative controls passed, 30 CircleCI runs, 3 fixtures (1 empty, 2 nonempty artifact lists, 1 downloaded), 4000 log chars, export parity; source attribution remains unverified. Overall job failed because restoration returned HTTP400; no activation, no ambiguous retry. [47098988010](https://github.com/Znect-god/znect-all-plugins/actions/runs/47098988010) read-only inspection independently confirmed exact owned stage 6f1d35f2-a6fb-4b3d-94f0-ac988d1033d4, old 100%/candidate 0%, no unknown version, matching binding/code metadata and routing.

[47099648304](https://github.com/Znect-god/znect-all-plugins/actions/runs/47099648304) SUCCESS, recovery controller d696fefea6bb4224e9c2fefabc3f54ddda12fdb5. All 63 control Node tests passed before credentials, including five new recovery tests. Standard restore rejected by Cloudflare error 10220 with sole expected changed ZNECT_RELAY_POLICY; after exact stage/resources reinspection, narrowly scoped documented force=true restore to old version only succeeded. The existing pinned Wrangler 4.160.0 source (packages/wrangler/src/versions/rollback/index.ts) and https://developers.cloudflare.com/api/resources/workers/subresources/scripts/subresources/deployments/methods/create/ document the changed-secret rollback mechanism. No blanket force or arbitrary version/secret; unknown errors, changed lease, extra credentials or ambiguous response stop. Revalidated actual old-only allocation and authenticated Web/MCP before/after, all three health HTTP200. Restored original deployment 68e34662-691a-404d-9ef2-d0d1b71015d9, old version 7002604c-3354-435b-b4a7-7700ef69b5c1, candidate 3feb6a8f inactive; no promotion. Exact controller engineering [47099648395](https://github.com/Znect-god/znect-all-plugins/actions/runs/47099648395) last observed two independent packages passed, core in progress. Prior inspect engineering 47098987926 superseded (unified job cancelled); do not count as complete. No new runtime bundle or additional upload.

**Remaining release gates:** actual scheduled report delivery using fresh independently verified terminal receipt and explicit product/source/recipe pins; external producer migration coverage not established; shared-main API source attribution fail-closed/unverified; authoritative isolated central Build validation (registry remains disabled, generic subtree build rejected, no expansion of permissions); independent release acceptance and separately reviewed promotion with exact leases/rollback. Public inactive a4e4a051, previous restored public lease 50ea77ed, auth 20/20 and sampled bidirectional storage PASS (not exhaustive migration). Both live Workers remain 1.0.0. Do not replay old grants or redo completed previews. Keep old refs until fully working 2.0, retain experimental. No new user action needed for the completed recovery. AI Core MEM-201.


### 03.12.2026 — refreshed public candidate: live authentication and sampled storage PASS

Authoritative central CircleCI product acceptance remains PASS (exact product source 91e3df0d, 17/17 isolated stages and 6/6 boundary checks; protected read-only receipt [47111069124](https://github.com/Znect-god/znect-all-plugins/actions/runs/47111069124)). Do not repeat this build. Public exact upload [47112276874](https://github.com/Znect-god/znect-all-plugins/actions/runs/47112276874) SUCCESS: inactive version 38ebb07e-45c8-4986-bea7-a657a89ab1af, source 31f1afcf86ffc82a334d3a0a7b8ac5e191a93c1b, preserved bindings and old live version. Initial [47112558966](https://github.com/Znect-god/znect-all-plugins/actions/runs/47112558966) failed candidate_health/wrong_runtime before credentials; verified old-only restore. Cause not proven. Bounded unauthenticated identity check added at 6793f187, engineering [47112931964](https://github.com/Znect-god/znect-all-plugins/actions/runs/47112931964) 4/4 PASS.

- [47180578535](https://github.com/Znect-god/znect-all-plugins/actions/runs/47180578535) SUCCESS: 69/69 control tests, first identity check matched 2.0.0, 20/20 actual hosted authentication checks (direct/session/saved/recovered Web/MCP, wrong-mode rejection, original and delegated credentials), all four temporary records cleaned. Zero traffic stage 826d3e7f-0055-4f09-9549-b066ee98fe56; confirmed old-only restore 70bc0d11-c97a-46da-acc8-9ef0caa10b38. No activation.
- Controller-only 008a4bd71a55413df35396f24d576bd7922d76c9 replaces obsolete storage grant with exact refreshed source/version/lease, restricts changed paths, verifies identity without credentials before preview. Engineering [47180986955](https://github.com/Znect-god/znect-all-plugins/actions/runs/47180986955) 4/4 PASS.
- [47181654763](https://github.com/Znect-god/znect-all-plugins/actions/runs/47181654763) SUCCESS: 69/69 control tests; exact candidate matched first attempt, old saved Web/MCP and temporary records read by 2.0, new test record created by 2.0 and read by 1.0 after restore, old records still readable, all 4/4 removed and rejection checked. Sampled compatibility PASS; full storage migration NOT VERIFIED. Stage e074e4a8-2315-4e89-af94-e7c9c96c818e, current restored public deployment 28445f89-9d5e-4397-b0a3-0c9ec4a0c058; old version dbcf1693-628f-4ffd-b8ec-33242fccc2d8, source 16e293eab69e6522392627084ba4090f30ac4dc9, 100% old. No activation, no manual recovery required.

**NEXT:** actual scheduled report delivery, narrowly bound to independently verified central recipe/source/run, without generic API attribution or another paid build. Private draft in existing Znect Build report branch preserves five existing product routes and adds one exact central recipe pin for the actual Cibridge acceptance; draft only, no live request, policy/secret change or new authority. Validate with existing parser, verify candidate policy digest and reviewed inactive runtime, preserve original binding/rollback and establish independent live scheduled delivery. External sender migration coverage, shared-main generic API source attribution (fail closed), independent release/security/rights review and real device/client gates remain OPEN. Do not equate public standalone read-only usage with internal optional relay. Public and original production remain 1.0.0. No new branches, no old branch deletion, no promotion or new credit expenditure. Retain experimental. Preserve all exact receipt evidence; do not replay consumed grants. This checkpoint is documentation-only, not a new tested/uploaded runtime.


### 03.12.2026 — exact central acceptance relay policy, inactive upload and hosted preview PASS

Continuing the accepted public and central runtime checkpoints, without another paid build. Private draft blob ace0e9fcc7922d4ce3466aaf7d67c8df72e8a138, canonical SHA256 d17b3bbcf86cfbc22ae11d996f0d0c73ef42bd49504705e2d81d1033abbc682a. Derive only from the existing protected five-route policy and add one immutable central-main recipe/source/product pin for the verified Cibridge acceptance; no generic API binding, new secret, branch, destination, inbox or arbitrary route. Native policy parsing, canonical digest, lineage and historical receipt checks before any mutation.

- Controller d3163d3dd6b4f593283ff139a6569670cb5442b4, engineering [47182891463](https://github.com/Znect-god/znect-all-plugins/actions/runs/47182891463) 4/4 PASS. Actual request 5af06d07b3c0a6192346946184aff90a459ca870, [47183579138](https://github.com/Znect-god/znect-all-plugins/actions/runs/47183579138) SUCCESS, 71/71 control tests. Exact inactive version 9670efde-ecad-452f-8b06-6023130a9201 cloned from 3feb6a8f-5d74-4367-b288-700925c59b04, runtime b6990ee0bca46826a2a1dc6eaa1d076055cb562e, executable etag and binding metadata preserved, old deployment unchanged. No activation.
- Controller 51021c813a377ffaab05ddf0795034403dc2e395, engineering [47184144824](https://github.com/Znect-god/znect-all-plugins/actions/runs/47184144824) 4/4 PASS. Actual request d59fb12200787d2dd9568118901eae8a11d33591, [47184652428](https://github.com/Znect-god/znect-all-plugins/actions/runs/47184652428) SUCCESS, 74/74 control tests. Exact policy digest verified in hosted zero-traffic candidate; six registered and bound routes, one shared-main, negative digest checks, anonymous/wrong-mode denial and unchanged Web/MCP scope. Known single changed-policy secret rejection handled by rechecking exact owned stage and performing narrowly scoped old-only restore; no generic force. Stage 6dd29c95-5186-474c-be07-19797bec9158, current restored original deployment 7893d548-d8c5-432a-b7fa-71842ad1a566, 100% old version 7002604c-3354-435b-b4a7-7700ef69b5c1. Candidate inactive, no manual recovery required. Public old-only lease 28445f89-9d5e-4397-b0a3-0c9ec4a0c058 unchanged by this operation. Source attribution remains unverified at provider API level; explicit operator recipe pin is not evidence that the scheduler has delivered a report.

**NEXT / boundary:** actual hosted scheduled delivery is still OPEN. HTTP version override at 0% verifies the selected fetch handler and policy, not the scheduled event. Cloudflare's documented Preview isolation explicitly excludes production Cron triggers (https://developers.cloudflare.com/workers/previews/resources/). Do not count this preview as Cron acceptance or create a public write endpoint to simulate delivery. Establish an authorized isolated hosted scheduler with appropriate existing scoped credentials, or obtain approval for a tightly controlled live deployment test with exact rollback. Do not copy secret values or activate production merely to pass a gate. Exact independently verified terminal run must still be eligible in the bounded current provider list and canonical <=24h window before a fresh private inbox is written; never replay an expired request or overwrite an active one. If the run ages out, re-evaluate a separately authorized minimal receipt fixture rather than repeating the expensive accepted build. Actual external sender coverage, generic shared-main attribution, independent release/security/legal, device/client gates remain OPEN. Public standalone product does not depend on the maintainer's optional relay. No new branches, no deletion, no new paid CircleCI build, no stable promotion. Retain experimental. This documentation checkpoint is not a new tested/uploaded runtime.
