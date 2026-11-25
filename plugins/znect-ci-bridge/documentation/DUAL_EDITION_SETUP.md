# Инструкция: Standard и MCP (кандидаты, не production)
## Общая подготовка
Checkout Znect-god/znect-all-plugins, branch ci-bridge, directory plugins/znect-ci-bridge. Node >=22 для разработки. Secret values задаёт оператор локально или в защищённом хостинге; не помещать их в Git, URL, отчёты и чат. Реестр ZNECT_PROJECT_REGISTRY: JSON version 1 с projects, repositories, connections (id/provider/projectSlug). Пример только идентификаторов см. RUNTIME_READINESS.md. Использовать фактические CircleCI slug. Проверить токен и read-only probe, не считать /health доказательством подключения.
 
## Standard — без MCP
1. Текущий локальный кандидат: npm ci из корня плагина; npm run check; npx --no-install wrangler dev --config wrangler.standard.toml. Пока root lock содержит legacy MCP, это переходный способ для инженерной проверки, не финальная независимая установка.
2. Для локального Wrangler использовать игнорируемый .dev.vars или защищённую среду: CIRCLECI_TOKEN, WEB_ACCESS_TOKEN (отдельный), CIRCLECI_WEBHOOK_SECRET (если нужны события), ZNECT_PROJECT_REGISTRY. Не задавать MCP_ACCESS_TOKEN. API_RATE_LIMITER и EVENT_STORE берутся из конфигурации; IDs namespaces предварительные, проверить уникальность. Не применять конфигурацию к Production; имя кандидата отдельное.
3. Открыть локальный адрес, указанный Wrangler. Ввести только WEB_ACCESS_TOKEN в dashboard; выбрать проект и connection. Проверить /health, /api/v1/projects, /api/v1/status, runs/details/diagnostics. /mcp должен вернуть 404. Экспортировать JSON, проверить его содержимое/секреты, вручную прикрепить к выбранному ИИ. На смартфоне использовать браузер после согласованного развёртывания.
4. Для сборки: npx --no-install wrangler deploy --dry-run --config wrangler.standard.toml. Не запускать deploy без отдельного разрешения. Для окончательной редакции выделить package+lock без MCP/agents, проверка npm ls/SBOM и bundle graph; повторить все тесты. Для миграции сохранить event storage namespace, существующий registry и rollback на предыдущую версию, не смешивать Preview/Production.
 
## MCP — самостоятельный Node
1. Из корня плагина: cd editions/mcp. Проверить существование точных версий пакетов, создать lockfile (npm install --package-lock-only), npm ci, audit и тесты; коммитить lock только после проверки. Сейчас lockfile не создан и команды не проверены.
2. Установить CIRCLECI_TOKEN и ZNECT_PROJECT_REGISTRY через защищённую локальную среду процесса. Для stdio: npm run stdio. Подключить локальный MCP-клиент, запускающий npm run stdio в каталоге editions/mcp с наследуемыми секретами. Не запускать с stdout-логами (только stderr). Проверить Inspector: npx @modelcontextprotocol/inspector, выбрать stdio, рабочий каталог, команду и аргументы, list tools. Не передавать секреты в аргументах команд.
3. Для local machine HTTP: установить независимый MCP_ACCESS_TOKEN (случайный >=32 символов), npm run http. Endpoint http://127.0.0.1:8788/mcp; токен только Authorization: Bearer. Локальный клиент/Inspector должен поддержать header; при браузерном Origin отклонении использовать stdio, не отключать защиту. Не открывать порт в интернете, не проксировать эту тестовую конфигурацию как production. Проверить неавторизованный 401, неверные host/origin, неизвестные пути, ограничения запроса. No Cloudflare Worker, no Standard URL.
4. Для удалённого подключения: обычный Node-хост с HTTPS, либо приватный процесс через официальный Secure MCP Tunnel. Перед публичным HTTPS реализовать OAuth 2.1 discovery/PKCE, resource metadata, authorization-server metadata, scopes ci:read, проверку issuer/audience/expiry, отзыв, CORS/Origin/Host и rate/concurrency/time budgets. Приватный tunnel: требуется доступ к Platform tunnels, runtime API key и tunnel_id, разрешённый аккаунт/рабочая область. Не считать наличие туннеля правом на подключение в ChatGPT.
5. На поддерживаемом ChatGPT web открыть Plugins → плюс → Add custom MCP server → ввести HTTPS /mcp или выбрать Tunnel → настроить OAuth → проверить warning → создать plugin → проверить tools → выбрать через @ в новом чате. Не вставлять CircleCI token в ChatGPT. Проверить end-to-end list_projects, get_status, list_runs, get_run, diagnose_run. Отчёт обязан явно показывать unavailable event history. Удалить соединение/отозвать доступ при необходимости.
6. Ограничения платформы (проверено 2026-11-25): Business/Enterprise/Edu с разрешениями, Pro read/fetch по FAQ; подключение собственных серверов web-only. Для Free/Plus не гарантировано. Локальный stdio не подключается напрямую к облачному ChatGPT. Возможные расходы хоста/API/tunnel проверить до активации.
 
## Ссылки
- https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt
- https://developers.openai.com/plugins/deploy/connect-chatgpt
- https://developers.openai.com/plugins/build/auth
- https://developers.openai.com/api/docs/guides/secure-mcp-tunnels
- https://ts.sdk.modelcontextprotocol.io/v2/
 
## Приёмка
Никаких секретов или deployment без разрешения. Результаты typecheck, npm audit, тестов, dry-run, MCP handshake, CircleCI live probe записывать с точными SHA и временем. Кандидаты не считать готовыми до независимой сборки и подтверждения. Полный checklist в IMPLEMENTATION_ROADMAP.md.
