# CI Bridge — постоянный регламент трёх веток

Утверждено владельцем 29.11.2026. Применяется к CI Bridge, а не к чужим модулям общего репозитория.

| Роль | Существующая ветка | Назначение |
|---|---|---|
| Старая / stable | ci-bridge | Не изменять при консолидации; прежний код и возможность отката |
| Основная / develop | work/cibridge-public-direct-circleci | Единственная активная разработка 1.0.0, один продукт |
| Эксперимент / experiment | work/cibridge-public-sessions | Повторно используемая ветка экспериментов; синхронизация с develop перед новым экспериментом |

Не создавать дополнительных веток для исправлений, этапов, UI, CI и тестов. Выполнять аудит, тестирование, интеграцию и обновление документации в этих трёх ролях. Исторические версии и уникальные старые commits сохранять тегами/релизами и проверяемыми резервными копиями. Не удалять ветку с непринятым уникальным кодом, действующим PR, связью с deployment или без сохранённого проверенного объекта Git. После принятия эксперимента перенести проверенный код в develop; stable обновлять только после полной приёмки.

Основной исходник: plugins/znect-ci-bridge. REST, MCP, Combined и Public — варианты развёртывания одного продукта с общим кодом, а не параллельные версии. Не объединять пользовательские и операторские credentials/namespace/relay. Public остаётся изолированным. CI инженерный, без автоматического deployment. Не менять production без проверки точной ревизии, миграции и отката.

Репозиторий znect-all-plugins является общим: main, file-bridge, catalog/znect-forge, feature/znect-screen-bridge-foundation и относящиеся к другим продуктам изменения нельзя удалять в рамках задачи CI Bridge. Цель — ровно три активные ветки CI Bridge. Для ровно трёх веток во всём репозитории сначала требуется отдельное решение по общему каталогу и другим продуктам.

## Исходная точка
Stable: d954bda55614fbac248ddda3389e2d349cb4d86d.
Develop before consolidation: eccb938edb786e32a9d34c25f154d2eee89467c5.
Experiment before sync: 7310987407ad9c4d8840bf4a32556600dab7a251.
Verified pilot historical checkpoint: 9b9f7e021e2612d5f4f9ad16d397c96ad17bb14c (do not delete while deployment references it).
Native full CI on development revision pending. Local 63 relay + 5 pilot gate tests and 7 isolated transpiled relay gate checks are not equivalent to full runtime acceptance.

## Remaining work before deletion
- [ ] Preserve every branch tip as durable verified tag or complete Git bundle, including unique divergences; compare content, not only ancestry.
- [ ] Integrate or explicitly reject unique changes in docs/cybridge-beta-license, docs/cybridge-release-audit, docs/cybridge-catalog-sync, docs/znect-ip-register, work/cibridge-multiproject-relay, work/cibridge-public-existing-tokens, work/cibridge-public-single-token. Theme already has new allowlisted persistence; confirm equivalent tests, not wholesale old file replacement. Support and fail-closed relay are transferred in this consolidation.
- [ ] Reconcile PR #28, #29, #30, #34, #35, #36 and verify external Cloudflare branch bindings. Do not close/delete based on ancestry alone.
- [ ] Exact native CI, package checksums, independent live read tests, external MCP and Android acceptance, rollback. Do not claim a finished 1.0.0 before acceptance.
- [ ] Sync reusable experiment with accepted develop after preserving its tip. Delete only verified obsolete CI Bridge branches, keeping all other modules.
- [ ] Record final branch inventory and stable/develop/experiment SHAs.

No deletion or release has been performed by this checkpoint. No new branches.
