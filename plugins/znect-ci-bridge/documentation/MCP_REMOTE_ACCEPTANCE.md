# MCP — удалённое подключение без Cloudflare
Статус: исходный кандидат защищённого HTTPS resource server, не развёрнут. Локальные STDIO/HTTP остаются отдельными режимами. Никаких автоматических публикаций, покупок хостинга или изменений CircleCI.
 
## Архитектура и ограничения
Отдельный Node HTTPS процесс принимает MCP requests. OAuth 2.1 authorization server — существующий внешний IdP, а не самодельная система паролей. Он должен поддерживать authorization-code + PKCE S256, discovery, подходящий ChatGPT способ client registration (CIMD/DCR/предварительная регистрация), RFC 8707 resource/audience и RFC 7662 token introspection. Наш resource server проверяет active, exact iss, exact audience (= публичный HTTPS /mcp), exp/nbf, ci:read и allowlist стабильных sub; no token cache, no redirects, fail closed. Introspection endpoint привязан к origin issuer. Это выбранный профиль совместимости, не каждый IdP его поддерживает. Нужна отдельная проверка выбранного IdP; при несовместимости не ослаблять проверки, а реализовать проверенный JWKS verifier или сменить IdP. Одна приватная registry/один серверный CircleCI token для одобренных операторов; НЕ многопользовательская изоляция. Для разных владельцев — отдельные экземпляры.
 
## Настройка
Подготовить MCP staging через scripts/stage-edition.mjs, npm ci, npm run check. У оператора должен быть Node >=22.12, свой HTTPS хост/домен с доверенным TLS certificate, доступный облачному клиенту. Секреты в защищённой среде, не Git/CLI args/chat.
 
- CIRCLECI_TOKEN и ZNECT_PROJECT_REGISTRY — серверное чтение CircleCI.
- MCP_RESOURCE_URL — точный HTTPS URL /mcp.
- MCP_OAUTH_ISSUER — точный issuer из discovery, включая завершающий slash если он есть.
- MCP_INTROSPECTION_URL — HTTPS endpoint на том же origin, возвращающий active, iss, aud, exp, sub, scope; access tokens, не ID/refresh tokens.
- MCP_INTROSPECTION_CLIENT_ID и MCP_INTROSPECTION_CLIENT_SECRET — отдельная конфиденциальная пара для introspection (client_secret_basic), не OAuth client credential ChatGPT и не CircleCI token.
- MCP_ALLOWED_SUBJECTS — JSON массив стабильных IdP sub; только доверенный оператор/операторы с одинаковыми правами к registry.
- MCP_TLS_CERT_FILE, MCP_TLS_KEY_FILE — файлы сертификата и закрытого ключа, защищённые правами ОС.
- MCP_HTTPS_PORT (8443 default), MCP_BIND_HOST (127.0.0.1 default). Публичное прослушивание и firewall только после проверки конфигурации; публичный resource host и порт должны соответствовать Host и TLS certificate. Не доверять X-Forwarded-*; текущий транспорт завершает TLS сам, не предназначен для произвольного reverse proxy.
 
Из staging: npm run https. Публичные discovery GET /.well-known/oauth-protected-resource/mcp и /.well-known/oauth-protected-resource возвращают только metadata. /mcp требует OAuth: 401 challenge с resource_metadata, 403 при недостаточном scope/subject, 503 при недоступном issuer. Ограничения 60 admission requests/min и 4 активных на процесс; внешняя WAF/firewall и распределённые лимиты при необходимости. Никакой static Bearer fallback. OAuth access token не отправляется CircleCI, redaction действует на tool response.
 
