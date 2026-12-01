# Znect CI Bridge — engineering and usage guide

> **2026-11-25 — historical / subordinate to current dual-edition plan.** For current scope, build and acceptance see [architecture](DUAL_EDITION_ARCHITECTURE.md), [setup](DUAL_EDITION_SETUP.md) and [roadmap](IMPLEMENTATION_ROADMAP.md). Legacy MCP Worker and old CI policy described below are historical; Standard has no MCP, standalone MCP has no Cloudflare requirement. Existing evidence applies only to its stated source revision; do not infer current runtime readiness.

**Актуально на 2026-11-18.** Это руководство описывает CI Bridge в единственной постоянной рабочей ветке `ci-bridge` репозитория `Znect-god/znect-all-plugins`. Десять устаревших веток CI Bridge удалены после консолидации; `main` остаётся общей веткой каталога плагинов и не используется для разработки CI Bridge.

> **Текущий архитектурный контракт:** CircleCI — исполнитель проверок CI Bridge и read-only provider для диагностики зарегистрированных проектов. Znect Build — репозиторий разработки и центральных рецептов. Проверки запускаются CircleCI по конфигурации `.circleci/config.yml` в Znect Build; отдельный GitHub Actions executor не используется. ChatGPT-facing источник — приватный Browser JSON API и ручной bounded JSON export. MCP не обязателен.

## 1. Репозитории и ответственность

- `Znect-god/znect-all-plugins` — исходный код CI Bridge, тесты, документация и подготовка Reporting / Diagnostics v1.
- `Znect-god/znect-build` — разработка центральных рецептов, реестра, схем и политик.
- CircleCI — исполнитель проверок Znect Build и точной ревизии CI Bridge; Bridge читает CircleCI только в read-only режиме.
- Cloudflare Worker — private runtime API/dashboard; Preview и Production остаются раздельными средами.

CI Bridge нужно закончить в `znect-all-plugins`; перенос исходников в `znect-build` не выполнять до завершения Reporting / Diagnostics v1.

## 2. Текущая реализация

- Cloudflare Worker `znect-ci-bridge` с Bearer-authenticated Browser JSON API.
- Multi-project registry и явный выбор CircleCI project/connection.
- CircleCI API v3 read-only adapter и отдельный legacy v1.1 compatibility path.
- Signed webhook inbox, bounded event storage, replay protection и conservative event-to-run correlation.
- Browser dashboard для статусов, runs, diagnostics, webhook events и correlation.
- `GET /api/v1/report` для bounded assistant report.
- Dashboard action **Export assistant report**: aggregate report + максимум три failed-run diagnostics, UUID validation, scope isolation, partial-result markers, 600 KB ceiling, download JSON. Each diagnostic job includes `test_summary` (passed/failed/skipped/unknown observed counts, source coverage, deduplication/conflict and incomplete flags).
- Отдельный GitHub Actions-based Znect Build adapter и маршруты `/api/v1/build/*` удалены; центральная диагностика Znect Build будет идти через обычное CircleCI project connection.

## 3. Безопасность и ограничения

- Все Browser API calls требуют `Authorization: Bearer <WEB_ACCESS_TOKEN>`.
- Токены не передаются в query strings, отчётах, issue, комментариях или сообщениях ChatGPT.
- Сохранить GET-only, rate limiting, project/connection scope checks, response bounds и redaction.
- Не добавлять unauthenticated endpoint и не отключать Bearer authentication.
- Bridge не должен trigger/retry/cancel CircleCI jobs, изменять provider settings, запускать deploy или менять source/configuration наблюдаемого проекта.
- Не читать и не раскрывать secret values; Production не трогать без отдельного разрешения.

## 4. Проверка через CircleCI и Znect Build

1. Проверить, что Znect Build CircleCI project использует `.circleci/config.yml`.
2. Для обычной проверки Znect Build запускать workflow contract tests, shell syntax и JSON policy validation.
3. Для CI Bridge exact-SHA validation требуется явный pipeline parameter `run_ci_bridge_validation=true`, branch ref и lowercase 40-character source SHA. По умолчанию workflow выключен.
4. CircleCI должен checkout-ить именно переданный SHA репозитория `Znect-god/znect-all-plugins` и подтвердить resolved SHA до запуска project scripts.
5. Сохранить реальный CircleCI run, job result, manifest artifact, source SHA и recipe SHA. Не считать конфигурацию доказательством успешного запуска.

Не запускать pipeline без отдельного разрешения. Использовать только free/included quotas; не включать paid add-ons, auto-refill, deployment или privileged credentials.

## 5. Private ChatGPT handoff

1. Выбрать project и connection в существующей dashboard.
2. Проверить, что Browser API запросы идут с Bearer header и не пересекают scope.
3. Запустить **Export assistant report**.
4. Проверить `completeness`, `assistant_handoff`, partial/limited diagnostics и отсутствие секретов. Значения `test_summary.total` — только число наблюдённых записей, а не гарантированное полное число тестов проекта.
5. Только после пользовательской проверки приложить JSON к разговору ChatGPT. Это ручная передача; `automatic_api_access` остаётся `false`, MCP не требуется.

Это ручная передача файла. Она не доказывает прямую автоматическую аутентификацию ChatGPT к Browser API. Для завершения интеграции требуется поддерживаемый private auth/handoff механизм без раскрытия секрета и без обязательного MCP.

## 6. Оставшиеся проверки

