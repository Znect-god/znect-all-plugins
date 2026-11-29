# Аудит веток Znect All Plugins — 29.11.2026

Снимок перед изменением каталога: 49 веток, из них 45 относятся к CI Bridge, 3 к другим продуктам/каталогу, 1 общий main. Цель: 3 активные ветки CI Bridge, общий main и по одной действующей ветке других самостоятельных проектов (7 веток всего при текущем составе). Новых веток не создавать.

## Оставить: 7

| Ветка | SHA на момент аудита | Роль |
|---|---|---|
| `catalog/znect-forge` | `08b34e767f99db8f3e734a7c3be55becae4b6785` | Отдельный каталог модулей Forge |
| `ci-bridge` | `d954bda55614fbac248ddda3389e2d349cb4d86d` | Старая версия 0.1.0; исходный снимок |
| `feature/znect-screen-bridge-foundation` | `077ea62547fe774fe94c6baa17bdb985343db2a4` | Отдельный концепт плагина, пока только документация |
| `file-bridge` | `4619cdf1cf1031c397430d227cbbe3f8005c47f4` | Отдельный плагин Android |
| `main` | `aef27df2096ec74c79dc48b598a08b8161bc6c2e` | Общий каталог — не рабочая ветка плагина |
| `work/cibridge-public-direct-circleci` | `6ba2824813ca5abee6105a178a3d99c3ef8df32a` | Единственная основная разработка 1.0.0 RC |
| `work/cibridge-public-sessions` | `7310987407ad9c4d8840bf4a32556600dab7a251` | Единственный эксперимент; PR #36 открыт, синхронизация после приёмки |

## Кандидаты на удаление: 30

Для каждой подтверждено, что её вершина является предком eccb938edb786e32a9d34c25f154d2eee89467c5, который является родителем текущего develop 6ba2824813ca5abee6105a178a3d99c3ef8df32a. Уникальных коммитов вне истории develop нет. Это подтверждает сохранность истории Git, но не гарантирует, что внешние службы не привязаны к имени ветки. **Перед удалением** сверить актуальный SHA, открытые PR, Cloudflare Workers Builds, CI и внешние ссылки. Если внешних привязок нет и SHA не изменился, ветку можно удалить без отдельного слияния. Не удалять автоматически по шаблону имени. Желательно создать архивный тег или проверяемый Git bundle.

| Ветка | SHA на момент аудита | Статус |
|---|---|---|
| `docs/cybridge-znect-beta-license` | `5db87b0180b9a8b3fc30805be82424d605696e4f` | Предок develop; кандидат после проверки внешних привязок |
| `fix/relay-build-diagnostic-codes` | `da901463a562c3eac154d232526c270888066cee` | Предок develop; кандидат после проверки внешних привязок |
| `work/ci-bridge-acceptance-polish` | `00aef14ca0ac3e8e22b0bb3fc51ba244809a85ba` | Предок develop; кандидат после проверки внешних привязок |
| `work/ci-bridge-deploy-receipts` | `abcf859d39ef742d0ac2ce09da772a76b86196bd` | Предок develop; кандидат после проверки внешних привязок |
| `work/ci-bridge-fast-dashboard-connect` | `fb2e4b64e0fa791f61e6089dc83707a7b8b7a4f3` | Предок develop; кандидат после проверки внешних привязок |
| `work/ci-bridge-interactive-diagnostics` | `7e36915b5c3de757584b80be3e1e84f2349f1dfa` | Предок develop; кандидат после проверки внешних привязок |
| `work/ci-bridge-mcp-detail-scroll` | `0a3db5b0d9f584dd119ea28a5cf77e8b2afb78a9` | Предок develop; кандидат после проверки внешних привязок |
| `work/ci-bridge-mcp-rendered-scroll` | `16d76423c3e085f2d17bb664fba457ef87a08b50` | Предок develop; кандидат после проверки внешних привязок |
| `work/ci-bridge-mode-panel` | `ed4df985d725ab43ca6fba244a7f060ae10684e9` | Предок develop; кандидат после проверки внешних привязок |
| `work/ci-bridge-partial-run-details` | `cb10c27859f3dbce06630c7ce232b2ce6ad15898` | Предок develop; кандидат после проверки внешних привязок |
| `work/ci-bridge-pipeline-error-observation` | `b9858e19f27260ad0e9bc34da89f591179b62d13` | Предок develop; кандидат после проверки внешних привязок |
| `work/ci-bridge-pipeline-observation-ui` | `c5cc361c7b6a772d46d0337bfd4d1800ce1a5b71` | Предок develop; кандидат после проверки внешних привязок |
| `work/ci-bridge-private-request-inbox` | `719a10286f6d7446cf589bdf056c6cf66f855954` | Предок develop; кандидат после проверки внешних привязок |
| `work/ci-bridge-step-labels` | `10f399664099e624fd7ba11fdc23937aba631d4f` | Предок develop; кандидат после проверки внешних привязок |
| `work/ci-bridge-terminal-phase-guard` | `b9da73a314b45ef43319fc1972d2454dcbce70cf` | Предок develop; кандидат после проверки внешних привязок |
| `work/ci-bridge-verified-job-execution` | `b52c8532de9d01249ddd03c3e3282f757eb90a33` | Предок develop; кандидат после проверки внешних привязок |
| `work/ci-bridge-verified-partial-workflows` | `41701bd892fa3634a93bc54b36dc9fb15c59a689` | Предок develop; кандидат после проверки внешних привязок |
| `work/cibridge-configured-relay` | `c58b4f3f7f3c3925f3806217ad73da0f912f1d7f` | Предок develop; кандидат после проверки внешних привязок |
| `work/cibridge-public-auth-audit` | `8bffd2f6846a4cd98ffdb26134f2f8b4a5f8800d` | Предок develop; кандидат после проверки внешних привязок |
| `work/cibridge-public-existing-key-import` | `7310987407ad9c4d8840bf4a32556600dab7a251` | Предок develop; кандидат после проверки внешних привязок |
| `work/cibridge-public-independent-login` | `0ebf6767dd4a91b628b44f994bcb9537cd61620b` | Предок develop; кандидат после проверки внешних привязок |
| `work/cibridge-public-key-copy` | `dea0beb0e65429e9669d959d45aff2a5d7e273c5` | Предок develop; кандидат после проверки внешних привязок |
| `work/cibridge-public-key-generator` | `692962c6372d0092294af162fc16c0544d00b6e1` | Предок develop; кандидат после проверки внешних привязок |
| `work/cibridge-public-key-management` | `1791f85921cca864f75cd5c4b6a2d47007f41941` | Предок develop; кандидат после проверки внешних привязок |
| `work/cibridge-public-manual-restore` | `ffef219879ed452f2feae48ab8ad4e9c31937828` | Предок develop; кандидат после проверки внешних привязок |
| `work/cibridge-public-mcp-manual` | `48d21c8757365c77fcf22e6cfa1d843a2d4b681b` | Предок develop; кандидат после проверки внешних привязок |
| `work/cibridge-public-nav-placement` | `01e7b120ff359ec7f55f81ad4887cafae5445b95` | Предок develop; кандидат после проверки внешних привязок |
| `work/cibridge-public-navigation` | `4d84e82648f9b1d7e3826edc9c059c813fcb3886` | Предок develop; кандидат после проверки внешних привязок |
| `work/cibridge-public-recovery` | `ef95aff272d65ab1c2a69b81504f42885f9a4350` | Предок develop; кандидат после проверки внешних привязок |
| `work/cibridge-public-save-confirmation` | `0f47061f3743250f94f4f28996d958255a399c5f` | Предок develop; кандидат после проверки внешних привязок |

