# Znect CI Bridge — единая дорожная карта одного продукта
Дата согласования: 2026-11-25. Ветка текущей разработки: ci-bridge-dev. Сохранённая предыдущая версия: ci-bridge. Эксперименты: ci-bridge-experimental. Предыдущий план сохранён [в архиве](history/IMPLEMENTATION_ROADMAP_2026-11-19.md). Исторические отметки не подтверждают новый код. При конфликте с прежними документами приоритет имеют этот план и [UNIFIED_PRODUCT_ARCHITECTURE](UNIFIED_PRODUCT_ARCHITECTURE.md).
 
## 1. Консолидация архитектуры
- [x] Разделить внутренние runtime-компоненты Standard (без MCP) и MCP (самостоятельный Node-сервер), единое ядро CircleCI и строго read-only.
- [x] Сохранить прежнюю карту; добавить архитектуру, инструкции запуска, проверочные критерии и матрицу возможностей.
- [x] Актуализировать plugin.json, отметить исторические документы, сохранить старый manifest и handoff; записать проверенную инженерную ревизию. (выполнено)
## 2. Разделение транспорта и сборки
- [x] Подготовить отдельную точку входа Standard и общее внутреннее ядро чтения; сохранить прежний Worker как переходный, без переключения production.
- [x] Подготовить Node MCP-кандидат: stdio и локальный HTTP, шесть read-only tools, без обращения к Standard.
- [x] Добавить изолированную подготовку пакетов Standard/MCP, отдельные manifest, проверку запрещённых зависимостей и регрессионные тесты транспорта; включить в существующий вспомогательный CI.
- [x] Подготовить Standard lock из проверенного исходного npm lock: 157 пакетов, без MCP и agents; независимый npm ci подтверждён. Исправить неверную версию MCP Node adapter (2.1.2 для server 2.4.0) и отделить Node test runner от Vitest.
- [x] Независимые сборки подтверждены на 474189c (run 45597415752): Standard 223 теста / 157 пакетов, MCP 2 теста / 40 пакетов, обе dependency isolation проверки, audit и typecheck успешны; Standard dry-run успешен. MCP lock из CI сохранён и повторно проверен на b03a381.
- [x] Повторный npm ci обоих edition locks и реальный local STDIO + HTTP process test подтверждены на b03a381 (run 45597738874): 295 legacy/core, 223 Standard, 4 MCP; все проверки успешны. (выполнено)
- [x] Вспомогательная CI-генерация CycloneDX SBOM для каждой изолированной редакции добавлена; обе независимые проверки и генерация SBOM прошли на 6568c21 (45598342655).
- [ ] Выпускной parity/migration gate зависит от этапов 3, 4 и 7. Не удалять legacy до подтверждения безопасной миграции.
- [x] Изолированный Standard выполняет общие и browser/webhook тесты; MCP отдельный test runner. (выполнено для инженерной сборки 474189c)
- [ ] Расширить parity; удалить переходный комбинированный entrypoint и зависимости только после согласованной миграции.
## 3. Стабилизация ядра
- [x] В новом общем REST/MCP пути исправить неизвестный total при усечении jobs; сохранить observed.
- [x] Исправить redaction webhook-секрета, redaction отдельных event pages и флаг частичной диагностики при export; добавлена регрессия секрета, проверки подтверждены на b03a381.
- [x] Общий per-operation network budget (40 upstream запросов включая redirects, 8 MiB buffered data, 60 секунд) и частичные workflow/job diagnostics; добавлены unit tests. (реализовано и подтверждено инженерным CI 7a86913, run 45598002686: 299 legacy/core, 227 Standard, 4 MCP)
- [x] Добавить per-operation cache списка jobs, отклонение дубликатов job UUID, тест частичного отказа workflow, redaction escaped secrets и подписанных URL, флаг response_truncated для экспорта. (проверено 6568c21, run 45598342655)
- [x] Реализовать безопасную стратегию 429: остановка текущей операции, без автоматического retry, сохранение Retry-After и частичных результатов; regression tests. (подтверждено b9bbdaf, run 45598730947)
- [ ] Live provider: пагинация, rate limits, фактическая доступность и проверка scope.
- [x] Поддержать opaque GitHub App slug в registry, v3 resolution и webhook, ограничить correlation выбранным connection. (подтверждено b9bbdaf, run 45598730947)
- [ ] Live coverage revision, parallel executions, artifact allowlist и проверка недоверенных логов; MCP parity.
- [x] Добавить пять точечных инструментов jobs в MCP и общий REST API (details/logs/tests/artifacts/artifact), строгий scope, ограничения текстовых артефактов, untrusted output markers и regression tests. (подтверждено dddb032, run 45598896281)
- [ ] Live parity и события standalone: опциональны, потребуют отдельного хранилища/ингресса; не добавлять legacy v1.1 инструменты в новые редакции.
## 4. Runtime и безопасность
- [ ] Проверить действующий Cloudflare deployment/source SHA, registry, bindings по именам; Preview только по разрешению, существующие проекты и история событий сохраняются.
- [x] Подготовить отдельный безопасный runtime endpoint и операторский read-only probe для Standard; инструкция миграции/rollback. (подтверждено 537fb19, run 45599113415)
- [ ] Выполнить реальный read-only CircleCI probe на согласованном Preview/Production, без передачи токенов в чат.
- [x] MCP HTTPS resource-server: external OAuth issuer, RFC 9728 metadata, RFC 7662 introspection, audience/issuer/expiry/scope/subject checks, TLS/Host/Origin, bounded admission, tests. (исходники; 9 MCP tests, включая локальный TLS и mock introspection, прошли в 45600242024 на 8d304df; live OAuth не проверен)
- [x] Добавить операторскую проверку публичного discovery (без секретов и регистрации), PKCE S256 и соответствия introspection URL; mock tests. (подтверждено aafee58, run 45600435479)
- [ ] Настроить внешний IdP с Authorization Code + PKCE S256, поддерживаемым ChatGPT client registration и resource-bound access tokens; развернуть только после согласования. Проверить фактическое OAuth linking, revoke, runtime, client eligibility; не публиковать private data.
## 5. Каналы передачи данных
- [x] Standard: безопасные summary/diagnostic профили, scope/identity, sequential diagnostics, stop on 429, preview + explicit save, executable regression tests. (изолированный Standard 250/250 на af36631, run 45601918489; требуется проверка нового SHA)
- [ ] Проверить реальный browser export, manual attachment и smartphone.
- [x] Подготовить кандидат API и export contract для Forge/универсального ИИ; хранение токена, выбор scope, ручная передача. (документ FORGE_HANDOFF_CONTRACT.md)
- [ ] Согласование и реализация в Forge отдельной задачей; здесь Forge не менять.
- [x] MCP: совместимый text + structuredContent JSON, scope connection events, явная частичность; tests. (подтверждено 71abb5b, run 45602083303)
- [ ] Inspector/live OAuth или официальный tunnel и проверка на подходящем аккаунте ChatGPT. Free/Plus прямое подключение не обещать.
## 6. Интерфейс
- [x] Решение пользователя: один продукт, одна версия, два независимых режима подключения (REST/Worker и MCP), общая панель видимости, public health без секретов, authenticated bridge identity. Проверено 585736f, run 45602687023.
- [x] Единый source staging продукта (PRODUCT.json, две изолированные runtime-папки, version parity, SHA256SUMS), тест. Проверено 4393df3, run 45602876198; это не релиз.
- [ ] Проверить взаимную видимость настроенных HTTPS endpoints и реальное подключение ИИ отдельно; не считать public health доказательством подключения.
- [x] Мобильные стили, системная/светлая/тёмная тема, EN/RU основные и динамические подписи, панель диагностики заданий (логи, тесты, артефакты), проверки scope и путей. Первый UI-кандидат проверен e41ff45, run 45603410954 (332 core/259 Standard/11 MCP); доработки и interaction test подтверждены 99a8cd4, run 45603707788.
- [ ] Приёмка всех локализованных сообщений (в том числе provider errors, составные статусы), реальный браузер/Android и accessibility acceptance.
- [x] MCP: 12 read-only tools, text + structured JSON, проверка идентичности, shared landing UI; инженерная проверка 99a8cd4.
## 7. Проверка
- [x] Source security review: структурная redaction, защита OAuth introspection credential, остановка бюджета после artifact 429, строгий local HTTP content/body/concurrency, single resource audience. Подтверждено c21e2c6, run 45604067381: 337 core, 264 Standard, 11 MCP.
- [x] Инженерный baseline c21e2c6 прошёл все три проверки; следующий SHA проверять отдельно.
- [x] Расширенный операторский read-only probe с явной run/job/log/test/artifact identity, metadata-only output; matrix приёмки. (подтверждено c75cd04, run 45604285441: 339 core, 266 Standard, 11 MCP)
- [ ] Точная ревизия выпускного кандидата: dependency audit, typecheck, полные unit/integration tests, Worker dry-run и Node MCP handshake; использовать согласованный бесплатный/включённый CI, не инициировать внешние сборки или deployment без согласования.
- [ ] Реальный CircleCI read-only round-trip: project, runs, workflows, jobs, logs, tests, artifacts; для Standard также реальный signed webhook, дедупликация и события.
- [ ] Negative tests: отсутствие доступа, межпроектная изоляция, неверный UUID, HTTP mutation, утечки, лимиты, частичные данные, malformed response. Проверить работу на смартфоне.
## 8. Релиз
- [x] Единый инженерный source candidate, inventory/SHA256 verifier, проверка exact source SHA, инструкции START_HERE и RECOVERY_AND_ROLLBACK; gated CI artifact. Требует CI.
- [ ] Лицензия и публикация релиза, live acceptance и согласованная миграция/rollback.
- [ ] Один релиз продукта 1.0; заявлять только реально подтверждённые режимы и клиентские сценарии. Не считать отсутствие ChatGPT linking успешным подключением.
- [ ] Итоговый статус каждой редакции только по фактическим evidence: SHA, команды, результаты, runtime verification. Не считать наличие кода успешным тестом.
 
