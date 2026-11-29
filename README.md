# Znect All Plugins

Общий каталог самостоятельных плагинов и интеграций Znect / Shared catalog of independent Znect plugins.

## Структура репозитория / Repository structure

**`main` — общий каталог, README и общие стандарты.** Исходники каждого плагина разрабатываются в своей ветке и своём каталоге. Ветки разных продуктов не являются версиями CI Bridge. Не переносить изменения одного плагина в другой без необходимости.

| Продукт / Product | Канонический путь / Source | Состояние / Status |
|---|---|---|
| Znect CI Bridge | [Основная разработка / develop](https://github.com/Znect-god/znect-all-plugins/tree/ci-bridge-dev/plugins/znect-ci-bridge) | 1.0.0 RC — инженерные проверки пройдены, полная приёмка ожидается |
| Znect File Bridge | [file-bridge](https://github.com/Znect-god/znect-all-plugins/tree/file-bridge/plugins/znect-file-bridge) | Android 0.1.0, сборка APK и полная приёмка ожидаются |
| Znect Screen Bridge | [feature/znect-screen-bridge-foundation](https://github.com/Znect-god/znect-all-plugins/tree/feature/znect-screen-bridge-foundation/plugins/znect-screen-bridge) | Концепт 0.1.0; исполняемого приложения нет |
| Znect Forge Module Catalog | [catalog/znect-forge](https://github.com/Znect-god/znect-all-plugins/tree/catalog/znect-forge/catalogs/znect-forge) | Каталог-шаблон, опубликованных модулей нет |

## CI Bridge: строго три ветки / Exactly three CI Bridge branches

| Роль / Role | Ветка / Branch |
|---|---|
| Предыдущая сохранённая версия / Previous baseline | [ci-bridge](https://github.com/Znect-god/znect-all-plugins/tree/ci-bridge/plugins/znect-ci-bridge) |
| Основная разработка / Development | [ci-bridge-dev](https://github.com/Znect-god/znect-all-plugins/tree/ci-bridge-dev/plugins/znect-ci-bridge) |
| Эксперименты / Experiment | [ci-bridge-experimental](https://github.com/Znect-god/znect-all-plugins/tree/ci-bridge-experimental/plugins/znect-ci-bridge) |

Один продукт, общий код. REST, MCP, Combined и Public — варианты работы и развёртывания, а не разные версии продукта. Сохранять независимые учётные данные, изоляцию и права доступа.

Не создавать ветки для отдельных исправлений, тестов, UI, CI и документации. Сохранять старые версии тегами и релизами. Экспериментальную ветку использовать повторно; после успешной проверки интегрировать изменения в основную разработку. Прежнюю стабильную версию обновлять только после полной приёмки. Новые ветки допустимы только после отдельного решения владельца для действительно нового самостоятельного продукта. Для других плагинов использовать одну уже существующую ветку; не создавать автоматически три ветки на каждый плагин.

**Текущий статус:** три постоянные ветки CI Bridge созданы. Исходники и документация продукта доступны только в них; main — каталог. История старых веток сохранена, удаление refs ещё не выполнено. [Исходный аудит](documentation/BRANCH_AUDIT_2026-11-29.md) · [Миграция и остаточные проверки](documentation/BRANCH_CONSOLIDATION_2026-11-29.md). Инженерный кандидат: [6ba2824](https://github.com/Znect-god/znect-all-plugins/commit/6ba2824813ca5abee6105a178a3d99c3ef8df32a), [четыре успешных задания CI](https://github.com/Znect-god/znect-all-plugins/actions/runs/46255654197). Новые ревизии проверены: [development — 4/4](https://github.com/Znect-god/znect-all-plugins/actions/runs/46258159643), [experimental — 4/4](https://github.com/Znect-god/znect-all-plugins/actions/runs/46258214658). Production не переключён.

## Стандарты / Standards

Каждый плагин содержит README, plugin.json, CHANGELOG, исходники, тесты (по мере разработки), лицензию или явный статус лицензирования. Статусы: prototype, in-development, testing/release candidate, stable, deprecated. Не объявлять готовность без подтверждённых проверок.

[Документация](documentation/README.md) · [Стандарт плагина](documentation/PLUGIN_STANDARD.md) · [Жизненный цикл](documentation/PLUGIN_LIFECYCLE.md) · [Участие](CONTRIBUTING.md) · [Безопасность](documentation/SECURITY.md)

## Лицензии / Licensing

Нет общей лицензии для всех плагинов. Не публиковать секреты, персональные данные, закрытые логи или материалы без прав. CI Bridge (CIBridge, через I): [Znect Beta License 1.0](https://github.com/Znect-god/znect-all-plugins/blob/ci-bridge-dev/plugins/znect-ci-bridge/LICENSE.md), некоммерческая бета; коммерческое использование требует письменного разрешения. [Реестр интеллектуальной собственности](documentation/intellectual-property/README.md). Эта лицензия не распространяется автоматически на другие плагины.

The shared main branch is an index, not a second development copy. Work in each product's designated existing branch; CI Bridge has exactly three intended active roles. Do not create per-fix branches or delete unpreserved work. See the audit for verified ancestry and outstanding deployment/PR dependencies.
