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
