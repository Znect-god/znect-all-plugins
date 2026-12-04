# Cibridge — документация и навигация

03.12.2026. Единственная рабочая ветка: [ci-bridge-2.0](https://github.com/Znect-god/znect-all-plugins/tree/ci-bridge-2.0/plugins/znect-ci-bridge/). Main — каталог и архив, не второй исходник.

| Раздел | Актуальный документ |
|---|---|
| Вводная и настройка | [README](https://github.com/Znect-god/znect-all-plugins/blob/ci-bridge-2.0/plugins/znect-ci-bridge/README.md) · [START_HERE](https://github.com/Znect-god/znect-all-plugins/blob/ci-bridge-2.0/plugins/znect-ci-bridge/documentation/START_HERE.md) |
| Для ИИ | [README_FOR_AI](https://github.com/Znect-god/znect-all-plugins/blob/ci-bridge-2.0/plugins/znect-ci-bridge/README_FOR_AI.md) · [Автономный CI](https://github.com/Znect-god/znect-all-plugins/blob/ci-bridge-2.0/plugins/znect-ci-bridge/documentation/AUTONOMOUS_CIRCLECI_FOR_AI.md) |
| Архитектура | [Unified architecture](https://github.com/Znect-god/znect-all-plugins/blob/ci-bridge-2.0/plugins/znect-ci-bridge/documentation/UNIFIED_PRODUCT_ARCHITECTURE.md) |
| Текущая дорожная карта | [Implementation roadmap](https://github.com/Znect-god/znect-all-plugins/blob/ci-bridge-2.0/plugins/znect-ci-bridge/documentation/IMPLEMENTATION_ROADMAP.md) |
| Безопасность | [Security review](https://github.com/Znect-god/znect-all-plugins/blob/ci-bridge-2.0/plugins/znect-ci-bridge/documentation/SECURITY_REVIEW.md) |
| Приёмка 2.0 | [Release criteria](https://github.com/Znect-god/znect-all-plugins/blob/ci-bridge-2.0/plugins/znect-ci-bridge/documentation/RELEASE_2_0_0.md) · [Acceptance matrix](https://github.com/Znect-god/znect-all-plugins/blob/ci-bridge-2.0/plugins/znect-ci-bridge/documentation/RELEASE_ACCEPTANCE_MATRIX.md) |
| Ветки | [Branch policy](https://github.com/Znect-god/znect-all-plugins/blob/ci-bridge-2.0/plugins/znect-ci-bridge/documentation/BRANCH_POLICY.md) |
| Лицензия | [LICENSE](https://github.com/Znect-god/znect-all-plugins/blob/ci-bridge-2.0/plugins/znect-ci-bridge/LICENSE.md) |
| История | [Архивы](../../archives/cibridge/README.md) |

## Команда «работай через Cibridge Public 1.0» — 04.12.2026
Использовать существующий авторизованный **Public Candidate 1.0.0**, origin https://znect-ci-bridge-public-candidate.znect699.workers.dev/. Обновление больших журналов активировано и проверено. Точный активный public source [32b18c7a](https://github.com/Znect-god/znect-all-plugins/commit/32b18c7ac1b18e43fbdd69fde8b4be2838c90745), original [ae2f6f0a](https://github.com/Znect-god/znect-all-plugins/commit/ae2f6f0a9cbbef3b6bfecf8254539b43756d84aa); обе версии 1.0.0. [Облачная проверка](https://github.com/Znect-god/znect-all-plugins/actions/runs/47305847840) подтверждает старый ключ и независимый CircleCI PAT на реальном историческом логе 5 541 860 нормализованных единиц / 47 942 строки, ответ около 17 КБ. Режим view=scan до 7 МиБ полученного потока; view=tail/range по необходимости. Не считать provider_response_eof доказательством исходной полной записи.

Продуктовый исполнитель использует мост только как инструмент, не разрабатывает его, не читает исходники и не тратит квоту на его проверки. Для OpenMW SE и центральных Build jobs использовать [узкий Web-reader через GitHub](https://github.com/Znect-god/morrowind-builds/blob/work/openmw-se-engine-integration/OpenMW-SE/docs/CONTINUE.md), если прямое авторизованное подключение отсутствует. Reader автоматически запрашивает scan, публикует только безопасные числа и категории. Технический ref транспорта не означает рабочую версию продукта. Другие проекты — только их собственный разрешённый scope. Не повторять сборки ради журналов, не передавать секреты в чат.

[Точная история обновления и ограничения](https://github.com/Znect-god/znect-all-plugins/blob/ci-bridge-2.0/plugins/znect-ci-bridge/documentation/PUBLIC_1_0_LOG_MAINTENANCE.md). Разработка 2.0 продолжается отдельно, без активации. Никаких дополнительных веток или grants.

## Статус

2.0.0 — инженерный кандидат, прежний публичный 1.0.0 работает. Exact runtime b6990ee0: 590 тестов, 4/4 engineering CI, cloud upload и zero-traffic preview PASS, verified rollback. Новая ветка создана со всеми зависимостями и историей; проверка переноса [47086542346](https://github.com/Znect-god/znect-all-plugins/actions/runs/47086542346). Cloudflare control при создании ветки SKIPPED [47086542364](https://github.com/Znect-god/znect-all-plugins/actions/runs/47086542364). Для будущей облачной мутации необходима проверенная миграция внешней привязки, не обходить protected environment. До выполнения criteria не объявлять выпуск. Не переносить секреты и private Build inbox в main.


### Уточнение владельца 03.12.2026

[ci-bridge-2.0](https://github.com/Znect-god/znect-all-plugins/tree/ci-bridge-2.0) — единственный актуальный исходник; [ci-bridge-experimental](https://github.com/Znect-god/znect-all-plugins/tree/ci-bridge-experimental) — сохраняемая единственная экспериментальная ветка, синхронизировать с 2.0 перед следующим экспериментом, принятые изменения интегрировать обратно. Main — документы и архивы. Удаление разрешено по решению владельца только для ci-bridge, ci-bridge-dev, deploy/cibridge-pilot-verified, work/cibridge-setup-wizard после проверки внешних привязок; история сохранена, внешние привязки ещё не подтверждены. Не трогать экспериментальную ветку и refs остальных продуктов. Никаких изменений облака или удаления в этом коммите.


### 03.12.2026 — приоритет: полноценная 2.0, только затем удаление веток

Прямое решение владельца: сохранять все четыре старые Cibridge refs до подтверждённой полной работоспособности и приёмки 2.0, даже если ancestry/external bindings уже проверены. ci-bridge-experimental сохраняется постоянно. [Точный проверенный source f0649cb2](https://github.com/Znect-god/znect-all-plugins/commit/f0649cb2791872bb20cdce168ba9843c9d2347f0), [engineering CI 47088989287](https://github.com/Znect-god/znect-all-plugins/actions/runs/47088989287) 4/4 PASS, 590/590 Vitest, новый public zero-traffic controller + auth regression PASS, dependency audit zero. Старый generic deploy/auto-promotion исключён. Раздельные public_upload и public_preview требуют точные leases/SHA; фактическая активация не разрешена до приёмки. Новая проверка protected branch [47089512603](https://github.com/Znect-god/znect-all-plugins/actions/runs/47089512603) SKIPPED, source request-only head 56f1ec6ca384fe69f856b7ed41676a3058be9248. Требуются проверенные environment/Cloudflare bindings и Actions variable ZNECT_CIBRIDGE_CONTROL_BRANCH=ci-bridge-2.0. Не менять текущие ключи/permissions, не повторять старые grants. Public 2.0 hosted preview/storage compatibility, product policy migration, authoritative Build и release acceptance ещё не подтверждены. Активную версию не меняли. Checkpoint AI Core MEM-201. Сохранить exact tested source → request-only diff до новой облачной операции; запись доказательства в main не меняет source SHA.