## Пока не удалять: 12

| Ветка | SHA на момент аудита | Причина |
|---|---|---|
| `deploy/cibridge-pilot-verified` | `9b9f7e021e2612d5f4f9ad16d397c96ad17bb14c` | Проверенный пилот; подтвердить привязку Cloudflare и перенести перед удалением |
| `docs/cibridge-znect-support` | `0ccaa9d22c43236200a7d33c100b8b466cf1f48d` | PR #28; текст SUPPORT перенесён, остальное сверить |
| `docs/cybridge-beta-license` | `d4906408605cc46f1a4ca13db070fee6032f0c65` | Уникальные правки лицензии и упаковки |
| `docs/cybridge-catalog-sync` | `356b71c5844e00eb7c8812b38ef50205977f346a` | PR #30; уникальные изменения каталога |
| `docs/cybridge-release-audit` | `d44d62c62fd473122aabb68bdbb347e0b03ec951` | PR #29; уникальная документация и упаковка |
| `docs/znect-ip-register` | `899c635a9cb760e41f4ed6163bdc985d2c50da6a` | Уникальные изменения общего реестра прав |
| `fix/ci-bridge-persistent-theme` | `2fe01c2f625ddafc4a5e0066eaefa1ab6943298a` | Старая реализация темы; проверить эквивалентность и регрессии |
| `work/ci-bridge-public-beta` | `5d22a0b5b4a41e9cf08bb308e08feab4001b8b51` | PR #34; защита relay перенесена, руководство/приёмка ещё требуют сверки |
| `work/cibridge-multiproject-relay` | `08d9012c5f786f3a03f9582110e415fdfbb5a71c` | Уникальные изменения маршрутизации и тестов; проверить против нового configured relay |
| `work/cibridge-public-existing-tokens` | `eafd7efb42b9ba3b71741740b2bc3f9523f5faee` | Уникальный альтернативный режим двух существующих CircleCI токенов |
| `work/cibridge-public-single-token` | `79d218e72db11c13d510a0352bd2645fe8f480a0` | Альтернативный UI одного CircleCI токена; не заменять новую реализацию вслепую |
| `work/cibridge-setup-wizard` | `9b9f7e021e2612d5f4f9ad16d397c96ad17bb14c` | Тот же SHA, что pilot; открытые PR #35 и base PR #36 |

## Проверка нового кандидата CI Bridge
Коммит [6ba2824813ca5abee6105a178a3d99c3ef8df32a](https://github.com/Znect-god/znect-all-plugins/commit/6ba2824813ca5abee6105a178a3d99c3ef8df32a).
[Actions 46255654197](https://github.com/Znect-god/znect-all-plugins/actions/runs/46255654197): все 4 задания завершены успешно (TypeScript/Vitest/audit/Worker dry-run, independent Standard, independent MCP, unified verified source candidate).
Это не приёмка реального развёртывания, OAuth/MCP внешнего клиента или Android и не подтверждение права на распространение. Старая версия не изменена, production не переключён.

## Порядок завершения
1. Сохранить уникальные коммиты и проанализировать их фактические изменения. Не считать непринятый код объединённым.
2. Проверить и перенести внешние привязки, урегулировать PR #28, #29, #30, #34, #35, #36.
3. После проверок синхронизировать experiment с develop, не потеряв его историю. Перед удалением проверить имена и SHA ещё раз.
4. Удалять только подтверждённые устаревшие ветки через GitHub UI или авторизованный Git. Доступный коннектор не имеет операции удаления веток или создания тегов; фактическое удаление не проводилось.
5. Обновить список после очистки. Ветку main не считать одной из трёх веток CI Bridge.

[Список веток GitHub](https://github.com/Znect-god/znect-all-plugins/branches)