**Границы:** кандидаты проверены инженерным CI; live deployment, runtime CircleCI и удалённое подключение ChatGPT не подтверждены. Не изменять Forge, Znect Build, CircleCI settings или Production без отдельного решения. Автоматический GitHub smoke workflow существующей ветки может запускаться при push; его результат не является live runtime proof.

## 9. Автоматический канал без MCP — согласованное направление, пилот только Forge
- [x] Production: владелец настроил WEB_ACCESS_TOKEN и ZNECT_PROJECT_REGISTRY для одного Znect Build. Панель подтвердила read-only подключение; экспорт от 25.11.2026 14:45:12Z содержит 10 записей CircleCI (2 failed, 8 unknown). Не подтверждает подробные логи, webhook, исходный SHA Worker или прямое подключение ИИ.
- [x] Исправлен not_run в allowlist summary (5d817af); два регрессионных теста добавлены, изолированный JS прогон успешен. Добавлено сохранение целых диагностик в пределах 600 KB с явными omitted_export_size_limit и partial; изолированные синтетические проверки UTF-8 успешны. Полный CI и deployment не выполнены.
- [x] Проверено GitHub connector: znect-build private, read/write; all-plugins public. Не публиковать реальные отчёты в all-plugins.
- [ ] Спроектировать и реализовать изолированный приватный транспорт результатов в существующем Znect Build: предпочтительно отдельный ограниченный publisher из доверенного компонента CI Bridge после scoped read-only чтения CircleCI, отдельный короткоживущий/минимально scoped GitHub credential, opt-in. Не передавать write credentials сборочному коду Forge. Хранить ограниченный структурированный отчёт с redaction, request ID, immutable source/recipe SHA и проверенными run/workflow/job IDs; никаких bearer, подписанных URL или необработанных логов. Выделенная ветка отчётов с исключением CI triggers; проверить это до включения publisher. Ограничить доступ, срок хранения, повторы и размер. Сначала synthetic fixture, затем один разрешённый реальный цикл. GitHub connector читает отчёт по известному ref/path, без MCP; наличие connector не означает автоматическую отправку сообщения в произвольный чат или доступ на каждом тарифе.
- [ ] Автозапуск: отдельно Znect Build, не CI Bridge (строго read-only CircleCI). Существующий exact-SHA Forge recipe execute=false, execution gate и source-read token сохраняются; спроектировать отдельный явно авторизованный запрос, уникальный request_id, immutable SHA, allowlist target/ref, однократность, защиту от replay, лимиты; обычный push не должен запускать APK. Не включать постоянный execute=true. Проверить фактический trigger и отчёт одним пилотом после согласования. Не регистрировать Clockwork/прочие проекты и не менять main.
- [ ] Прогнать точную ревизию, согласовать обновление Worker с сохранением Production secrets/bindings/registry и rollback. Не заявлять автоматический канал готовым до end-to-end проверки. Нужные новые секреты/настройки запросить только при подтверждённой необходимости; текущая конфигурация пользователя не меняется.

- [x] Stage 9 source increment: opt-in one-run metadata-only private result relay, explicit terminal recipe SHA/identity checks, create-only GitHub report path, mock Node tests. [Contract and pending gates](PRIVATE_REPORT_RELAY.md). Runtime integration, full tests, branch isolation, credentials, verified Forge source provenance and redacted log transport remain open.

- [x] Private relay hardening: correct action-stage identity, immutable existing-path preflight, partial count mismatch, Web API encoding; isolated mock sequence and dedup gate passed. Not deployed.

- [x] Legacy/Standard source candidate: disabled scheduled private publisher, strict expiring Forge pilot selector, internal scoped diagnostics, no public write route. Source c67b6f; 11/11 test bodies passed in isolated JS harness with mock Web/Node APIs. Native Node/full typecheck/CI/Worker validation not run. Included relay tests in npm run check and staging contract.
- [ ] Runtime activation remains gated on exact revision validation, branch isolation, secure private Contents credential, configured single pilot, approved cron and deployment; metadata-only transport first, no full logs yet. No real automatic delivery or build trigger demonstrated.

- [x] Znect Build source-only one-shot push request candidate (e4fe895): offline generated config, exact branch/window, trusted create-only claim predecessor; original config unchanged. Bridge accepts matching branch and deterministic report path; bounded compiler signatures without raw log text. Live activation, exact-SHA tests, credential/context and report-branch isolation remain gates.

