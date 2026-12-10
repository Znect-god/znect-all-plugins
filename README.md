# Znect All Plugins

## 10.12.2026 — актуальное решение владельца: структура веток CI Bridge

Только для CI Bridge: `ci-bridge-2.0` — единственная рабочая ветка и источник развёртывания; `ci-bridge-experimental` — единственная резервная ветка экспериментов над 2.0 (синхронизировать с рабочей перед началом эксперимента, не развёртывать в production, после проверок интегрировать результаты в 2.0); `main` — общий каталог, документация и архивы. Новых веток не создавать. Остальные проекты и их ветки не менять. Устаревшие `ci-bridge`, `ci-bridge-dev`, `deploy/cibridge-pilot-verified`, `work/cibridge-setup-wizard` предназначены к удалению после проверки внешних привязок; это не отключение облачного сервиса и не отмена release gates. Старый снимок experimental сохраняется в архиве. 3.0 остаётся только backlog. Решение заменяет прежнюю очередь удаления experimental от 07.12.

Аудит 10.12: четыре удаляемых refs совпадают с архивными деревьями; 6 уникальных коммитов dev уже сохранены прямым родителем main-коммита a3d7694268773f5c0f7ad65d84adc51f22407da5. Нет открытых PR и активных GitHub Actions на момент проверки. Build registry указывает ci-bridge-2.0; доступные активные GitHub workflows не требуют прежних веток. Внешние Cloudflare/GitHub environment branch policies полностью не проверены (connector не предоставил environments); удаление refs через имеющийся GitHub connector недоступно. Не считать удаление выполненным до фактической проверки списка веток.


## Пять обязательных принципов продуктов Znect — 04.12.2026

