# Znect All Plugins

## Основное обязательное правило Znect — разработка → Build → администратор (01.12.2026)

**Приоритет над любыми прежними требованиями приёмки отдельных этапов.** Сначала полностью завершить весь согласованный объём разработки текущей версии; сохранять исходники, тесты, коммиты и контрольные точки. Не запускать отдельные полные сборки/приёмки каждого этапа; точечные инженерные проверки при необходимости допустимы. Затем самостоятельно провести итоговую комплексную инженерную приёмку в существующей виртуальной среде Znect Build (авторизованный автономный CircleCI, Cibridge — обязательный первичный read-only канал результатов): сборка, аудит, функциональность, интеграции, интерфейс, безопасность, производительность, регрессия по применимости. Для Android — внутренний APK и эмулятор. Разобрать результаты, исправить все выявленные ошибки, оптимизировать и повторять затронутые проверки до подтверждённого успеха. FAIL/NOT RUN/неизвестный результат блокируют передачу. **Только после успешной внутренней приёмки и устранения всех выявленных дефектов передать готовый продукт владельцу для тестирования как администратору.** Замечания администратора возвращают продукт в цикл исправлений и Build. Релиз — после одобрения администратора и действующих release gates. Сохранять доказательства и AI Core; не перекладывать инженерную диагностику на владельца. Исторические результаты и ветки сохранять; это изменение документации не является разрешением на запуск сборки. [Канонический регламент](https://github.com/Znect-god/znect-all-information/blob/main/development/STAGE_ACCEPTANCE.md). Для сторонних пользователей инфраструктурных продуктов правило относится только к разработке Znect.


## Обязательный регламент Znect — разработка → Build → администратор (01.12.2026)

[Действующий общий регламент](https://github.com/Znect-god/znect-all-information/blob/main/development/STAGE_ACCEPTANCE.md) имеет приоритет над прежними указаниями о приёмке каждого этапа. Сначала полностью реализовать все согласованные этапы текущей разработки и подготовить тесты; сохранять прогресс в рабочей ветке. Не запускать полную сборку, эмулятор и комплексные тесты после каждого этапа. Затем самостоятельно провести единую инженерную приёмку в виртуальной среде Znect Build / CircleCI, получать доказательства через Cibridge, исправлять выявленные ошибки, оптимизировать и повторять необходимые проверки до подтверждённого качества. Только после этого передать продукт владельцу для заключительного администраторского тестирования; выпуск — после его одобрения и обязательных release gates. Локальная минимальная проверка допустима при конкретном блокере; не считать реализацию принятой без доказательств. Старые записи сохраняют исторические результаты, но не определяют новый порядок. Правило внутреннее для Znect; не меняет чужие процессы, авторизацию, объём версии или ветки. Документ сам не запускает CI.


Общий каталог самостоятельных плагинов и интеграций Znect / Shared catalog of independent Znect plugins.

[♥ Поддержать автора / Support the author](SUPPORT.md)

## Структура репозитория / Repository structure

**`main` — общий каталог, README и общие стандарты.** Исходники каждого плагина разрабатываются в своей ветке и своём каталоге. Ветки разных продуктов не являются версиями CI Bridge. Не переносить изменения одного плагина в другой без необходимости.

| Продукт / Product | Канонический путь / Source | Состояние / Status |
|---|---|---|
| Znect CI Bridge | [Открыть мост / Open](https://znect-ci-bridge-public-candidate.znect699.workers.dev/) · [Описание и инструкция / Guide](https://github.com/Znect-god/znect-all-plugins/blob/ci-bridge-dev/plugins/znect-ci-bridge/documentation/PUBLIC_1_0_0.md) | 1.0.0 — публичный доступ, исходники ZNCL-1.1 |
| Znect File Bridge | [file-bridge](https://github.com/Znect-god/znect-all-plugins/tree/file-bridge/plugins/znect-file-bridge) | Android 0.1.0, сборка APK и полная приёмка ожидаются |
| Znect Screen Bridge | [feature/znect-screen-bridge-foundation](https://github.com/Znect-god/znect-all-plugins/tree/feature/znect-screen-bridge-foundation/plugins/znect-screen-bridge) | Концепт 0.1.0; исполняемого приложения нет |
| Znect Forge Module Catalog | [Канонический каталог Forge / canonical Forge catalog](https://github.com/Znect-god/znect-forge/tree/work/0.7.0-finish-daedric-workshop/catalogs/znect-forge) · [исторический шаблон / historical template](https://github.com/Znect-god/znect-all-plugins/tree/08b34e767f99db8f3e734a7c3be55becae4b6785/catalogs/znect-forge) | Каноническая разработка перенесена в репозиторий Forge; прежний шаблон не является рабочим подписанным каталогом. Оригинальная история сохранена в main без восстановления старого каталога; исходная ветка сохранена до проверки внешних привязок. Опубликованных модулей нет. / Development moved to Forge; this is not a live signed catalog. |
| Znect AI Template | [Универсальный шаблон / Universal template](https://github.com/Znect-god/znect-all-plugins/tree/ci-bridge-dev/plugins/znect-ci-bridge/templates/znect-ai) · [README FOR AI](https://github.com/Znect-god/znect-all-plugins/blob/ci-bridge-dev/plugins/znect-ci-bridge/templates/znect-ai/README_FOR_AI.md) | 0.1.0 — настройка собственных подключений и проектов; не готовое подключение |

## Znect CI Bridge 1.0.0

Мост для чтения данных CircleCI: сборки, логи, текстовые артефакты и отчёты для ИИ. [Как пользоваться и журнал изменений](https://github.com/Znect-god/znect-all-plugins/blob/ci-bridge-dev/plugins/znect-ci-bridge/documentation/PUBLIC_1_0_0.md) · [Добровольная поддержка автора](https://github.com/Znect-god/znect-all-plugins/blob/ci-bridge-dev/plugins/znect-ci-bridge/SUPPORT.md).

Проверенные сценарии приняты владельцем. Текущие исходники по ZNCL-1.1: некоммерческое распространение и публичный хостинг с сохранением авторства и ссылки на поддержку. Стабильная поставка и проверка прав/зависимостей остаются отдельным этапом. / Current source under ZNCL-1.1; stable package and rights verification pending.

## CI Bridge: строго три ветки / Exactly three CI Bridge branches

| Роль / Role | Ветка / Branch |
|---|---|
| Предыдущая сохранённая версия / Previous baseline | [ci-bridge](https://github.com/Znect-god/znect-all-plugins/tree/ci-bridge/plugins/znect-ci-bridge) |
| Основная разработка / Development | [ci-bridge-dev](https://github.com/Znect-god/znect-all-plugins/tree/ci-bridge-dev/plugins/znect-ci-bridge) |
| Эксперименты / Experiment | [ci-bridge-experimental](https://github.com/Znect-god/znect-all-plugins/tree/ci-bridge-experimental/plugins/znect-ci-bridge) |

Один продукт, общий код. REST, MCP, Combined и Public — варианты работы и развёртывания, а не разные версии продукта. Сохранять независимые учётные данные, изоляцию и права доступа.

Не создавать ветки для отдельных исправлений, тестов, UI, CI и документации. Сохранять существующие канонические ветки версий; теги и релизы дополняют их. Для CI Bridge действуют три уже выделенные роли. Экспериментальную ветку использовать повторно; после успешной проверки интегрировать изменения в основную разработку. Прежнюю стабильную версию обновлять только после полной приёмки. Новые ветки допустимы только после отдельного решения владельца для действительно нового самостоятельного продукта. Для остальных плагинов использовать единственную рабочую версию и отдельную повторно используемую экспериментальную ветку при наличии активной реализации. Screen Bridge пока концепция; пустые ветки не создавать.

**Статус структуры (30.11.2026):** 9 веток, из них 7 постоянных: общий main, три роли CI Bridge, File Bridge, File Bridge experiments и Screen Bridge. Устаревший pipeline-observation-ui удалён; его история сохранена. Два одинаковых pilot/setup refs остаются до проверки Cloudflare. [Повторная серверная приёмка после удаления: PASS](https://github.com/Znect-god/znect-all-plugins/actions/runs/46507351034). `ci-bridge` — прежняя 0.1.0; `ci-bridge-dev` — единственная актуальная 1.0.0; `ci-bridge-experimental` сохраняет архивную историю, синхронизация с актуальным кодом ожидает проверки внешних привязок. Не переносить действующие токены между окружениями. [Актуальный межрепозиторный реестр §24](https://github.com/Znect-god/znect-all-information/blob/main/research/CLEANUP_REGISTER.md). Прежняя статистика — историческая. [Актуальный аудит и результаты](documentation/BRANCH_CONSOLIDATION_2026-11-29.md). CI Bridge 1.0.0 RC: [точная ревизия ace652a](https://github.com/Znect-god/znect-all-plugins/commit/ace652a698ffad87d59dc96c74a166caabac2373), [CI 4/4, 503/503 тестов](https://github.com/Znect-god/znect-all-plugins/actions/runs/46261338671). Три остаточные ветки требуют проверки внешних привязок; Исторические сведения о ветках; последующая hosted-приёмка 1.0.0: [576/576 инженерных тестов](https://github.com/Znect-god/znect-all-plugins/actions/runs/46362440553), [20/20 + 17/17 серверных проверок](https://github.com/Znect-god/znect-all-plugins/actions/runs/46362847389). Стабильная публикация исходников остаётся отдельной задачей.

## Стандарты / Standards

Каждый плагин содержит README, plugin.json, CHANGELOG, исходники, тесты (по мере разработки), лицензию или явный статус лицензирования. Статусы: prototype, in-development, testing/release candidate, stable, deprecated. Не объявлять готовность без подтверждённых проверок.

[Документация](documentation/README.md) · [Стандарт плагина](documentation/PLUGIN_STANDARD.md) · [Жизненный цикл](documentation/PLUGIN_LIFECYCLE.md) · [Участие](CONTRIBUTING.md) · [Безопасность](documentation/SECURITY.md)

## Лицензии / Licensing

Нет общей лицензии для всех плагинов. Не публиковать секреты, персональные данные, закрытые логи или материалы без прав. CI Bridge (CIBridge, через I): [Znect Non-Commercial License 1.1 (ZNCL-1.1)](https://github.com/Znect-god/znect-all-plugins/blob/ci-bridge-dev/plugins/znect-ci-bridge/LICENSE.md): некоммерческое использование, изменение, распространение и публичное размещение разрешены с сохранением авторства, уведомлений и ссылки на [поддержку первоначального автора](SUPPORT.md). Незначительные модификации обозначаются как неофициальные; самостоятельное название требует доказуемого существенного улучшения (§ 3.1). Пожертвования добровольны. Коммерческое использование требует письменного разрешения. [Реестр интеллектуальной собственности](documentation/intellectual-property/README.md). Эта лицензия не распространяется автоматически на другие плагины.

The shared main branch is an index, not a second development copy. Work in each product's designated existing branch; CI Bridge has exactly three intended active roles. Do not create per-fix branches or delete unpreserved work. See the audit for verified ancestry and outstanding deployment/PR dependencies.

## Вход для разработки File Bridge

**File Bridge 0.1.0** — единственный текущий исходник в `file-bridge`, [дорожная карта](https://github.com/Znect-god/znect-all-plugins/blob/file-bridge/plugins/znect-file-bridge/ROADMAP.md). [file-bridge-experimental](https://github.com/Znect-god/znect-all-plugins/tree/file-bridge-experimental) — отдельная ветка экспериментов, точная исходная ревизия `4619cdf1cf1031c397430d227cbbe3f8005c47f4`. Не разрабатывать основной File Bridge из веток CI Bridge и не переносить результаты экспериментов в main. Общий каталог сохраняет shared support/template и ручной default workflow до проверки потребителей. [AGENTS](AGENTS.md) — маршрут по продуктам.