## 10. Универсальный экспорт и завершение публичного beta-кандидата — 27.11.2026
- [x] Исправление архитектуры: произвольные зарегистрированные проекты, маршруты из доверенной конфигурации, произвольный приватный GitHub report repository, независимый inbox v2, отсутствие обязательной связи с Znect Build, фиксированные безопасные диагностические категории. Legacy Forge — только совместимость.
- [x] 11/11 новых сценариев в изолированном V8 с синтетическими адаптерами; это не native node --test. Сборочная упаковка Standard содержит новые файлы, MCP остаётся независимым. Интегрированы выбранные исправления лицензии/упаковки из PR #29; полную проверку этих изменений выполнить на итоговом SHA.
- [ ] Native CI: typecheck, весь test suite, npm audit, оба standalone режима, Worker dry-run, единая упаковка и license/notice inventory.
- [ ] Preview: новый сторонний проект через настройки, реальный приватный отчёт, отрицательные тесты и откат. Затем согласованная production-миграция, без изменения действующих credentials или webhook.
- [ ] Оставшиеся публичные gates: оригинальные third-party notices/права, фактическое внешнее MCP linking, Android и реальные CircleCI данные. Публикацию пользователем beta считать распространением тестового кандидата, не подтверждением 1.0.
- [ ] После успешного запуска настроить универсальный экспорт для Znect Build и получить диагноз существующей ошибки Pro без повторной сборки. Другие проекты не развивать до приёмки CIBridge.

### 27.11 — native engineering checkpoint
- [x] PR #32 initial candidate: run 45943758361, tested merge 86bd9d18, no file difference from head 4bb2ead; core 375 Vitest + 55 relay, Standard 297 + 55, MCP 11. Zero reported vulnerabilities; dry-runs and package unit verification passed. Standalone SBOMs retained. Unified archive skipped by design (push-only gate).
- [x] Added bounded unavailable report after verified terminal run, preserving failure classification without logs; malformed/mismatched responses fail closed. Runtime integration tests cover registry scope, credential separation and no legacy fallback. Native validation of this increment pending.
- [ ] Obtain verified unified source archive from same-repo PR before merge. Preview and actual provider/private report acceptance remain mandatory. No deployment or release yet.

### 27.11 — repository topology and quota efficiency
- [x] Prior native run 45947437560: 5/5 jobs, core 383+58, Standard 305+58, MCP 11, 200 registry entries and two report paths; real Chromium 30 layout cases in each Worker mode, scoped logs and token storage checks. Archive 15175043894 (116 files). Original installed license files retained: Combined 145, Standard 67, MCP 13; legal and shipped-bundle review remain open.
- [x] Implemented optional host-configured report_destinations and per-route destination_id, preserving existing default. One inbox and selected sink only; no fan-out. Reject unknown/public/default/redirected destinations and overlapping same-connection branches routed to different sinks; create-only and duplicate checks preserved. Native/real workerd checks pending on new revision.
- [x] Share one provider budget across scheduled run selection, legacy revision checks and diagnostics; target maximum 40 provider requests and 7 GitHub requests for selected secondary sink. Native validation pending.
- [ ] Verify new exact head in GitHub Actions; then hosted credentials, actual live report, rights and release acceptance. Do not retry external builds or deploy production solely for testing.

### 29.11 — consolidation of CI Bridge branches
- [x] Inventory and ancestry comparison of 49 repository branches; this is a shared multi-product repository.
- [x] Adopt exactly three active CI Bridge roles, no new branches: [BRANCH_POLICY.md](BRANCH_POLICY.md).
- [x] Restore voluntary support text and explicit fail-closed historical relay opt-in from divergent branches; retain distinct credentials and configured-relay priority.
- [x] Point candidate CI at the three retained roles, remove obsolete auto-promotion and historical hosted probe from the development workflow only. Production is unchanged.
- [ ] Full native exact SHA validation, unique-diff reconciliation, durable branch archives/tags, PR/deployment binding review, experiment synchronization, safe deletion and hosted acceptance remain pending.


## Организация веток — 2026-11-29
- `ci-bridge`: сохранённая предыдущая версия 0.1.0 до полного принятия 1.0.0; не утверждать её production-статус без привязки развёртывания.
- `ci-bridge-dev`: единственный канонический кандидат 1.0.0; единая реализация REST, MCP, Public, генерации/импорта ключей, настроек и обнаружения проектов.
- `ci-bridge-experimental`: единственная повторно используемая экспериментальная ветка. Исторические альтернативы сохраняются в её истории и явно не считаются принятым кодом.
- Исходный инженерный кандидат: 6ba2824813ca5abee6105a178a3d99c3ef8df32a, Actions 46255654197. После изменения фильтров веток необходима проверка нового CI; production не переключать без сверки привязок.
- Не создавать отдельные ветки под токены, интерфейс, документацию или тесты. Старые refs удалять только после проверки достижимости истории, PR и внешних привязок. Релизы хранить тегами.

### 29.11 — 1.0.0 public discovery completion increment
- [x] Re-audit 10 remaining refs; pipeline-observation-ui is an ancestor with zero unique commits. Two pilot refs share the same SHA; external binding check pending.
- [x] Public project discovery: organization/Pipelines hint, name filter, checkboxes and explicit bulk add, duplicate and ten-project guard, unresolved identity disabled, manual repository completion, partial list warning, stale response invalidation, localized allowlisted provider error messages. Browser regression added; exact CI result pending.
- [ ] Verify actual CircleCI Personal API token organization/project discovery and saved independent Web/MCP connections on the hosted exact revision; Android acceptance, external MCP client and production migration remain open.