## Приёмка до подключения
1. IdP: сначала `npm run issuer-check` из staging с публичными MCP_OAUTH_ISSUER и MCP_INTROSPECTION_URL. Проверка только GET metadata, не отправляет credentials, не регистрирует clients и не запускает OAuth. Затем проверить allowed redirect URI, client registration, audience, issuer, scope и фактические introspection claims. Результат metadata_verified не означает live_oauth_verified. Токены/секреты не выводить.
2. HTTPS certificate trust, точный Host, Origin, metadata, 401, 403, revoked/expired token, issuer outage, oversized body, rate limiting; подтвердить отсутствие чужих проектов.
3. Подключить собственный MCP в поддерживаемом аккаунте ChatGPT web по HTTPS, выполнить OAuth login, list_projects, get_status, list_runs, diagnose_run, точечный log/test read. Отозвать сессию и убедиться в отказе.
4. Не обещать доступность на Free/Plus. Проверить текущие правила и ограничения тарифа. OpenAI-managed mTLS client identity можно усилить отдельно после конфигурации доверенной CA и SAN; не считать OAuth проверкой того, что клиент именно ChatGPT. Для универсальных MCP clients не требовать OpenAI certificate по умолчанию.
5. Записать source SHA, deployed service identity, IdP metadata check, sanitized test evidence. До этого статус только инженерный кандидат.
 
Источники: https://developers.openai.com/plugins/build/auth ; https://developers.openai.com/plugins/deploy/connect-chatgpt ; https://ts.sdk.modelcontextprotocol.io/v2/serving/authorization ; https://www.rfc-editor.org/rfc/rfc7662 ; https://www.rfc-editor.org/rfc/rfc9728 .

## Optional combined Worker resource (engineering candidate)

The existing browser/static Bearer MCP stays at /mcp. The separate OAuth-only endpoint is /mcp/oauth; it is disabled by default and does not accept CircleCI, web, static MCP or setup keys. Set MCP_OAUTH_ENABLED=true and the existing MCP_RESOURCE_URL, MCP_OAUTH_ISSUER, MCP_INTROSPECTION_URL, MCP_INTROSPECTION_CLIENT_ID, MCP_INTROSPECTION_CLIENT_SECRET, MCP_ALLOWED_SUBJECTS variables in the owner's Cloudflare account. MCP_RESOURCE_URL must be the exact deployed HTTPS origin plus /mcp/oauth; the introspection credential is a distinct Worker secret. Use the same external issuer profile and issuer-check as above (resource URL for Node standalone remains /mcp). Discovery: /.well-known/oauth-protected-resource/mcp/oauth (and root fallback). The Worker checks scope, issuer, exact audience, allowed subject, expiry and active token on every request without caching. No anonymous tools, no static fallback. Browser panel displays endpoint only when the configuration parses; this does not prove a live IdP or ChatGPT connection. OAuth read-only tools use per-tool securitySchemes metadata. Owner must verify actual client registration, PKCE, resource parameter, revoked/expired token, tool list/call, and independent user scope with a real compatible IdP before claiming compatibility. External OAuth settings are deployment-managed advanced settings, not part of the initial wizard; no issuer provisioning or real deployment performed. Source: https://developers.openai.com/plugins/build/auth and https://ts.sdk.modelcontextprotocol.io/v2/serving/authorization .

Cloudflare runtime compatibility: outbound introspection uses manual redirect handling; all non-success responses (including every 3xx) fail closed without forwarding credentials. See https://developers.cloudflare.com/workers/runtime-apis/request/ . The actual generated Combined bundle must pass the fixture redirect-denial test before release.


## E6 — actual client acceptance, not inferred from source (2026-12-05)

Source checkpoint b5835fb2 (engineering run 47428360618 in progress at writing). Public /connect/web and /connect/mcp expose managed-key Security Center; private Standard/Combined panels check authenticated metadata on demand. Combined MCP get_bridge_info parity added for CircleCI/GitHub/mixed modes; independent MCP already exposes it. Local Worker, browser, unit and actual external-client evidence are separate.