- CircleCI project connection и free-plan quota availability.
- Текущий source SHA: typecheck и полный тестовый набор через CircleCI.
- Реальный exact-SHA CircleCI run и retrieval manifest artifact через CircleCI read-only adapter.
- Live Preview: auth, report, diagnostics, project/connection isolation, redaction и freshness.
- Реальный CircleCI webhook event и round-trip через private report.
- Поддерживаемый ChatGPT Free private access path и безопасная передача.
- Independent security review, release gates и подготовка завершённой Reporting / Diagnostics v1 к переносу.

Исторические заметки о GitHub Actions executor и Android exporter в старых записях roadmap/changelog не являются текущими инструкциями.

## 7. Проверенная текущая версия (30.11.2026) / Verified candidate

- [CI Bridge — основная страница](https://znect-ci-bridge-public-candidate.znect699.workers.dev/), [без MCP](https://znect-ci-bridge-public-candidate.znect699.workers.dev/connect/web), [MCP](https://znect-ci-bridge-public-candidate.znect699.workers.dev/connect/mcp). Версия-кандидат, не стабильный релиз.
- Если токен CircleCI действителен, но проекты не видны, проверьте доступ GitHub к репозиториям и авторизацию интеграции CircleCI в GitHub. При необходимости восстановите её. Не создавайте новые токены без необходимости. Если список пуст, это не означает, что мост может безопасно обойти права доступа.
- При отсутствии подтверждённой пагинации используйте наблюдаемую диагностику; пометка «частично» означает неизвестную полноту, а не отсутствие ошибок. Пустой подтверждённый список артефактов отличается от ошибки получения списка. Доступно чтение точных разрешённых текстовых диагностических файлов, а не произвольное скачивание бинарных пакетов.
- Старые ключи поддерживаются через обновлённый оригинальный Worker; чтение списка и содержимого текстовых артефактов проверено и со старыми, и с новыми ключами. Не удаляйте рабочие ключи и не отправляйте токены в чат.
- A valid CircleCI token does not guarantee GitHub repository access. Check and restore CircleCI's GitHub authorization when needed. Missing pagination means partial observed diagnostics, not a complete list. Legacy keys, direct credentials and newly generated session credentials all passed real artifact reads after the original Worker update. Text diagnostic artifacts only, no arbitrary binary downloads. See RELEASE_ACCEPTANCE_MATRIX.md for exact evidence.

## 8. Работа с Znect Build и Android Test Environment (30.11.2026)

[Общий регламент](https://github.com/Znect-god/znect-all-information/blob/main/README.md). Выберите актуальный проверенный endpoint (см. раздел 7), Web или MCP, проверьте существующий ключ соответствующего режима, выберите нужные проекты и сохраните конфигурацию. API-мастер — альтернативный предусмотренный способ настройки; не генерируйте новые ключи без необходимости. Для центральной сборки выберите CircleCI project Znect Build, сопоставьте run/job/source SHA и прочитайте доступные текстовые артефакты. Если прямой доступ ИИ не подтверждён, передайте очищенный «Отчёт для ИИ»/JSON; не передавайте секреты. Эмуляторный job ещё не подтверждён; PNG/APK через авторизованный CircleCI или вручную, не через неподтверждённый бинарный API. Bridge не запускает сборки.

## 9. Multi-project MCP client onboarding — 30.11.2026

The public candidate already constructs a registry from the current authorized session or supported direct provider credential. A client must not hard-code Forge or infer a project ID from the repository name. Use `list_projects()`, then `check_connection(project_id, connection_id?)`, and pass the returned scope on every run/job/log/artifact call. Central build diagnostics belong to the registered Znect Build connection, not automatically to Forge or Clockwork. A workflow UUID is not a pipeline/run UUID. For a known job UUID use `get_job_details` in the matching scope. Respect catalog completeness, ownership checks, execution index and bounded text limits.

The maintainer's separate private Znect AI plugin was updated from 0.1.0 to 0.2.0: both MCP manifests select the candidate `https://znect-ci-bridge-public-candidate.znect699.workers.dev/mcp`, declare static Bearer API-key authentication without embedded headers/credentials, and remove Forge-only instructions. This is a private client update, not publication of a public ChatGPT app and not a Worker deployment. Other users continue to use their own authorized Web/MCP sessions and compatible clients. No authorization model, keys or provider permissions were changed.

A secure client connection may need reauthorization after the endpoint change; use the existing independent MCP key where valid, never send a key in chat or URL. Public OAuth is not implemented. If MCP tools do not appear in the active conversation or the client does not support static Bearer authentication, use the independent Web assistant report as a manual fallback; configuration alone does not establish a live connection. Direct authenticated tool calls and private CircleCI fixture-job logs were not accessible in this session. Runtime acceptance still requires live `list_projects`, connection checks for at least two authorized projects, scoped job/log retrieval, and negative cross-scope tests. No new deployment or CircleCI retry initiated.

## Autonomous CircleCI / обязательный регламент ИИ (01.12.2026)

Обязательный [регламент автономного CI для ИИ](AUTONOMOUS_CIRCLECI_FOR_AI.md): записать маршрут запуска и правила Cybridge во всех актуальных картах и AI-инструкциях; перечитывать при возобновлении. Cybridge read-only, запуск через отдельный авторизованный CircleCI API/CLI или проверенный GitHub push-trigger. Без повторных ручных команд владельца в разрешённом объёме. Mandatory for AI developers: persist and reuse the verified dispatch route and read-only Cybridge evidence workflow in active roadmaps and AI instructions. Не считать подготовку документа реальным запуском.