### 29.11 — native validation and release gates
- [x] Exact source 49bb8a2d70c67212d0c0e6a78f47feaf224dfc0c: [CI 46260944625](https://github.com/Znect-god/znect-all-plugins/actions/runs/46260944625), 4/4 successful; 502/502 core Vitest, 63 relay + 5 pilot gate tests, 26 public session tests (included in Vitest), audit zero reported vulnerabilities, public HTTPS Chromium and native clipboard, two isolated SQLite sessions, independent packages and source checksum verification. External network false; Android physical device and live provider acceptance not proven.
- [x] Initial revision 20e7051 failed 3 clipboard fixture tests because the mock DOM lacked querySelector; repaired the fixture without weakening clipboard checks and added public discovery provider boundary test; repeated CI passed.
- [x] Experiment synchronized at 92e10d14f0edca1caae3f04f640fc4e2b23c30af with archived histories retained.
- [x] Reconcile historical theme alternative: preserve current preference keys, reset theme/language to safe defaults when browser storage is cleared, ignore unrelated storage events. New regression tests; exact CI of this increment pending.
- [ ] Release-only gates: actual deployed SHA/branch bindings, authorized live CircleCI reads and independent Web/MCP/Android acceptance; legal/notice approval and publication. Current evidence does not justify calling 1.0.0 stable or enabling any new route.

### 29.11 — provider identity and discovery hardening (1.0.0)
- [x] Reviewed documented CircleCI API v3 org/project filters and pagination (https://circleci.com/docs/api/v3) and opaque project slugs (https://circleci.com/docs/guides/toolkit/api-developers-guide/).
- [x] Centralize GitHub OAuth alias comparison; preserve exact opaque case in registry, legacy single-execution verification and both discovery interfaces. Reject duplicate registry aliases instead of routing ambiguously. Existing configurations with duplicate OAuth aliases must be cleaned before migration.
- [x] Accept project-specific Pipelines URL as organization hint; exact authenticated org filter with one complete row may omit redundant slug; opaque organization comparisons remain case-sensitive. Mark truncated/budget-limited discovery partial. Added regression tests; exact CI pending.
- [ ] Hosted authentication/provider and device acceptance still pending. No new branches or deployment.

### 29.11 — public verification diagnostics
- [x] Identity/discovery increment `b352555ebdefd6c3fa93bc15ceb5bfb7493b1fe2`: [CI 46262871554](https://github.com/Znect-god/znect-all-plugins/actions/runs/46262871554), 4/4 jobs successful.
- [x] Public create/save/recover returns normalized project number, verification stage and provider code, never raw provider error or credential. Preserve upstream 429 and safe Retry-After; pair-save stops after rate limit and retains existing independent access. Added API and Chromium regressions; exact new CI pending.
- [ ] Hosted actual provider and device acceptance remains open.

### 29.11 — подготовка воспроизводимой серверной приёмки
- [x] База 5d9fc58: CI 46263141619 4/4, 514/514 core Vitest, 63 relay, 5 pilot tests; прежние проверки не повторять без причины.
- [x] Добавлен безопасный маркер configured_source_sha для публичного Worker и точного staging-пакета, а также read-only операторский probe с двумя независимыми парами Web/MCP, сверкой регистра, существующих runs и явным отказом доступа к чужому run. Маркер не подтверждает развёртывание сам по себе. Unit/Workerd fixtures добавлены; точный CI ожидается.
- [ ] Фактическое развёртывание и приёмка реальных проектов и устройств, лицензионное решение и выпуск. Не создавать новых веток.

### 29.11 — dependency evidence reconciliation
- [x] Exact 69a32fa CI 46263876952 passed 4/4, 520/520 tests. Reviewed 42 prior notice/obligation flags against Standard/Combined actual bundle inputs; standalone MCP remains separate.
- [x] Added automated bundle contribution and original notice integrity classification; public staging retains exact installed and bundle evidence. Regression tests added. Exact CI pending; not legal approval.
- [ ] Hosted verification and release authorization remain pending; no deployment or new branches.

### 29.11 — устранение конфликта конфигураций Cloudflare Builds
- [x] Диагностика пользователя: Cloudflare и git HEAD = 7310987407ad9c4d8840bf4a32556600dab7a251, на 10 коммитов позади проверенного 302cc4e. Отдельно подтверждено предупреждение о несовпадении name default wrangler.toml с публичным candidate Worker.
- [x] Выделен корень deploy/public с согласованным wrangler.toml и общей кодовой базой/lockfile; CI сравнивает его с публичным шаблоном и выполняет dry-run из корня Cloudflare. Основной Wrangler не менялся. Точный новый CI ожидается.
- [ ] Перенастроить Cloudflare на новый корень, получить фактический новый SHA, выполнить dry-run, проверить существующие bindings и только потом загрузить версию без активации.

### Public security remediation
- New manual keys share an atomic locator across modes, with legacy mode-specific reads retained; legacy cross-mode collisions, if any, need operator-led key replacement, not deletion or silent migration. Prevent wrong-mode promotion. Revocation bypasses global manual/read quotas but retains separate edge rate limit. Added unit and real local Durable Object concurrent registration tests; exact CI pending.

### One verified public build entrypoint
- Canonical deploy/public/wrangler.toml; compatibility root retained and checked until external migration. Public package staging uses canonical config. Single script resolves absolute source location, installs locked dependencies, verifies exact branch/checkout/tip and four successful GitHub jobs in Cloudflare mode, runs only dry-run. Local exact CI exercises script from repository root; no upload or activation implementation enabled. Operator instructions consolidated; hosted configuration acceptance still required.

### 29.11 — CI race and hosted metadata preflight
- Exact security change 09d7830 CI 46272462841 and build entrypoint d36ea8d CI 46272672724 passed 4/4; latest 531/531 tests, real local SQLite concurrent registration fixture passed. Added bounded waiting for exact current CI to avoid repeated manual retries and sanitized read-only inspection of target active version, migration, bindings and subdomain/Cron if existing build credentials are accessible. No upload or activation; live metadata availability not yet verified. New exact CI pending.

### Concurrency and legacy rollback edge cases
- Prevent creation of any legacy manual locator after migration (legacy temporary keys remain readable/revocable; save with fresh key). Conditional saved deletion compares encrypted record IV within Durable Object serialization, so stale requests cannot remove replacements. Added two focused regressions; exact CI pending. No legacy storage deletion or hosted rollout.

### Exact engineering checkpoint and hosted snapshot hardening — 29 November
- [x] 746d5fe / CI 46273353229 completed 4/4; 538 core tests in 46 files, 63 relay, 5 pilot, real local SQLite and Chromium, unified candidate; zero npm-reported vulnerabilities.  e8ded82 intermediate packaging job was superseded by later push, not a standalone green run.
- [x] Removed superseded manual commands from PUBLIC_STAGING.md; only the unified build entrypoint is current. Added conservative typed binding normalization and recheck of active deployment/version after reading metadata; unknown schema and concurrent changes are reported as unavailable. Regression tests added; exact new CI pending.
- [ ] Hosted credential availability, actual Cloudflare snapshot, real provider/Android/MCP and legal approval remain outstanding. No deployment/upload/activation.

### 29.11 — public health observation independent of dashboard
- 0904a1e exact CI 46274703347 completed successfully. Confirmed migration tag, branch/SHA and subdomain API fields against Cloudflare documentation; actual authenticated metadata remains unavailable.
- Added bounded, credential-free GET-only observation of the two known public health URLs to the existing development push CI, with five regression tests. Informational only: no deployment, no provider calls, no redirects, no secrets. Actual observation and exact new CI pending.

### Hosted preflight accepted; pinned upload-only implementation
- [x] Actual Cloudflare 86ad00ad exact eda8714 dry-run success; live metadata all checks true except workers.dev enabled as expected for current URL. Existing deployment/active version recorded in issue #40; no upload/activation.
- [x] Added explicit SHA/deployment/version-pinned upload-only mode, latest upload equals active gate, strict Wrangler inheritance, temporary config preserving existing workers.dev and requiring session secret, post-upload fingerprint and source verification. Local locked Wrangler versions-upload dry-run and regression checks added. Exact CI pending; no server write attempted. Activation remains separate; actual route/Access policy and secret value not verified.

### 29.11 — GitHub CI API 403 at Cloudflare
- Operator retry of current upload script failed before npm or upload with GitHub REST HTTP 403. No upload occurred. Rate limit plausible but not proved by prior log. Added sanitized rate-limit header diagnostics and optional scoped read-only GitHub Actions token, isolated from subprocesses. No weakening of exact CI or upload baseline. Three regression tests added; exact new CI pending.

### Direct Web/MCP provider-token release blocker
- [x] Implement explicit direct CircleCI authorization, separate mode prefixes, per-request identity and bounded project discovery, no registration/persistence, legacy compatibility, provider errors, UI and translations. Tests added for two independent credentials, wrong mode/provider, invalid key, real Worker Web dispatch, read-only boundary, no fallback. Exact CI pending; live deployment and real provider tests pending. No new branch or server mutation.

- [x] Direct-mode review: explicit selector for nonstandard formats, no automatic forwarding of arbitrary credentials, correct encrypted file import and warnings, separate partial catalog notice, provider failure details, real browser/external MCP dispatch and provider-error fixtures. CI pending.

- [x] Extended actual bundled workerd/SQLite and Chromium acceptance with direct Web/MCP before creating any sessions, scoped run retrieval, cross-account denial and two independent browser tokens. All previous acceptance checks retained. Exact CI pending.

- [x] Corrected fixture-only 429 caused by combining all expanded direct and legacy acceptance requests on the same simulated IP. Separate reserved documentation IPs model independent users; production limit and all denial assertions unchanged. Rerun exact CI.

- [x] Actual Chromium detected a missing provider selector: base panel markup already contained localization attributes so exact label replacement missed. Fixed localized label matching and wrapped selector text for RU/EN. Added emitted HTML regression for both modes. Actual bundled direct Web/MCP scoped-run assertions passed before the browser failure; full rerun required.

### Hosted direct authorization 401 — architecture comparison
- [x] Compared stable d954bda with current afff6ae: historical Web/MCP were locally authenticated against their own configured secrets, not passed to CircleCI. Separate provider token required. No stable branch changes.
- [x] Removed redundant mandatory legacy v2 /me from direct mode; shared authenticated catalog validation and stage-specific provider errors. Added explicit API setup entry and old key compatibility explanation, corrected checkbox sizing. Updated fixtures to reject unexpected identity endpoint and assert project catalog 401. Engineering CI pending; actual provider acceptance still blocked by owner-reported 401, no production deployment authorized by tests alone.

- [x] Added explicit third API tab on both dashboards and API landing, retaining old Web/MCP modes and existing setup operations. Preserved provider Retry-After through shared discovery errors; no production auth or rate limit weakening. Engineering CI pending.

- [x] Owner correction: restore the separate API setup landing (`/`) and only two mode tabs on `/connect/web` and `/connect/mcp`. Keep the separate setup link, optional saved keys, automatic temporary session restoration, direct access, and provider retry diagnostics unchanged. Regression assertions updated; CI and hosted acceptance pending.

### 29 November — post-navigation targeted authorization and release audit
- Audited public entrypoint, provider discovery, direct mode, session and independent credential dispatch, setup validation, upstream authentication and network budgets, browser navigation and exact-source CI/deployment gates. CircleCI official API v3 reference confirms Bearer authentication, org/project filters and opaque pagination; v2 accepts Circle-Token.
- Baseline 5ac93b4: CI 4/4, 559 Vitest + 63 relay + 5 gate tests; actual local bundled workerd/SQLite and Chromium fixture acceptance. Hosted candidate health was 200 but advertised afff6ae, not baseline; previous public host returned 404. No real provider credentials tested.
- [x] Corrected inconsistent trimming of API token in automatic session creation (discovery and saved-key paths already trimmed it); prevents whitespace-induced invalid setup after successful search.
- [x] Preserved provider Retry-After on public discovery 429; corrected incomplete direct project-catalog error stage. Added regression assertions.
- [x] Eliminated repeated organization enumeration inside direct requests by reusing the same request's authenticated organization row; no cross-request cache, no auth bypass, no persistent token. Regression verifies one organization-list request per authenticated direct request. Updated stale v2/me documentation.
- Residual limitations: direct mode still rebuilds a bounded catalog per data request (performance and quota pressure); globally shared daily quota is an availability tradeoff; legacy 64-hex Bridge keys require registration on this installation, not merely possession; opaque project rows can require manual GitHub URL in setup. These require explicit product decisions or real-provider evidence before larger changes. External ChatGPT OAuth remains separate. No change to public limits, key semantics, branch topology, or live deployment. New exact CI and hosted acceptance required; do not activate baseline as if these corrections were included.


## GitHub Actions: scoped Cloudflare control (2026-11-29)
User approved migration of deployment control to GitHub Actions, replacing manual pinned Deploy commands. No new branch or Worker. Workflow `.github/workflows/znect-cloudflare-control.yml` runs only on explicit request-file pushes to ci-bridge-dev. Initial request is inspect-only. Environment `znect-cloudflare` must be restricted to ci-bridge-dev and contain CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN (individual Worker Editor on znect-ci-bridge-public-candidate, never global API key). Never disclose credentials; no repository-level secrets. GitHub token is job-scoped Actions read. Request file contains no credentials.
- `inspect`: existing metadata inspection; no writes.
- `deploy`: explicit exact source SHA with all four engineering checks successful and request-only diff. Automatically discovers baseline and reuses guarded strict upload, verifies inherited bindings, activates via Cloudflare API at 100%, then verifies active version and public health SHA. No force, no routes, secrets, cron, migrations or old Worker changes. Stale branch, pending upload, unexpected baseline, invalid credentials or unknown mutation outcome stop; inspect before retry. No automatic rollback or full provider acceptance yet.
- Existing Cloudflare Builds must not be a competing writer; leave its ordinary dry-run command only. Prefer disabling redundant automatic builds after GitHub control is proven.
Status: implementation pending real credential setup, remote CI and hosted inspect. Do not mark live deployment verified until confirmed.

## Restore original Web/MCP authorization (2026-11-29)
User confirmed old bridge keys fail in both checkbox states. Preserve three pages and visual layout. Candidate uses an owner-specific Cloudflare service binding LEGACY_BRIDGE to existing znect-ci-bridge; no new Worker, no copying provider or access secrets. Only unregistered 64-hex raw keys on allowlisted read routes delegate; current registered keys and temporary sessions take precedence, provider tokens never delegate, setup/revoke/check routes never delegate. Original Worker enforces its original Web/MCP authentication. Public UI explains which checkbox to use. Candidate upload gate permits only this exact additive service binding and verifies it in uploaded version; original Worker untouched. Standalone templates remain isolated (binding absent). Hosted health checks backend availability without credentials. Live real old-key acceptance remains outstanding; no claim before confirmed.

Legacy delegation CI 46296755890: 559/560 tests passed; the new MCP POST test exposed Request stream construction returning 503 in Node. Reconstruct the forwarded Request from the incoming Request (retains stream/duplex semantics) and verify the forwarded JSON payload. Re-run full engineering gate before any deployment.

Legacy delegation CI 46297595378 passed all 560 functional tests, both independent packages, local bundled Worker isolation and build dry runs; standalone staging correctly rejected a hardcoded owner hostname. Service bindings route to the configured Worker independently of request hostname, so replace only the internal service request origin with legacy-bridge.internal; no public network fallback or relaxed packaging guard. Re-run the exact revision gate.

## API-first recovery (29 November)
Physical Android screenshot showed an organization selected but no project rows. Exact provider response not available. The previously deployed legacy change did not modify discovery, and the original backend health later passed, but legacy-key login is unconfirmed/failed according to operator. Stop expanding legacy authentication. Keep interface and user data, add inline discovery result/error and bounded classic followed-project fallback only on empty/404 v3 catalog, with same-token v2 organization UUID verification; never bypass authentication or 429. User-facing limitation RU/EN recommends API setup and bridge-issued keys; no claim of live acceptance. Test persistence with existing workerd/Chromium suite and new fallback regression. Live API credential acceptance still requires user-side verification.

## Full acceptance reinstated (29 November 2026)
Maintainer requires all intended read-only modes to work, not a permanent API-only compromise. Source 4b0009167f547c0c902fbcb9aee7e3acfccb8140 passed 562/562 Vitest tests and all four engineering jobs (46299095051). Hosted deployment 46299605988 activated c2f473fe-af93-43b5-bfae-071d53a09622; candidate, original and pilot health 200, original binding available. Actual provider acceptance remains false. Explicit hosted acceptance request adds controlled API discovery, temporary login, independent saved Web/MCP keys, session recovery, wrong-mode rejection, direct PAT, original and candidate legacy-key reads. Use environment-only test credentials; fixed hosts and active source verification, no token/data logging, random test connections cleaned up. No changes to live Worker for this testing-only commit. Do not mark the product complete until real credential tests, logs, project scope and Android usability are accepted.

### Service binding and restart regression
Add a separate engineering CI test with two real bundled workerd workers, a local service binding, fixed fixture-only CircleCI responses and SQLite persistence across complete runtime disposal/recreation. Exercise original Web/MCP authorization, both MCP transports, scoped reads, generated saved keys, cross-mode rejection, temporary session deletion and persistent key revocation. No runtime source or live deployment changes in this test commit. Live acceptance 46299985443 had six passing harness tests, successful health and anonymous denial, but skipped authenticated scenarios because acceptance secrets are missing. Real provider behavior remains unconfirmed.

CI 46301064245 passed existing tests and reached new two-Worker test. Original Web/MCP and saved keys worked before restart; first verification after restart returned 401. The harness used removed Miniflare v4 per-resource persistence configuration. Explicitly set v5 resourcePersistencePath after conversion; repeat test without changing production storage or keys. No live token collection required for this local regression.

CI 46301363970 confirmed persistence root correction: both independent saved-key verification calls after runtime restart passed; external MCP fixture then returned 403 Invalid Origin because the harness supplied a browser Origin to the external /mcp endpoint. Remove Origin only from external MCP test requests, preserve browser same-origin headers and all runtime security checks. Apply same correction to hosted harness. Do not treat test-client error as a server authorization failure.

Hosted acceptance 46302306454 with real secrets: original Web and MCP keys and candidate delegated keys passed, including browser MCP. PAT organization discovery passed; filtered project search did not return the expected selectable repository; direct Web and MCP returned catalog_incomplete. Add fixed read-only diagnostic comparing documented v3 org, exact slug, following filters and v2 exact project identity, plus v1 followed catalog; only counts, types and boolean comparisons are logged. Acceptance now exercises explicit manual project entry even when discovery fails, without marking discovery passed. No runtime source changes yet.

Hosted diagnostics 46302507833: the PAT authenticates but CircleCI itself returns 0 projects for org/all/name/following/slug, 0 classic followed projects, and v2 exact gh slug 404. Manual session and both saved registrations failed on provider project verification; all random test keys confirmed absent. No code change can safely invent project visibility. Compare the authenticated original Bridge project scope/slug to the same test PAT, check v2 org/collaborations/pipelines as alternate documented read-only sources. Keep credentials and identities out of logs. No production changes or access bypass.

Hosted diagnostics 46302920819: same organization resolves in v2 and v3; all catalogs empty including collaborations and pipelines, original Bridge status connected=false and event-correlations 502. GitHub commit status records on znect-build prove completed CircleCI workflows ed45228c-d553-4181-b812-164d73e691a0 and 2da59b0a-46b8-47e8-bbfe-5077f962f01e (commits b5719462e73e and dad357f6dad0). Compare their exact read-only API v2 workflow identities and linked project/pipeline with the existing PAT; add v2/me and caller's v3 run catalog probe. No data printed other than counts, flags and HTTP status. No production changes.

## Endpoint and navigation audit (2026-11-29)
Official CircleCI API v3 reference https://circleci.com/docs/api/v3 and developer guide https://circleci.com/docs/guides/toolkit/api-v3-developers-guide/ confirm fixed origin circleci.com, Bearer authentication, GET /orgs, GET /projects?filter[org_id]=UUID, optional name/following, and cursor semantics; v2 reference https://circleci.com/docs/api/v2/ confirms project slug and Circle-Token. Hosted acceptance 46305365018 after permissions refresh still returned zero projects and 404 for exact known workflows. This does not establish that the account is suspended or that all configurations are wrong. Remove unsupported diagnostic user_id run filter; compare minimal documented catalog query and github alias. Do not infer access loss from generic browser URL redirects. CircleCI official GitHub integration guide supports navigation from home and Project Settings exact slug. Improve localized empty/filtered/partial catalog messages, keep UI design unchanged, and distinguish key login from provider reads; original key acceptance is verified on hosted candidate. Engineering 46303486475 passed 4/4 including two bundled Workers, real local service binding, SQLite restart and independent revocation. Live project reads still unconfirmed; do not bypass provider authorization or mark full acceptance. No new tokens or reauthorization requested.

CI 46306220489 caught a quote in the new English notice embedded in a single-quoted TypeScript HTML string. Reword without an apostrophe in both locale entries and rerun. No deployment made.

## Hosted detail acceptance and artifact compatibility (2026-11-29)
Real candidate 7bb1daf1: 20/20 auth (46308372903), Web/MCP 30/30 identical (46308976065), both successful/failed run details, observed diagnostics, logs and summary/diagnostic JSON export passed (46310310758). Strict completeness unavailable; v2 workflow list lacks next_page_token, v3 workflows request returned 400. Never mark observed data complete. Provider comparison 46310631961: three verified jobs return v3 artifact 404 vs v2 200 empty explicit null cursor; one job returns 3 text artifacts via both. Add v2 fallback only on v3 404 and verified scope, exact UUID/project/number and scoped workflow cross-check, bounded pagination and allowed artifact URLs. Original legacy Worker remains unchanged; fallback requires separate hosted verification with new/direct keys and eventual original update decision. No provider credentials or project output logged. Current candidate not stable release.


Hosted candidate 670ff502 deployed in 46311523232, bindings preserved and health verified; real direct Web/MCP test 46311680401 confirms three empty collections and one collection containing 3 artifacts, matching metadata with no exposed URL. Download initially failed (502). Narrow redirect probe 46312934232 confirmed the same provider-listed URL on output.circle-artifacts.com returns HTTP 307 to app.circleci.com without authentication, HTTP 302 to AWS with Circle-Token. Add initial job-scoped auth only for that exact hostname/path, no credential on redirect, no login allowlist expansion; regression tests added. Workflow list v3 with limit=20 or no limit returns data but lacks next cursor, so completeness remains unknown. Official artifact docs: https://circleci.com/docs/guides/optimize/artifacts/ and https://circleci.zendesk.com/hc/en-us/articles/360046342233-Artifacts-Missing. Old Worker unchanged. Stable release remains pending hosted content test and audit.

## 30 November 2026 — hosted acceptance checkpoint (supersedes older readiness notes)

- Current deployed candidate source: `f4c5af29b3acff735896c6674560b8fecb4126d1`; Cloudflare version `fc84c646-4972-4918-a2dd-73dd872a0a2a`; URL https://znect-ci-bridge-public-candidate.znect699.workers.dev/. Development remains `ci-bridge-dev`; stable `ci-bridge` and original/pilot Workers were not changed.
- GitHub reauthorization of CircleCI restored project visibility without PAT rotation or an authorization bypass. Actual hosted run [46306908515](https://github.com/Znect-god/znect-all-plugins/actions/runs/46306908515) passed 20/20; guidance-only deployment [46307160950](https://github.com/Znect-god/znect-all-plugins/actions/runs/46307160950) followed. The original cause of the GitHub access interruption is not independently established.
- [Engineering 46313167785](https://github.com/Znect-god/znect-all-plugins/actions/runs/46313167785): 4/4 jobs, 574/574 Vitest across 47 files, separate and combined packages, TypeScript, dependency audit (zero reported vulnerabilities), local Chromium HTTPS and clipboard, two bundled Workers/service binding, SQLite restart, session/key revocation and isolation. Browser fixtures are not a physical Android or external ChatGPT connector test.
- [Deployment 46313381526](https://github.com/Znect-god/znect-all-plugins/actions/runs/46313381526): version upload preserved binding fingerprints; the immediate post-activation health check failed, but the always-run health step and subsequent independent authenticated acceptance observed the intended active source and healthy legacy binding. Do not retry activation blindly or report the original deployment job as green.
- [Live 46313492965](https://github.com/Znect-god/znect-all-plugins/actions/runs/46313492965): 20/20 auth checks, all temporary test keys removed, direct Web/MCP four sampled jobs: three verified empty artifact collections and one collection of three artifacts; one nonempty text artifact returned identical 41 characters through both modes, no presigned URL exposed. Initial job-scoped Circle-Token is sent only to the exact approved output endpoint, not across redirects.
- [Final isolated-session audit 46313772503](https://github.com/Znect-god/znect-all-plugins/actions/runs/46313772503): 17/17 checks; 30 matching run IDs/statuses, browser/external MCP identity, failed/successful run details, observed diagnostics, 1904-character matching log, empty test results response, 3 empty and 1 nonempty artifact list, identical text download, anonymous/wrong-mode and cross-scope denial, unsafe artifact path denial, summary and diagnostic JSON export, temporary session deletion confirmed. No checked credential values were present in responses/exports. No new CircleCI pipelines triggered.
- Remaining limitations: actual workflow pages in both API versions lack a terminal cursor; v3 returns HTTP 200 with limit 20 or no limit (earlier probe with limit 50 returned 400). Observed diagnostics must remain explicitly incomplete; strict enumeration is not proven. The original Worker still returns HTTP 503 through legacy Web delegation on the tested empty artifact collection; current candidate with direct or newly generated session keys succeeds. Never silently transfer legacy credentials or update the original Worker without a separately verified scoped deployment plan. Actual nonempty structured test records, full physical Android file/clipboard round trip, independent security review, real external ChatGPT client connection and applicable release gates remain unverified.
- Status: hosted functional release candidate, not stable 1.0.0. No new branches, release tag or stable promotion. Operator harness changes on development do not imply a new runtime revision.

## 30 November 2026 — original Worker migration and final functional acceptance

**Current acceptance status:** hosted 1.0.0 candidate, ready for the maintainer's physical-device review; no stable tag or public-release announcement yet. Both runtime services now use the engineering-verified shared source `f4c5af29b3acff735896c6674560b8fecb4126d1` (574/574 Vitest, 47 files, 4/4 engineering jobs, 0 reported dependency vulnerabilities in [46313167785](https://github.com/Znect-god/znect-all-plugins/actions/runs/46313167785)). The isolated-session candidate remains version `fc84c646-4972-4918-a2dd-73dd872a0a2a` at https://znect-ci-bridge-public-candidate.znect699.workers.dev/. Original compatibility Worker is now version `7002604c-3354-435b-b4a7-7700ef69b5c1` at its unchanged address. Pilot unchanged.

- [Baseline 46314826875](https://github.com/Znect-god/znect-all-plugins/actions/runs/46314826875) verified original active version `8b2733d1-f4a7-437b-823a-a599055caaf8`, eight existing secret bindings, original EVENT_STORE namespace, rate limiter, migration v1 and one existing cron. No secret values were read or printed.
- [Upload 46315187549](https://github.com/Znect-god/znect-all-plugins/actions/runs/46315187549) verified preservation of binding fingerprint and source tag. The Version URL returned 404, so production activation was not attempted. Cloudflare documents that Version URLs are unavailable for Workers implementing Durable Objects; see https://developers.cloudflare.com/workers/versions-and-deployments/version-urls/.
- [Migration 46315439510](https://github.com/Znect-god/znect-all-plugins/actions/runs/46315439510) used the documented 0% version override (https://developers.cloudflare.com/workers/versions-and-deployments/version-overrides/), proved that the old artifact request failed before the update and the pinned new version succeeded. After activation both direct original reads and candidate legacy-delegated reads passed: 30 matching runs, three confirmed empty artifact lists and one nonempty list, matching nonempty text artifact content, 1904-character matching logs, and a valid assistant report. No new namespace, migration, cron, route, key rotation or CircleCI pipeline. The previous version remains the rollback target; one-time mutation route is retired after successful migration.
- [Post-migration acceptance 46315679196](https://github.com/Znect-god/znect-all-plugins/actions/runs/46315679196) passed 20/20 live auth and 17/17 isolated-session diagnostics/security checks; temporary credentials and sessions deleted and rejection verified. Legacy artifact read explicitly available. Anonymous and wrong-mode credentials denied, cross-scope and unsafe file path denied, response secrets checked, 30 identical Web/MCP run IDs and statuses, matching logs, text artifact, summary/diagnostic export. Original, pilot and public candidate health HTTP 200. No runtime source, public UI or keys changed in final documentation freeze.
- Remaining provider limitation: workflow pagination completeness cannot be proved (missing terminal cursor); observed data is marked incomplete, strict reads intentionally fail closed. Empty test result responses are verified, but a real nonempty test-result fixture and complete workflow pagination remain unverified. Only supported diagnostic text artifacts are retrieved, not arbitrary binaries.
- Release gates still open: maintainer's Android browser/file/clipboard and final visual check; actual target ChatGPT client connection (static Bearer MCP protocol tested, public OAuth unavailable); independent security and rights-holder/license/hosting review. Existing maintainer-approved ZBL-1.0 terms explicitly cover noncommercial **beta** use; do not silently extend them to stable distribution. The operator's approval of a stable version number is not independent legal clearance. Existing scheduled relay configuration retained and fixture-tested; its actual production delivery not newly invoked or certified.
- Stable `ci-bridge` remains `d954bda55614fbac248ddda3389e2d349cb4d86d`; active development `ci-bridge-dev`; no new branches, no deletion, no stable promotion before user acceptance. Preserve the prior stable and all unique work. Source package verification and GitHub-reported artifact checksums are not publisher authenticity or a legal approval.

## 30 November — Android user feedback: connection-file import

User observed that exported settings file did not restore access. Existing version-1 settings intentionally contain no credentials, while the encrypted access format does. Keep both formats, use one type-aware import action and explicit save labels, retain selected file after wrong password, use FileReader fallback, verify actual login result and normalize the public direct-provider checkbox to the saved credential kind. Add actual Chromium disk-file input round trips for public saved Web/MCP and direct Web/MCP, wrong-password retry and non-authenticating settings import. Exact CI and hosted deployment still required; physical Android retest remains open. Stable release remains held.

## 30 November — maintainer acceptance and public presentation

The maintainer accepted the interface and confirmed Android file restoration, requested public access and a brief user-oriented release description, and approved keeping both settings-only and encrypted access files. File-restoration source d0819d922ec295b4752f7bf07697124ea2136fc7 passed 576/576 Vitest and 4/4 engineering jobs [46362440553](https://github.com/Znect-god/znect-all-plugins/actions/runs/46362440553). Upload c35f395c-17df-4055-83c5-9f0a1eda6d50 preserved bindings; the immediate deployment health check was transiently unsuccessful, independent [46362847389](https://github.com/Znect-god/znect-all-plugins/actions/runs/46362847389) confirmed 20/20 live auth and 17/17 isolated-session checks on the active source with cleanup. Original Worker unchanged after the previously verified migration. Public description: [PUBLIC_1_0_0.md](PUBLIC_1_0_0.md). Add optional author-support footer with an external documentation link only; retain existing payment link, no new payment integration or commercial rights. Existing beta license remains unchanged except clarification of voluntary support. Stable source release and tag remain gated by license/rights and independent security review; external ChatGPT OAuth unverified. No new branches or product features. Footer revision requires exact CI and hosted deployment before claiming it live.


### 2026-11-30 — добровольная поддержка автора (1.0.0)
- [x] Согласованный блок в конце публичных страниц API/Web/MCP: прозрачная кнопка, бордовый #500E20 / золотой #E7C77F, два заполненных сердца, жирная надпись, стрелка и раскрытие QR.
- [x] QR получен от автора; адрес декодирован и совпадает с SUPPORT.md. Встроена компактная PNG-копия исходника (450×450, с сохранением считывания); внешний запрос за изображением не нужен. CSP разрешает только data: для изображений, остальные директивы неизменны.
- [x] Добавлена регрессия для трёх публичных страниц; не изменены API, токены, Web/MCP и механизмы сессий.
- [ ] Подтвердить полный CI, проверку в браузере/Android и публикацию проверенной ревизии по существующему release gate.

## Android Test Environment / shared workflow — 30.11.2026

[Общий регламент Znect All Information](https://github.com/Znect-god/znect-all-information/blob/main/README.md) обязателен. Bridge остаётся read-only; центральная сборка и emulator job принадлежат Znect Build/CircleCI. Подключать Web или MCP независимо, проверять существующие ключи, выбрать центральный CircleCI project Znect Build, сохранять конфигурацию. При отсутствии прямого авторизованного доступа — очищенный «Отчёт для ИИ». 
- [ ] Подтвердить реальный scoped retrieval текстовых emulator artifacts (install/launch/crash logs, UI XML при поддерживаемом типе, exit code, API/ABI, SHA) после появления CircleCI job; проверить частичные результаты, изоляцию и ограничения.
- [ ] Зафиксировать точный pipeline/job ID, source SHA и APK hash; проверить сопоставление отчёта. PNG/APK остаются через авторизованный CircleCI или ручную передачу, произвольную бинарную загрузку не добавлять в 1.0.0 без отдельного согласования.
Не менять токены, архитектуру Web/MCP, релизные статусы и production в рамках документации.

### Android smoke workflow — central handoff implementation checkpoint, 30.11.2026

Znect Build main now contains an opt-in `central-android-smoke` job. Candidate text artifacts: `android-smoke-report/ci-run.json`, `smoke-input.json`, `job-exit-code.txt`, `preflight-error.txt`, `run/smoke/crash.log`, `run/smoke/ui.xml` and per-run provenance. Verify exact artifact names, MIME/allowlist, bounds, redaction, scope, status and partial-result behavior on a real authorized run before marking integration complete. No new Bridge routes, tokens or deployments are needed for the planned text-only check if the existing adapter permits these formats. PNG/APK remain outside unverified binary transport. See [Znect Build roadmap](https://github.com/Znect-god/znect-build/blob/main/docs/ROADMAP.md). No runtime proof yet.

### UI scenario evidence — 30.11.2026

Znect Build has optional reviewed baseline/lifecycle UI profiles, with local mock test evidence only. Additional candidate text artifact paths: `android-smoke-report/ui-profile.txt`, `android-smoke-report/run/ui-scenario/scenario-result.json`, `run/ui-scenario/crash.log`, per-step `ui.xml` and `meminfo.txt` under the same report. Verify the full actual paths and scoped type/size/redaction rules on a real run; do not broaden permissions merely for the pilot. UI XML may contain app text: use only synthetic test data and authorized private access. PNG files remain outside unverified binary retrieval. No Bridge runtime change or deployment; read-only contract unchanged.

### Android Test Environment — bounded assistant summary contract (30.11.2026)

Znect Build produces `assistant-summary.json` under `android-smoke-report` for the opt-in central-android-smoke job. It carries request/workflow/build/source/recipe/APK identity, bounded evidence hashes and explicit passed/failed/incomplete status; raw logs, XML and screenshots are excluded. Local summary tests: 16/16; combined Android tools tests 52/52. Source review at `43c948587c42faf38485cf7983d0752947fc6eda` confirms existing exact listed path retrieval and bounded text read. The aggregate JUnit collector does not include this JSON automatically. Use the existing authorized exact artifact retrieval route (actual listed path and execution index, no arbitrary URL); verify complete non-truncated JSON and identity. No Bridge implementation, auth, token or deployment change.
- [ ] Confirm real artifact retrieval from an authorized Android smoke job, scope isolation and partial/failed-run handling. No emulator run or real retrieval confirmed; no release status changed. See [Znect Build roadmap](https://github.com/Znect-god/znect-build/blob/main/docs/ROADMAP.md).

## 30.11.2026 — ZNCL-1.0 licensing checkpoint

Maintainer explicitly approved replacement of ZBL-1.0 for current original CI Bridge source with [ZNCL-1.0](../LICENSE.md): non-commercial use, modification, redistribution and public hosting under attribution, notices and [permanent original-author support link](https://github.com/Znect-god/znect-all-plugins/blob/main/SUPPORT.md) conditions. Donations remain optional. All earlier evidence and older license references above describe historical revisions, not current grant terms. No retroactive license replacement. Current source package metadata and verifier updated; exact-revision native packaging/runtime CI, legal title/third-party compliance and stable publication remain pending. No new release or explicit deployment requested in this licensing change.

## 30.11.2026 — ZNCL-1.1 derivative identity checkpoint

Maintainer approved section 3.1 of [ZNCL-1.1](../LICENSE.md). Minor cosmetic forks must be identified as unofficial modifications; new standalone product identity requires documented, demonstrable substantial improvements under section 3.1. Original attribution and support remain mandatory. Non-commercial redistribution of minor changes remains permitted. ZNCL-1.0 remains at immutable revision a94ea3e2d4554bdffe5a14f5f7711e0bd5c1f36e; grants are not retroactively changed. Previous [engineering CI 46407731383](https://github.com/Znect-god/znect-all-plugins/actions/runs/46407731383) passed 3/4 jobs; unified candidate failed because check-cloudflare-template.mjs expected 18 root entries instead of 19 including SUPPORT.md. The checker now requires that file without weakening the exact inventory gate. New exact-revision CI and legal/third-party acceptance remain pending; no deployment or stable release is claimed.