### Connection decision
- Existing private Znect AI 0.2.1 inspected read-only: both manifests point to the existing public-candidate /mcp, api_key + bearer declaration. Neither package metadata nor the declared auth type proves that an authenticated Work session can reach it. No token, private user data, credential value or plugin package is copied here. No modification of the private plugin or working 1.0.
- Official current OpenAI documentation distinguishes manifest support for api_key/bearer (https://developers.openai.com/plugins/build/plugins#fixed-bearer-tokens-and-api-keys) from hosted ChatGPT custom API-key limitations (https://developers.openai.com/plugins/build/auth). Confirm the actual target client's secure bearer support; never replace it with a publicly reachable noauth route. Actual user authentication in hosted OAuth uses a verified issuer and client registration/PKCE, exact resource, audience, issuer, expiry, scope, revocation. mTLS, where configured and verified, proves client transport identity only, not the end user's authorization.
- Existing optional owner-only OAuth resource (Combined /mcp/oauth or independent MCP /mcp) does not isolate separate public tenants. Public OAuth remains disabled. No compatible live issuer or safe consent-to-specific-connection binding was established in this session. A public OAuth flow must bind the stable issuer+subject to the exact authorized MCP connection, require explicit consent, recheck scope and revocation per request, and avoid using global operator credentials. Do not enable it until design and implementation are verified. No paid IdP or new server assumed.

### Exact external-client receipt
Use the existing authorized Work/ChatGPT/Codex instance; no new CI run. Discover tool names; if actual deployed version advertises get_bridge_info, check service/version/auth/transport. Older 1.0 may not advertise it; record that rather than inventing a tool. Invoke list_projects and choose exact requested project, verify access through provider-scoped check_connection/get_status or GitHub run listing, select previously completed run/job, read bounded log and allowed diagnostic artifact, report coverage/size/hash only when observed. Reopen a new actual client session and verify access still works without repeated token entry. Verify controlled denied scope and revocation using dedicated test connection only, never revoke the working owner key. No full private log, artifact contents, bearer, PAT or URL credential in acceptance receipt. Record source/deployed version or unknown, client name (actual environment), provider, project_id/connection_id, run/job/attempt, methods called, sanitized status, coverage and result. A simulated SDK/VM/Chromium or local Workerd test is not the actual external AI client.

Status: actual external-client proof NOT RUN; target-client E6 gate OPEN. Do not mark E6 accepted or release 2.0 based on source tests alone. Existing authorized bearer-compatible client path and owner-only external issuer profile remain available where actually configured.


## E6 optional private subject-to-connection grants (engineering candidate)
For private owner-managed Combined or standalone MCP HTTPS, optional protected configuration `MCP_OAUTH_SUBJECT_GRANTS` has schema:
```json
{"version":1,"grants":[{"subject":"stable-issuer-subject","connections":[{"projectId":"example-project","connectionId":"circle","provider":"circleci","projectSlug":"gh/Example/Project"},{"projectId":"example-project","connectionId":"github","provider":"github-actions","repository":"Example/Project","repositoryId":123}]}]}
```
Only administrator-approved subjects in MCP_ALLOWED_SUBJECTS can be granted. Present policy is closed by default: missing subject or empty grants deny; stale provider slug/repository ID/name, missing credentials or invalid config fail closed, never fall back to the full catalog. Grant exact current provider identity, not merely a reusable registry ID; review and reauthorize on changes. For CircleCI human-readable OAuth slugs, provider-side repository transfer/recreation remains a limitation (review registry and token ownership; do not treat slug as immutable UUID). The grant-projected registry and provider credentials are rebuilt per request after fresh issuer introspection, no caching or new storage. Only explicitly granted connections and necessary repo metadata are included; component metadata and project-wide event history are excluded in restricted mode. No binary or write capability. Existing private shared-operator profile remains when policy absent; NEVER use it for unrelated tenants. Do not remove the policy to revoke grants; set empty grants or remove specific subjects and deploy protected config. Issuer revocation is rechecked on next request, not cancellation of in-flight reads. Standalone process requires secure restart for policy changes. This is administrator authorization for a private trust domain, not public user self-service consent, tenant storage or proof of external client compatibility. No public OAuth endpoint added, no 1.0 changes. Actual issuer/client acceptance remains required.


## E6 engineering acceptance and issuer preflight refinement (2026-12-05)
Exact 5d080e27456d93a51af90aeb9a104841c6100dda, https://github.com/Znect-god/znect-all-plugins/actions/runs/47431035512 : 4/4 jobs PASS, 55 suites/738 Vitest and 86 Node tests, zero npm audit findings at execution; standalone HTTPS TLS fixture and subject grant test PASS, standalone 15/15 Node tests. Local bundled Worker receipt explicitly reports external_client_verified=false. Source acceptance is not hosted/client acceptance.
Issuer-check now reports advertised ChatGPT registration candidates, CIMD-compatible methods (none/private_key_jwt), RFC 9207 stable callback candidate vs connection-specific, and missing evidence requiring review. No credentials sent and no registration or OAuth performed. DCR/manual registration and actual redirect/resource/audience/PKCE exchange still require live verification. An empty review array is not a successful connection.
Official 05 Dec reference: https://developers.openai.com/plugins/build/auth ; https://developers.openai.com/plugins/build/plugins ; https://developers.openai.com/api/docs/guides/custom-mcp-server . The API-key manifest schema is not proof of secure hosted ChatGPT bearer support. Do not convert a protected CI route to noauth to obtain a client connection.


## E6 public OAuth delegation candidate (owner approved)
Separate optional public route /mcp/oauth, /oauth/authorize, /oauth/token and exact RFC discovery paths. Same Worker, no new mandatory server. Pin Cloudflare OAuth provider 1.4.0 MIT, CIMD-only initial profile; DCR deliberately disabled. Configure a separate OAUTH_KV namespace, PUBLIC_OAUTH_ENABLED=true, PUBLIC_OAUTH_ORIGIN exact HTTPS origin (no slash), PUBLIC_OAUTH_CLIENT_IDS JSON array of 1–8 trusted exact HTTPS client metadata document URLs. Require global_fetch_strictly_public. Do not enable on live 1.0 or closed edge gateway until staging reviewed; OAuth client requests must reach the isolated OAuth route safely. No external IdP account required: possession of an already authorized MCP capability plus explicit client/domain/redirect/scope consent is the authority, not a verified person/account identity. No provider token or direct legacy fallback; user reviews the connection's catalog before approval. Library encrypts grant props; original key and exact encrypted record revision are rechecked through existing session router on every resource request and token exchange. Raw provider credentials never enter OAuth KV. Manual-key re-registration changes envelope and cannot revive prior grants. Access max 15 min, refresh max 7 days and no longer than source expiry; original deletion denies subsequent requests immediately in the session DO (not in-flight reads). Individual RFC revocation has KV propagation limits, not instant; delete parent for immediate denial. Separate existing quota DO bounds 48 authorization/token requests and 3000 resource requests/day and atomic consent replay claims; conservative candidate, not measured production capacity. KV Free limits account-wide 1000 writes/day and 100000 reads/day, plus list/delete limits: https://developers.cloudflare.com/kv/platform/pricing/ . Review actual remaining account budget before enablement. No paid plan assumed. Test actual library in local Workerd, then authorized staging with real client and verify revocation, redaction, costs, replay, refresh, scope and legacy routes. Do not infer actual ChatGPT/Work acceptance from fixture. Source pending exact CI; no deployed namespace, routes, or secrets changed.


### E6 extended local security gate
Exact 968207e7 CI 47434829790 all four jobs PASS, local Worker OAuth discovery/consent/PKCE exchange/two isolated catalogs/replay revocation/original parent revocation and refresh denial. This is actual local library, not external client. New follow-up adds strong DO atomic code claim after library client and verifier checks; at most one successful first issue per grant even during concurrent KV reads. A concurrent duplicate rejected before issuance returns invalid_request, while the library's sequential replay invalid_grant revokes the grant. Claims are hash-only, bounded and expire after 660 s (upstream code TTL 600 s); if admission succeeds but subsequent issuance fails, restart authorization. OAuth parent 401 includes proper resource challenge. Expanded fixture tests successful refresh, wrong verifier, actual GitHub OAuth reading and parent deletion, manual saved-key deletion/re-registration, concurrent exchange, quota isolation and claims. Exact amended CI required.

### Signed CIMD client profile
OpenAI docs (https://developers.openai.com/plugins/build/auth) identify the stable client metadata document https://chatgpt.com/oauth/client.json for servers returning the authorization response issuer. Otherwise use the exact callback-specific ID reported by the client's management page. Configure only exact trusted IDs. Token endpoint now accepts an implicit client_id from a private_key_jwt issuer hint only to constrain the metadata lookup; the library still verifies signature, audience, issuer/subject, expiry and JTI, with PKCE and original parent checks. Local signed fixture tests a bad signature and genuine ES256 assertion with no explicit client_id, exact RFC 9207 issuer callback. Source pending exact CI; this is not evidence that Work can use the deployed plugin.

## E6 engineering freeze and isolated hosted acceptance gate

Exact engineering source: 1b7f225c1239bee995c733f6360a6cca5e51e825. Run https://github.com/Znect-god/znect-all-plugins/actions/runs/47437667786 completed 4/4 SUCCESS. 55 suites, 742/742 Vitest, 86 Node tests, npm audit 0. Actual bundled local Worker with SQLite DO and KV proved all previous E6 cases, plus valid ES256 private_key_jwt CIMD client without explicit client_id, invalid signature denial, RFC 9207 stable issuer callback; receipt explicitly external_client_verified=false. This accepts the engineering source, not a hosted deployment or actual ChatGPT connection. Do not start another source implementation cycle simply because external access is not available.

### One-time isolated staging decision (not deployment authorization)

Read-only Cloudflare control 47435783455 confirmed all existing public candidate/original/pilot endpoints HTTP 200. Active candidate source marker 32b18c7a is not the E6 source; existing binding inventory excludes OAuth. Existing controller operations authorize inspection and narrowly scoped existing-candidate uploads/previews only, not creation of a new OAuth staging Worker or KV namespace. Do not reuse the existing public 1.0 secret, namespace or live route; do not broaden controller credentials or print them. The next required decision is explicit approval of a temporary isolated OAuth staging environment within the existing free account, with a unique hostname/Worker, unique rate-limit IDs, distinct SQLite DO namespaces, distinct OAUTH_KV, new random PUBLIC_SESSION_KEY entered securely, no legacy backend binding, no production traffic or scheduled handlers, and rollback by closing only staging. Confirm actual free-plan capacity before provisioning; if any paid resource is required, stop. Cloudflare account-wide free limits are not guaranteed per Worker. No resource created by this documentation update.

Use the existing stage-public-template.mjs from exact accepted source and unique staging Worker name; do not use the historical public candidate name. Verify SHA256SUMS, npm ci, build, dry-run, and known source provenance. Before authorizing the hosted staging setup, review config against isolated DO migration tags, explicit free KV binding and required runtime secret. Only the new staging origin may have OAuth enabled. Keep the canonical template and 1.0 unchanged. For example, the staging config overlay has these values (replace example placeholders with real operator-confirmed staging values; no secret values in TOML):

```toml
[vars]
ZNECT_PUBLIC_SOURCE_SHA = "1b7f225c1239bee995c733f6360a6cca5e51e825"
PUBLIC_OAUTH_ENABLED = "true"
PUBLIC_OAUTH_ORIGIN = "https://bridge-staging.example.invalid"
PUBLIC_OAUTH_CLIENT_IDS = '["https://chatgpt.com/oauth/client.json"]'

[[kv_namespaces]]
binding = "OAUTH_KV"
id = "REPLACE_WITH_DISTINCT_STAGING_KV_ID"
```

Merge with the existing [vars] table; retain global_fetch_strictly_public, isolated rate-limit bindings, no cron. Confirm actual client management shows the exact allowlisted client ID (stable issuer callback or the exact callback-specific document); do not broaden to wildcard. Do not enable until the separate route and consent page can be reached safely by the authorized host. An external access gateway is not a substitute for MCP authorization; never disable a production gateway to make tests pass.

Optional private test plugin manifest configuration (not a modification of Znect AI 0.2.1, not a registered plugin and not a live endpoint). Use the actual staging HTTPS URL after verification. The OpenAI MCP configuration reference supports the following auth shape, with issuer/resource discovery and CIMD preferred; no client credentials in the package. https://developers.openai.com/plugins/build/plugins#configure-mcp-authentication

```json
{
  "$schema": "https://agent-plugins.org/schemas/1.0.0/mcp.schema.json",
  "mcpServers": {
    "cibridge-e6-staging": {
      "type": "streamable-http",
      "url": "https://bridge-staging.example.invalid/mcp/oauth",
      "extensions": {
        "com.openai": {
          "auth": {
            "type": "oauth",
            "client": {"mode": "cimd"},
            "baseScopes": ["ci:read"],
            "defaultScopes": ["offline_access"]
          }
        }
      }
    }
  }
}
```

For actual acceptance use a disposable managed MCP test connection with authorized CI data only, not a global PAT, working production key or owner connection. Inspect discovery and 401 challenge on the exact staging HTTPS resource without credentials first; then actual ChatGPT/Work authorization via its connection management, explicit consent, get_bridge_info, list_projects, exact existing run/job/log/artifact read, verify no build start; repeat after fresh Work session, revoke disposable original connection, assert denied resource and refresh. Check separate test tenant and Web key are not accepted; record only nonsecret IDs, coverage and statuses. Confirm actual free usage and cleanup; retain receipt and close staging when acceptance ends. No private plugin or production update until the owner approves separately. If client cannot reach isolated server or the staging/authorization capability is unavailable, report the exact blocker, keep E6 external gate OPEN, do not claim acceptance or repeat synthetic tests indefinitely.


## E6 — owner approved temporary free-tier staging (2026-12-05)
Owner explicitly approved creating a distinct temporary staging Worker and KV only within verified free limits; production 1.0, existing candidate/pilot, secrets, and private plugin must remain untouched. Fixed intended worker znect-ci-bridge-public-e6-oauth-staging, KV title same + -kv, exact tested source 1b7f225c. Added read-only operation oauth_staging_preflight to existing controller: four documented GETs for account subscriptions, Workers account settings, Workers scripts and KV inventory; sanitized counts, exact name collisions, explicit plan observation and HTTP statuses only. No account IDs, raw responses, existing resource names or secrets emitted. Strict request and fixture tests; no provisioning API or billing change. Empty subscriptions/default usage model are not sufficient proof of free budget; verify daily account capacity and actual plan before writes. See actual receipt before proceeding. No changes to product runtime; use the accepted source unchanged.

## E6 cloud staging preflight receipt — permission and billing gate BLOCKED
Owner approved temporary isolated free staging. Read-only control run 47438923550 (https://github.com/Znect-god/znect-all-plugins/actions/runs/47438923550), exact request 7e74781a, core control job 145411206138: 106/106 controller tests PASS. Sanitized observed result: billing GET /subscriptions HTTP 403; worker settings 200 with default usage model standard (not proof of paid/free entitlement); workers inventory 200, complete count 4, staging name absent; KV namespace inventory HTTP 401, count/collision unknown. workers_plan=unverified, free_capacity_verified=false, resource_slots_observed=false, provisioned=false. Candidate/original/pilot all HTTP 200; candidate source 32b18c7a unchanged. No account IDs, raw secret values, unrelated resource names or private responses retained. No cloud writes, subscriptions, paid services, new Worker/KV/DO, plugin edits or 1.0 change.

Next actual dependency: owner checks Workers & Pages plan and remaining account-wide free quotas in the Cloudflare dashboard (share only plan/usage status; redact private data). The currently configured control token cannot read billing or KV inventory. Do not silently widen it. If actual free plan/capacity is confirmed, use separate tightly scoped staging credentials stored only as protected GitHub environment secret or owner-created dedicated empty KV namespace with verified identity/permissions; audit exact required Cloudflare KV and Workers permissions, no billing write, no new subscriptions, then resume isolated provisioning. Do not reuse existing working key or namespace, do not request credentials in chat. If an account is paid or free capacity cannot be confirmed, no provisioning under the approved scope. Source engineering remains accepted (1b7f225c CI 47437667786, 742+86 tests and 4/4 jobs); no additional runtime changes or repeat CI needed. E6 actual external client gate OPEN.