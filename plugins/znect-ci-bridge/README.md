# Znect CI Bridge — 2.0.0 (engineering candidate)

**12.12.2026 — будущая версия 3.0 (HOLD):** [план мониторинга кредитов и авторизованного запуска сборок CircleCI](documentation/EXPANSION_3_0_PLAN.md), интеграция с будущим Znect Build. Не активирует разработку и не меняет текущую read-only 2.0 или публичные лимиты. В 3.0 планируется отдельный выключенный по умолчанию шлюз запуска, независимый от ключей чтения. Точный billing balance не считать подтверждённым без поддерживаемого источника.

**07.12.2026 — current owner decision / действующее решение владельца.** For Znect Cibridge development, acceptance and deployment use only `ci-bridge-2.0`, path `plugins/znect-ci-bridge`; verify actual 2.0 runtime identity and authorization before reading. Astra and other agents must not automatically fall back to 1.0/Public Candidate, replay legacy requests, or develop from main/archive/old refs. If a valid 2.0 connection is unavailable, record a blocker; use only separately authorized evidence, never guess credentials. Existing live 1.0 infrastructure is not shut down by source archival; migration and rollback verification are separate release gates. External users choose their own authorized deployment. All five obsolete refs, including experimental, are frozen and prepared for later deletion, not deleted. Other projects are unaffected. [Archive and deletion queue](https://github.com/Znect-god/znect-all-plugins/blob/main/archives/cibridge/README.md).


**Разработка расширенной 2.0 (04.12.2026):** [утверждённая дорожная карта E1–E9](documentation/EXPANSION_2_0.md) · [дизайн Light/Dark/Necromantis](documentation/DESIGN_2_0.md). E1: исходный код правил интеллектуальной диагностики, опциональные REST/MCP и ручной экспорт реализованы, точечные проверки ядра пройдены. E2: сравнение сборок и ограниченная история реализованы в исходниках; проверка идентичности и диагностических координат усилена, новые интеграционные fixtures ещё не исполнены. E3: чтение больших логов реализовано, компактный AI-протокол и дельты открыты. Далее центр проектов и безопасности, GitHub Actions наряду с CircleCI. Интеграционные проверки и окончательная приёмка открыты. Рабочий 1.0 сохраняется. Единая итоговая приёмка после всего функционала.


**Cibridge 2.0.0 — кандидат исходного кода, не опубликованный релиз.** Действующая размещённая версия 1.0.0 и её ключи не изменены. [Критерии выпуска 2.0.0](documentation/RELEASE_2_0_0.md).

**Настройка через ИИ / AI setup:** [Полная универсальная инструкция Cibridge 2.0 / Complete AI guide](README_FOR_AI.md) · [Optional Znect AI Template](templates/znect-ai/README.md). Передайте инструкцию своему ИИ. Используйте собственные разрешённые проекты и CI; инфраструктура автора и шаблон не обязательны. / Give these instructions to your AI assistant; configure your own secure connection.

**Мост между CircleCI и ИИ.** Просматривайте сборки, диагностируйте ошибки, получайте доступные логи и текстовые артефакты, готовьте отчёты для ИИ. Работает с вашими собственными проектами и не изменяет сборки.

**[Руководство 2.0 / 2.0 guide](documentation/START_HERE.md)** · [Поддержка автора / Support the author](SUPPORT.md)

**Лицензия / License: [ZNCL-1.1](LICENSE.md).** [Реестр технологических разработок / Technology attribution register](LICENSE.md#appendix-a--znect-ci-bridge-technology-and-attribution-register) · [IP record](IP_RECORD.json). Разрешены некоммерческое использование, изменения, распространение и публичное размещение при сохранении лицензии, указании первоначального автора и ссылки на [поддержку автора](https://github.com/Znect-god/znect-all-plugins/blob/main/SUPPORT.md). Пожертвования добровольны; коммерческое использование — только по письменному разрешению. / Non-commercial use, modification, redistribution and public hosting permitted subject to license notices, original attribution and the permanent support link.

Техническая приёмка владельцем завершена для проверенных сценариев; отдельная приёмка стабильной сборки, права и соблюдение сторонних лицензий остаются открытыми.

---

**One bridge for your own CircleCI projects.** Read CI run status, workflows, failed job logs, test reports and supported text artifacts from a browser or a compatible AI client. No Znect-specific build repository, application, or AI subscription is required. CIBridge observes your existing CI; it does not trigger or modify builds.

Version **1.0.0 — deployed and functionally verified hosted version; maintainer accepted the tested flows; stable source publication remains gated.**

The maintainer-approved ZNCL-1.1 permits non-commercial modification, redistribution and public hosting under the stated conditions. Business and client work require prior written permission. Actual package, rights and dependency compliance remain separate release gates. Technical identifiers `znect-ci-bridge`, single development branch `ci-bridge-2.0`, historical refs retained temporarily, and existing deployment URLs remain unchanged.

## Start here

New to CI? The [beginner quick-start and AI connection guide](documentation/START_HERE.md#быстрый-старт--для-тех-кто-впервые-пользуется-мостом) explains account websites, token creation, saving configuration, manual AI reports and direct MCP connections. Use only the verified hosted hostname, or your own trusted instance.


**[Универсальная инструкция / Universal setup and user guide (Russian)](documentation/START_HERE.md)** — install, configure your own CircleCI projects, deploy, connect, diagnose failures, export reports, update and recover. Includes both connection modes and the combined Worker option.

- **Standard:** independent Cloudflare Worker, authenticated REST and browser dashboard, signed webhook inbox, user-reviewed JSON reports. No MCP dependency.
- **MCP:** independent Node.js server for compatible clients; local STDIO and loopback HTTP. Remote HTTPS/OAuth is an engineering candidate requiring deployment and client acceptance. No Cloudflare dependency.
- **Combined Worker:** both browser modes in one service with separate access tokens; maintained for compatibility.

**Public hosting candidate:** a separate Worker with no registration, per-user encrypted expiring sessions, project discovery, separate web/MCP keys and a copyable bilingual AI setup tutor. See [public sessions](documentation/PUBLIC_SESSIONS.md) and [1.0.0 release gates](documentation/RELEASE_1_0_0.md). The [hosted candidate](https://znect-ci-bridge-public-candidate.znect699.workers.dev/) is enabled for public access under the previously verified hosted terms; current source uses ZNCL-1.1; the self-hosted template still disables routes by default. Existing self-hosted modes remain independent.

Each self-hosted operator configures their own project registry, hosting and credentials. If an instance is already deployed, obtain its trusted address and appropriate access token from your administrator. Do not enter credentials on an unknown instance. The existing self-hosted service is intended for trusted users of one registry; use the separate public-session architecture for isolated users only after acceptance.

**[Offline Setup Wizard (candidate)](documentation/SETUP_WIZARD.md)** — prepare or safely edit a project registry locally, without entering tokens; complex entries are preserved. Deployment and live connection acceptance remain separate.

**[Cloudflare Standard template (candidate)](documentation/CLOUDFLARE_TEMPLATE.md)** — stage an independent deployment root offline; actual Cloudflare installation and public button remain gated.

**[Combined interactive template (candidate)](documentation/CLOUDFLARE_TEMPLATE.md)** — both modes in a single self-hosted Worker, no scheduled relay or implicit project; live acceptance pending.

## Hosted candidate / Проверка размещённого моста

- [Main setup / Основная страница](https://znect-ci-bridge-public-candidate.znect699.workers.dev/).
- [Web / Без MCP](https://znect-ci-bridge-public-candidate.znect699.workers.dev/connect/web) and [MCP](https://znect-ci-bridge-public-candidate.znect699.workers.dev/connect/mcp). Existing original keys work; no need to recreate them.
- Use your own CircleCI PAT only on the trusted main page to discover projects and create independent Web/MCP keys. Never put tokens in URLs or chat. If valid PAT access suddenly yields no projects, verify the GitHub authorization of the CircleCI integration.
- Старые ключи работают через обновлённый оригинальный Worker. При необходимости используйте свой токен CircleCI только на основной странице для поиска проектов и создания отдельных ключей. Не передавайте ключи в чат. При действующем токене и пустом списке проверьте доступ GitHub к проектам через интеграцию CircleCI.
- Exact hosted tests: [post-migration 20/20 auth and 17/17 session checks](https://github.com/Znect-god/znect-all-plugins/actions/runs/46315679196), [original migration](https://github.com/Znect-god/znect-all-plugins/actions/runs/46315439510). The workflow total may remain unknown when CircleCI omits a terminal cursor; this is explicitly reported, not silently treated as a complete diagnostic. Stable distribution still requires the remaining release gates.

## Install from a verified source

From the plugin root with Node 22.18+ (Node 22 series), prepare the unified source candidate with `node scripts/stage-product.mjs /tmp/znect-bridge`. The output contains PRODUCT.json, both optional runtime packages, documentation, LICENSE.md and THIRD_PARTY_NOTICES.md, and checksums; no dependencies, credentials or automatic deployment.

To prepare only one mode:

- `node scripts/stage-edition.mjs standard /tmp/znect-standard`
- `node scripts/stage-edition.mjs mcp /tmp/znect-mcp`

Use a fresh absolute directory outside the checkout. Verify the source and distribution according to START_HERE.md. In each selected staging directory: `npm ci`, `npm run check`. Standard: `npm run dry-run` before an authorized deployment. MCP: `npm run stdio` or `npm run http` only after secure environment setup; loopback HTTP must not be publicly exposed. Do not send secrets in chat or commit them.

## Evidence and limitations

Historical engineering baseline: [3704b33 / CI 45957244163](https://github.com/Znect-god/znect-all-plugins/actions/runs/45957244163), five jobs passed, 393 core and 62 relay tests, 315 independent Standard and 62 relay tests, 11 standalone MCP tests. npm audit reported zero vulnerabilities in the checked inventories. Source candidate and both Worker bundle metadata artifacts were retained. These are engineering results, not exact-revision live acceptance. A previous combined Worker deployment and selected live CircleCI reads were confirmed. Full independent production acceptance, external AI OAuth and automatic private report relay remain pending. A compatible AI client is optional; ordinary JSON export is available without MCP. Non-commercial beta license terms are approved; external distribution and public release remain pending.

## License — non-commercial (ZNCL-1.1)

[Znect Non-Commercial License 1.1 (ZNCL-1.1)](LICENSE.md) permits non-commercial use, modification, redistribution and public hosting of covered original material subject to retained license/notices, original attribution and the permanent support link. Minor cosmetic forks must be identified as unofficial modifications; new standalone product identity requires documented, demonstrable substantial improvements under section 3.1. Original attribution and support remain mandatory. Donations are voluntary; commercial use requires prior written permission. This is source-available, not open-source. [Copyright](COPYRIGHT.md), [Authors](AUTHORS.md), [Provenance](PROVENANCE.md) and [Third-party notices](THIRD_PARTY_NOTICES.md) document scope and limitations. Actual package and rights verification remain separate release gates. Previously granted rights are unchanged.

## Reference and maintainers

- [Registry format](documentation/PROJECT_REGISTRY.md)
- [Architecture](documentation/UNIFIED_PRODUCT_ARCHITECTURE.md)
- [MCP remote acceptance](documentation/MCP_REMOTE_ACCEPTANCE.md)
- [Recovery](documentation/RECOVERY_AND_ROLLBACK.md)
- [Engineering acceptance matrix](documentation/RELEASE_ACCEPTANCE_MATRIX.md)
- [Internal Znect operations (maintainers only; not required for users)](documentation/ZNECT_INTERNAL_OPERATIONS.md)

Never trigger/retry/cancel/approve CircleCI from Bridge; deployment and provider settings changes require the operator's authorization.

Browser access portability: see [Saved connections](documentation/SAVED_CONNECTIONS.md). No provider or setup secret is exported.

Project discovery (candidate): in hosted setup or project management, use the CircleCI token to enumerate visible organizations and select projects. Optional organization/Pipelines links scope discovery; manual entry remains available. Discovery is read-only and does not change the registry until the user checks and saves. Existing first-run and changed-project verification limit is 10 per operation. Opaque CircleCI slugs require an explicit GitHub repository URL when one cannot be derived; unsupported or missing slugs remain manual. A common Znect Build project is one CircleCI project, not automatically separate Forge/Pro scopes.

## Project maintenance / Разработка

[Single canonical 2.0 branch and verified history consolidation](documentation/BRANCH_POLICY.md). All current Cibridge development is on ci-bridge-2.0; legacy refs are retained only until safe retirement. The development candidate is not a production release.

[Voluntary support / Добровольная поддержка](SUPPORT.md).

Current verified evidence is recorded in [issue #40](https://github.com/Znect-god/znect-all-plugins/issues/40); the canonical public build entrypoint and deployment hold are documented in [PUBLIC_STAGING.md](documentation/PUBLIC_STAGING.md). Hosted authorization and live acceptance passed; stable source distribution remains gated.

## Autonomous CircleCI / обязательный регламент ИИ (01.12.2026)

Обязательный [регламент автономного CI для ИИ](documentation/AUTONOMOUS_CIRCLECI_FOR_AI.md): записать маршрут запуска и правила Cibridge во всех актуальных картах и AI-инструкциях; перечитывать при возобновлении. Cibridge read-only, запуск через отдельный авторизованный CircleCI API/CLI или проверенный GitHub push-trigger. Без повторных ручных команд владельца в разрешённом объёме. Mandatory for AI developers: persist and reuse the verified dispatch route and read-only Cibridge evidence workflow in active roadmaps and AI instructions. Не считать подготовку документа реальным запуском.


## 03.12.2026 — окончательная структура Cibridge 2.0

Прямое решение владельца: единственная каноническая ветка `ci-bridge-2.0`, содержащая все исходники, lockfiles, варианты Standard/MCP/Combined/Public, конфигурацию, тесты, аудит безопасности, CI и защищённые инструменты развёртывания, документацию и историю. Историческая точка консолидации `1fe12ca5cafde221b390b6e7255ac5ba0eb4afb9` сохраняется предком. Старые названия в исторических разделах относятся к прежним ревизиям и НЕ являются рабочими маршрутами. В main только общая документация и архивные снимки; не вести вторую разработку. Git не поддерживает вложенные ветки под существующим ref; эксперименты по умолчанию в каталогах этой ветки, дополнительные временные refs только при необходимости и с последующим объединением, без постоянных параллельных реализаций. Секреты и приватные отчёты остаются в защищённых хранилищах.

Перенос workflow/CI gates на точную ветку ci-bridge-2.0, без wildcard и без автоматического deployment: Cloudflare control пропускает создание ветки, требует существующее protected environment znect-cloudflare и явную переменную репозитория ZNECT_CIBRIDGE_CONTROL_BRANCH=ci-bridge-2.0 после проверки/переноса внешних привязок; старый request заменён безопасным inspect-hold. Исторические grants из предыдущих операций не повторять; проверки старых CI SHA принадлежат прежним веткам и не являются новым разрешением. Pilot bootstrap остаётся историческим механизмом, до переноса Cloudflare Git integration не запускать; текущий пилот не изменён. Существующий manifest provenance v1 проверяет исторический source_ref ci-bridge; для новой ветки отдельный проверенный центральный рецепт/receipt обязателен, не расширять доверие автоматически. Build registry identity and candidate policy должны быть согласованы отдельно без выдачи новых прав. Live 1.0.0, проверенный неактивный 2.0.0 b6990ee0, old-only lease 6ca95d01 сохранены; не повторять upload/preview. Новая CI-ревизия требует инженерной проверки. Внешние environment/Cloudflare ветки не подтверждены через доступный интерфейс; это блокер live cutover, а не повод обходить защиту.


### 03.12.2026 — окончательное уточнение владельца: сохранить experiments

Действующий регламент, приоритет над более ранними указаниями: main — документация и архивы; ci-bridge-2.0 — единственный канонический актуальный исходник; ci-bridge-experimental — единственная постоянная дополнительная ветка экспериментов, НЕ кандидат на удаление. Перед новым экспериментом сверить tip, внешние привязки и уникальные изменения, синхронизировать с актуальной 2.0 без потери истории; после тестов и аудита интегрировать принятый результат обратно в 2.0. Не создавать дополнительные постоянные ветки. Экспериментальная ветка не получает Cloudflare deployment или секреты; существующие protected controls остаются только для 2.0. При необходимости инженерного CI эксперимента использовать отдельный безопасный non-deploy маршрут. Пока экспериментальный ref не изменён и не запускается: текущий tip 7e149d994b0b155ddf6c640697aef40d8889af35 уже предок 2.0. Это не параллельный стабильный продукт.

Кандидаты на удаление: ci-bridge (d954bda55614fbac248ddda3389e2d349cb4d86d), ci-bridge-dev (1fe12ca5cafde221b390b6e7255ac5ba0eb4afb9), deploy/cibridge-pilot-verified и work/cibridge-setup-wizard (оба 9b9f7e021e2612d5f4f9ad16d397c96ad17bb14c). Все уникальные commits сохранены в истории 2.0; 03.12 open PR=0, heads повторно сверены. Удалять только после проверки/переноса внешних GitHub environment и Cloudflare source bindings. Доступный интерфейс не подтверждает эти внешние настройки и не поддерживает delete-ref. Физических удалений нет. Остальные продукты не затрагивать. Исторический список из пяти refs выше заменён этим списком из четырёх. Live и runtime не изменены.

## Technology licensing and author contact

The [separate technology license](TECHNOLOGY_LICENSE.md) contains the register, source/guide directory, prior ZTAL-1.0 grant and prospective ZTAL-1.1 anti-cloning terms. [Exact catalog](TECHNOLOGY_CATALOG.json) · [Integration guides](documentation/technologies/README.md) · [Public author comments](https://github.com/Znect-god/znect-all-plugins/issues/41). Whole-product ZNCL-1.1 remains unchanged. Prior grants cannot be restricted retroactively.