[Обязательный стандарт Znect](https://github.com/Znect-god/znect-all-information/blob/main/development/PRODUCT_PRINCIPLES.md): узнаваемость, удобство, многофункциональность, коммерческая привлекательность (по назначению) и техническое качество. Оценивать при проектировании, разработке, ревью и итоговой приёмке, фиксировать применимые критерии и доказательства в действующей дорожной карте и iCore. Cibridge и остальные плагины: ясные контракты, понятная диагностика, ценность интеграций, безопасность и минимальные ресурсы. Публичная бесплатная лицензия Cibridge и запрет коммерческого использования сохраняются. Формула: простота снаружи, широкие возможности внутри, узнаваемый характер во всём продукте. Стандарт дополняет действующие лицензии, scope, релизные gates и дорожные карты, не вводит автоматически оплату, новые функции или ветки.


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
| Cibridge 2.0 | [Рабочая ветка и исходники](https://github.com/Znect-god/znect-all-plugins/tree/ci-bridge-2.0/plugins/znect-ci-bridge) · [Документация](documentation/cibridge/README.md) | 2.0.0 — инженерный кандидат; 1.0 — архив |
| Znect File Bridge | [file-bridge](https://github.com/Znect-god/znect-all-plugins/tree/file-bridge/plugins/znect-file-bridge) | Android 0.1.0, сборка APK и полная приёмка ожидаются |
| Znect Screen Bridge | [feature/znect-screen-bridge-foundation](https://github.com/Znect-god/znect-all-plugins/tree/feature/znect-screen-bridge-foundation/plugins/znect-screen-bridge) | Концепт 0.1.0; исполняемого приложения нет |
| Znect Forge Module Catalog | [Канонический каталог Forge / canonical Forge catalog](https://github.com/Znect-god/znect-forge/tree/work/0.7.0-finish-daedric-workshop/catalogs/znect-forge) · [исторический шаблон / historical template](https://github.com/Znect-god/znect-all-plugins/tree/08b34e767f99db8f3e734a7c3be55becae4b6785/catalogs/znect-forge) | Каноническая разработка перенесена в репозиторий Forge; прежний шаблон не является рабочим подписанным каталогом. Оригинальная история сохранена в main без восстановления старого каталога; исходная ветка сохранена до проверки внешних привязок. Опубликованных модулей нет. / Development moved to Forge; this is not a live signed catalog. |
| Znect AI Template | [Универсальный шаблон / Universal template](https://github.com/Znect-god/znect-all-plugins/tree/ci-bridge-2.0/plugins/znect-ci-bridge/templates/znect-ai) · [README FOR AI](https://github.com/Znect-god/znect-all-plugins/blob/ci-bridge-2.0/plugins/znect-ci-bridge/templates/znect-ai/README_FOR_AI.md) | 0.1.0 — настройка собственных подключений и проектов; не готовое подключение |

## Znect CI Bridge 1.0.0

Мост для чтения данных CircleCI: сборки, логи, текстовые артефакты и отчёты для ИИ. [Как пользоваться и журнал изменений](https://github.com/Znect-god/znect-all-plugins/blob/ci-bridge-2.0/plugins/znect-ci-bridge/documentation/PUBLIC_1_0_0.md) · [Добровольная поддержка автора](https://github.com/Znect-god/znect-all-plugins/blob/ci-bridge-2.0/plugins/znect-ci-bridge/SUPPORT.md).

Проверенные сценарии приняты владельцем. Текущие исходники по ZNCL-1.1: некоммерческое распространение и публичный хостинг с сохранением авторства и ссылки на поддержку. Стабильная поставка и проверка прав/зависимостей остаются отдельным этапом. / Current source under ZNCL-1.1; stable package and rights verification pending.

## Cibridge — единая ветка 2.0

- [Cibridge 2.0 — весь проект, исходники, CI, тесты, зависимости и безопасность](https://github.com/Znect-god/znect-all-plugins/tree/ci-bridge-2.0/plugins/znect-ci-bridge/) — единственная рабочая ветка (кандидат, не объявлен стабильным).
- [Архив версий Cibridge](archives/cibridge/README.md) — сохранённые точные Git-снимки 0.1.0 и 1.0.0, включая настройки сборки, исторические документы и исходники. Не использовать как рабочие ветки.
- [Документация Cibridge](documentation/cibridge/README.md) — единый вход в инструкции, дорожную карту, аудит и правила релиза.

Четыре устаревшие ветки подготовлены к удалению; ci-bridge-experimental сохранена только для экспериментов 2.0; единственная рабочая ветка — ci-bridge-2.0. Другие продукты не менять.

## Стандарты / Standards

Каждый плагин содержит README, plugin.json, CHANGELOG, исходники, тесты (по мере разработки), лицензию или явный статус лицензирования. Статусы: prototype, in-development, testing/release candidate, stable, deprecated. Не объявлять готовность без подтверждённых проверок.

[Документация](documentation/README.md) · [Стандарт плагина](documentation/PLUGIN_STANDARD.md) · [Жизненный цикл](documentation/PLUGIN_LIFECYCLE.md) · [Участие](CONTRIBUTING.md) · [Безопасность](documentation/SECURITY.md)

## Лицензии / Licensing

Нет общей лицензии для всех плагинов. Не публиковать секреты, персональные данные, закрытые логи или материалы без прав. CI Bridge (CIBridge, через I): [Znect Non-Commercial License 1.1 (ZNCL-1.1)](https://github.com/Znect-god/znect-all-plugins/blob/ci-bridge-2.0/plugins/znect-ci-bridge/LICENSE.md): некоммерческое использование, изменение, распространение и публичное размещение разрешены с сохранением авторства, уведомлений и ссылки на [поддержку первоначального автора](SUPPORT.md). Незначительные модификации обозначаются как неофициальные; самостоятельное название требует доказуемого существенного улучшения (§ 3.1). Пожертвования добровольны. Коммерческое использование требует письменного разрешения. [Реестр интеллектуальной собственности](documentation/intellectual-property/README.md). Эта лицензия не распространяется автоматически на другие плагины.

The shared main branch is an index, not a second development copy. Work in each product's designated existing branch; Cibridge has a single canonical development branch ci-bridge-2.0; historical sources are archived. Do not create per-fix branches or delete unpreserved work. See the audit for verified ancestry and outstanding deployment/PR dependencies.

## Вход для разработки File Bridge

**File Bridge 0.1.0** — единственный текущий исходник в `file-bridge`, [дорожная карта](https://github.com/Znect-god/znect-all-plugins/blob/file-bridge/plugins/znect-file-bridge/ROADMAP.md). [file-bridge-experimental](https://github.com/Znect-god/znect-all-plugins/tree/file-bridge-experimental) — отдельная ветка экспериментов, точная исходная ревизия `4619cdf1cf1031c397430d227cbbe3f8005c47f4`. Не разрабатывать основной File Bridge из веток CI Bridge и не переносить результаты экспериментов в main. Общий каталог сохраняет shared support/template и ручной default workflow до проверки потребителей. [AGENTS](AGENTS.md) — маршрут по продуктам.


### Действующее решение владельца 07.12.2026

Единственный рабочий исходник Cibridge: `ci-bridge-2.0`, experimental — резерв для экспериментов 2.0; четыре прочих старых refs — к удалению после проверки привязок. 1.0 — только архив; не использовать как автоматический маршрут разработки, диагностики или deployment. Не отключать старый live сервис до проверенного cutover. См. [архив и очередь](archives/cibridge/README.md).