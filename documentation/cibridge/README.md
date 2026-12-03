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

## Статус

2.0.0 — инженерный кандидат, прежний публичный 1.0.0 работает. Exact runtime b6990ee0: 590 тестов, 4/4 engineering CI, cloud upload и zero-traffic preview PASS, verified rollback. Новая ветка создана со всеми зависимостями и историей; проверка переноса [47086542346](https://github.com/Znect-god/znect-all-plugins/actions/runs/47086542346). Cloudflare control при создании ветки SKIPPED [47086542364](https://github.com/Znect-god/znect-all-plugins/actions/runs/47086542364). Для будущей облачной мутации необходима проверенная миграция внешней привязки, не обходить protected environment. До выполнения criteria не объявлять выпуск. Не переносить секреты и private Build inbox в main.


### Уточнение владельца 03.12.2026

[ci-bridge-2.0](https://github.com/Znect-god/znect-all-plugins/tree/ci-bridge-2.0) — единственный актуальный исходник; [ci-bridge-experimental](https://github.com/Znect-god/znect-all-plugins/tree/ci-bridge-experimental) — сохраняемая единственная экспериментальная ветка, синхронизировать с 2.0 перед следующим экспериментом, принятые изменения интегрировать обратно. Main — документы и архивы. Удаление разрешено по решению владельца только для ci-bridge, ci-bridge-dev, deploy/cibridge-pilot-verified, work/cibridge-setup-wizard после проверки внешних привязок; история сохранена, внешние привязки ещё не подтверждены. Не трогать экспериментальную ветку и refs остальных продуктов. Никаких изменений облака или удаления в этом коммите.
