# Znect CI Bridge — две редакции
## Решение от 2026-11-25
Standard — основной канал без MCP. CircleCI → общая read-only диагностика → REST/веб-панель → пользовательский JSON или будущий клиент Forge. MCP — отдельный дополнительный мост: CircleCI → то же ядро → MCP server → поддерживаемый AI host. У редакций отдельные процессы, секреты, конфигурации, сборочные артефакты; ни одна не зависит от запущенной другой. Cloudflare нужен только как выбранный хост Standard; MCP может запускаться на обычном Node-хосте. Сам протокол MCP не исполняется без процесса-сервера.
 
## Состав
- Общий слой: registry, circleci-v3, providers, security, diagnostic-artifacts, diagnostic-completeness, normalize-test-results, provenance, correlation, read-api. Внутренний read API вызывается после авторизации транспортом; не является публичным listener. События — injected reader, отсутствующий в standalone MCP.
- Standard: src/standard.ts, wrangler.standard.toml, UI, signed webhook, Durable Object. GET /api/v1/*; POST только для подписанного webhook; /health и / — без диагностических данных. /mcp возвращает 404. API_RATE_LIMITER вместо legacy имени.
- MCP: editions/mcp/src/server.ts, stdio.ts, http.ts. Шесть инструментов: list_projects, get_status, list_runs, get_run, diagnose_run, get_report. HTTP-кандидат строго loopback, Bearer для машинного теста; не ChatGPT OAuth. Событий нет до выбора Node storage/ingress.
- Legacy src/index.ts и wrangler.toml — временный совместимый режим до проверки и контролируемой миграции. Legacy REST вызывает общее ядро; старые MCP tools не считаются новой редакцией. Не менять существующий production entrypoint сейчас.
 
## Контракт Forge
Forge (отдельная будущая разработка) обращается по HTTPS к Standard: projects → status → runs → runs/{uuid} → diagnostics/{uuid} → report. Передаёт project_id и connection_id, хранит WEB_ACCESS_TOKEN в защищённом хранилище ОС, не в чате/URL/логах, поддерживает отмену, timeouts/429, explicit export/share. Отчёт содержит source/commit/run, generated_at, observed counts, partial markers. Forge может передать файл/текст выбранному пользователем AI или воспользоваться официальным API с отдельным разрешением и квотами. Нельзя обещать автоматическую отправку в произвольный существующий чат ChatGPT. Forge не требуется для работы Standard. Не изменять Forge этим коммитом.
 
## Безопасность и выпуск
CircleCI token только серверный, минимально возможные права. Ни одна редакция не предоставляет trigger/retry/cancel/approve/setting mutation; webhook только пишет собственное хранилище. Реестр allowlist, ownership на каждом запросе, ограниченные размер/количество и дедлайн, redaction best-effort + проверка перед export. Логи являются недоверенными данными. Для multi-user отдельные principals/scopes и отзыв доступа. Не публиковать реальные логи, presigned URLs, credentials. Раздельные release gates; никакого автоматического production deploy. Номера версий, имя Standard/MCP — предложенные технические обозначения, не изменение бренда.
 
## Статус
Обе редакции проверены в изолированных staging-каталогах на 474189c: Standard 223 теста / 157 пакетов без MCP; MCP 2 теста / 40 пакетов без Cloudflare. Оба lockfile сохранены; MCP lock получен из успешного CI и требует повторного npm ci на новом SHA. Root lock содержит legacy MCP только для переходного комбинированного Worker, не для Standard. Live runtime и remote OAuth/TLS не подтверждены. См. [инструкцию](DUAL_EDITION_SETUP.md) и [дорожную карту](IMPLEMENTATION_ROADMAP.md).

## Shared operation limits (source evidence 7a86913)
Every provider adapter instance has its own 40 upstream request budget (including redirect hops), 8 MiB retained response bytes and 60-second operation deadline, in addition to per-fetch/per-body limits. No shared global credential cache. Failed or inaccessible workflow/job data is marked unavailable, counts are unknown where appropriate; no fabricated successful results. Diagnostic `network_budget` and `diagnostics_summary.incomplete` are transport-neutral. CI validates both edition locks and generates independent SBOMs. Live quotas, completeness and runtime connectivity remain unverified.
