# Cibridge — каноническая структура версии 2.0

**07.12.2026 — current owner decision / действующее решение владельца.** For Znect Cibridge development, acceptance and deployment use only `ci-bridge-2.0`, path `plugins/znect-ci-bridge`; verify actual 2.0 runtime identity and authorization before reading. Astra and other agents must not automatically fall back to 1.0/Public Candidate, replay legacy requests, or develop from main/archive/old refs. If a valid 2.0 connection is unavailable, record a blocker; use only separately authorized evidence, never guess credentials. Existing live 1.0 infrastructure is not shut down by source archival; migration and rollback verification are separate release gates. External users choose their own authorized deployment. All five obsolete refs, including experimental, are frozen and prepared for later deletion, not deleted. Other projects are unaffected. [Archive and deletion queue](https://github.com/Znect-god/znect-all-plugins/blob/main/archives/cibridge/README.md).


**Историческое решение от 03.12.2026, заменённое решением от 07.12.2026.**


## 03.12.2026 — окончательная структура Cibridge 2.0

Прямое решение владельца: единственная каноническая ветка `ci-bridge-2.0`, содержащая все исходники, lockfiles, варианты Standard/MCP/Combined/Public, конфигурацию, тесты, аудит безопасности, CI и защищённые инструменты развёртывания, документацию и историю. Историческая точка консолидации `1fe12ca5cafde221b390b6e7255ac5ba0eb4afb9` сохраняется предком. Старые названия в исторических разделах относятся к прежним ревизиям и НЕ являются рабочими маршрутами. В main только общая документация и архивные снимки; не вести вторую разработку. Git не поддерживает вложенные ветки под существующим ref; эксперименты по умолчанию в каталогах этой ветки, дополнительные временные refs только при необходимости и с последующим объединением, без постоянных параллельных реализаций. Секреты и приватные отчёты остаются в защищённых хранилищах.

Перенос workflow/CI gates на точную ветку ci-bridge-2.0, без wildcard и без автоматического deployment: Cloudflare control пропускает создание ветки, требует существующее protected environment znect-cloudflare и явную переменную репозитория ZNECT_CIBRIDGE_CONTROL_BRANCH=ci-bridge-2.0 после проверки/переноса внешних привязок; старый request заменён безопасным inspect-hold. Исторические grants из предыдущих операций не повторять; проверки старых CI SHA принадлежат прежним веткам и не являются новым разрешением. Pilot bootstrap остаётся историческим механизмом, до переноса Cloudflare Git integration не запускать; текущий пилот не изменён. Существующий manifest provenance v1 проверяет исторический source_ref ci-bridge; для новой ветки отдельный проверенный центральный рецепт/receipt обязателен, не расширять доверие автоматически. Build registry identity and candidate policy должны быть согласованы отдельно без выдачи новых прав. Live 1.0.0, проверенный неактивный 2.0.0 b6990ee0, old-only lease 6ca95d01 сохранены; не повторять upload/preview. Новая CI-ревизия требует инженерной проверки. Внешние environment/Cloudflare ветки не подтверждены через доступный интерфейс; это блокер live cutover, а не повод обходить защиту.

---

# Cibridge — единая каноническая ветка версии 2.0

**03.12.2026 — новое прямое решение владельца, приоритет над прежним регламентом трёх веток.**

Весь актуальный продукт Cibridge 2.0.0 (исходники, все режимы Standard/MCP/Combined/Public, инструменты развёртывания, тесты, документация, дорожная карта, история и отчёты о проверках) ведётся в одной существующей ветке `ci-bridge-dev` репозитория Znect-god/znect-all-plugins, путь plugins/znect-ci-bridge. Это ветка версии 2.0, не вторая реализация. Не создавать новых веток для этапов, экспериментов, обновлений и исправлений. После окончания перехода оставить единственную ветку Cibridge; если владелец хочет буквальное имя `ci-bridge-2.0`, переименовать существующую ветку только после согласованного переноса всех CI/environment/Cloudflare/Build ссылок, исключив параллельную разработку. Сейчас имя ci-bridge-dev обязательно для защищённых контроллеров и CI; не ослаблять проверку ветки и не создавать пустой дубликат.

Исторические версии и уникальная история сохраняются в Git, по возможности через неизменяемые теги и релизы. Старые ветки после подтверждения сохранности и отсутствия живых ссылок подлежат удалению, а не дальнейшей разработке. Отдельная экспериментальная ветка больше не нужна. Не смешивать Cibridge с main, file-bridge и другими продуктами общего репозитория. Приватный Build inbox, секреты, токены, персональные данные и закрытые диагностические отчёты НЕ переносить в публичный Git: здесь только инструкции, безопасные агрегаты и ссылки на точные доказательства.

## Аудит пяти веток Cibridge

| Ref на момент проверки | SHA | Решение |
|---|---|---|
| ci-bridge-dev | d38134fe9d3f1d16e7ac240b72bfc4b8bce619cb | Каноническая 2.0; сохранить |
| ci-bridge | d954bda55614fbac248ddda3389e2d349cb4d86d | Предок (367 коммитов отставания, 0 уникальных); прежняя версия сохранена в истории |
| ci-bridge-experimental | 7e149d994b0b155ddf6c640697aef40d8889af35 | 49 отдельных коммитов, общий предок ace652a6; история сохраняется дополнительным родителем этой консолидации |
| deploy/cibridge-pilot-verified | 9b9f7e021e2612d5f4f9ad16d397c96ad17bb14c | Предок (321 отставание, 0 уникальных); внешние привязки ещё проверить |
| work/cibridge-setup-wizard | 9b9f7e021e2612d5f4f9ad16d397c96ad17bb14c | Тот же SHA, ноль уникальных; внешние привязки ещё проверить |

GitHub подтвердил отсутствие открытых PR. Прямое сравнение полных деревьев: актуальное 248 blobs, экспериментальное 196; 77 различающихся общих путей, 53 только в актуальной версии, единственный файл только в эксперименте — documentation/history/BRANCH_CONSOLIDATION_2026-11-29.md. Diff от общего предка до experiment изменил только этот архив и обязательный порядок итоговой приёмки; актуальная дорожная карта уже содержит этот порядок. Поэтому сохранить экспериментальную историю целиком вторым родителем и восстановить архивный файл точным blob; не копировать 77 более старых вариантов файлов поверх текущего продукта. Прежняя стабильная и обе пилотные ветки уже предки. Перед фактическим удалением повторно проверить точные heads, ancestry, PR и внешние привязки, включая GitHub protected environment и Cloudflare deploy source; доступный интерфейс GitHub не предоставляет delete-ref/rename/tag. Не объявлять удаление выполненным без фактического подтверждения.

## Проверенная контрольная точка 2.0.0

Инженерный runtime b6990ee0, 590/590 Vitest, 4/4 CI [47078888418](https://github.com/Znect-god/znect-all-plugins/actions/runs/47078888418). [47079468374](https://github.com/Znect-god/znect-all-plugins/actions/runs/47079468374) загрузка без активации. [47080612589](https://github.com/Znect-god/znect-all-plugins/actions/runs/47080612589) zero-traffic preview PASS и восстановление подтверждено; 30 запусков, 3 fixtures, 1 empty/2 nonempty artifact lists, 1 download, 4000 log chars, export checked, exact archived-policy equality. Старый активный Worker 7002604c-3354-435b-b4a7-7700ef69b5c1, новый неактивный 3bbd88c3-5a65-4339-a6f5-4810a6d6e1d4, подтверждённая новая old-only lease 6ca95d01-134d-4cc7-ae93-c93453e33c60. Все три health HTTP200. Не повторять upload/preview. Пять зарегистрированных маршрутов, 0 bound, 0 shared-main; source attribution unverified. Миграция отправителей/политики, публичный Worker, авторитетная Build-приёмка и независимые release gates остаются открытыми. Эта документационная консолидация не меняет runtime или облако.

---

## Исторический регламент 29–30.11.2026 (заменён решением 03.12.2026)


Утверждено владельцем 29.11.2026. Применяется к CI Bridge, а не к чужим модулям общего репозитория.

| Роль | Существующая ветка | Назначение |
|---|---|---|
| Старая / stable | ci-bridge | Не изменять при консолидации; прежний код и возможность отката |
| Основная / develop | ci-bridge-dev | Единственная активная разработка 1.0.0, один продукт |
| Эксперимент / experiment | ci-bridge-experimental | Повторно используемая ветка экспериментов; синхронизация с develop перед новым экспериментом |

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
- [ ] Integrate or explicitly reject unique changes in docs/Cibridge-beta-license, docs/Cibridge-release-audit, docs/Cibridge-catalog-sync, docs/znect-ip-register, work/cibridge-multiproject-relay, work/cibridge-public-existing-tokens, work/cibridge-public-single-token. Theme already has new allowlisted persistence; confirm equivalent tests, not wholesale old file replacement. Support and fail-closed relay are transferred in this consolidation.
- [ ] Reconcile PR #28, #29, #30, #34, #35, #36 and verify external Cloudflare branch bindings. Do not close/delete based on ancestry alone.
- [ ] Exact native CI, package checksums, independent live read tests, external MCP and Android acceptance, rollback. Do not claim a finished 1.0.0 before acceptance.
- [ ] Sync reusable experiment with accepted develop after preserving its tip. Delete only verified obsolete CI Bridge branches, keeping all other modules.
- [ ] Record final branch inventory and stable/develop/experiment SHAs.

No deletion or release has been performed by this checkpoint. No new branches.

## 29.11 — current branch audit
10 refs remain: seven permanent branches, `work/ci-bridge-pipeline-observation-ui` (zero unique commits, remove after external binding check), and `deploy/cibridge-pilot-verified` / `work/cibridge-setup-wizard` (identical pilot SHA; keep until Cloudflare bindings confirmed). All old divergent histories anchored at 9f6b63b525f4255dd7b2b8da44cb240f13dd6df1. PRs retired; zero open PRs. Exact development and experimental CI passed 4/4 each; live acceptance remains open. See issue #40.

### Verified current development
The development candidate 49bb8a2d70c67212d0c0e6a78f47feaf224dfc0c passed all four engineering jobs; experiment was synchronized at 92e10d14f0edca1caae3f04f640fc4e2b23c30af, retaining the archival parents. No new branches created. The remaining pipeline-observation-ui head is reachable from current development, both pilot refs share one head. Runtime binding verification remains a distinct gate.

## 30.11 — functional freeze
Both hosted candidate and original compatibility Worker use verified runtime source f4c5af29b3acff735896c6674560b8fecb4126d1. Existing ci-bridge stable (d954bda55614fbac248ddda3389e2d349cb4d86d) remains unchanged until maintainer acceptance. No branch deletion or forced updates. Source-only deployment controls are separate from accepted runtime and not new product branches.


### 03.12.2026 — verified branch migration acceptance

Canonical ci-bridge-2.0 exact tested commit e1120d367210aee9ec329ee68f2168dff27b0a2e, tree d7f70bc0e9142fce4f938284591dd5f26fb03547. [47086542346](https://github.com/Znect-god/znect-all-plugins/actions/runs/47086542346) all 4/4 jobs SUCCESS, 590/590 Vitest in 47 files, dependency audit zero reported, Standard/MCP and unified candidate including local Worker/Chromium fixtures. [47086542364](https://github.com/Znect-god/znect-all-plugins/actions/runs/47086542364) cloud control SKIPPED on creation as designed; no cloud mutation. Tree comparison 249→249 files, zero missing; all five old branch tips verified ancestors (ahead=0); main [8879021191bad84c906a2807d1584dd526e10711](https://github.com/Znect-god/znect-all-plugins/commit/8879021191bad84c906a2807d1584dd526e10711) holds three exact historical full trees, documentation index, canonical links and default manual dispatcher. Build registry only Cibridge source_ref migrated [9ec3a9df](https://github.com/Znect-god/znect-build/commit/9ec3a9df3a33f9c9551e5164abed30e18d4166f0), disabled build permissions unchanged, inactive policy candidates aligned [31f2043d](https://github.com/Znect-god/znect-build/commit/31f2043d93865e14364b3e99420358f9d93bea9d), workspace and retirement list [086e7ccf](https://github.com/Znect-god/znect-all-information/commit/086e7ccf25804e6eaf6840868d55d31cbf838d69), AI Core MEM-201. No other product ref or live policy modified.

**Remaining external cutover:** inspect existing GitHub environment znect-cloudflare deployment-branch policies and actual Cloudflare Git/build source bindings for public, original and pilot. The accessible connector cannot read or modify environment policies or delete refs; do not infer absence. Transfer only required branch selection to ci-bridge-2.0, preserve existing secrets and exact permission limits; set repository Actions variable ZNECT_CIBRIDGE_CONTROL_BRANCH=ci-bridge-2.0 only after confirmed protected environment policy. Pilot has separate explicit opt-in ZNECT_CIBRIDGE_PILOT_BRANCH; keep inactive unless independently approved. First new control request read-only and unique, confirm health/identity; do not replay uploaded/previewed 2.0 grants or historic deployment. After verified bindings/ancestry/no open PR, retire ci-bridge, ci-bridge-dev, ci-bridge-experimental, deploy/cibridge-pilot-verified, work/cibridge-setup-wizard via authorized interface. No deletion until external checks. Historical archive trees and receipts remain reachable. Continue exact product policy migration, public Worker 2.0 and authoritative acceptance. Source migration PASS is not stable release; live 1.0.0 remains active. This checkpoint is documentation-only, no new runtime change, no rerun required just to record evidence.


### 03.12.2026 — окончательное уточнение владельца: сохранить experiments

Действующий регламент, приоритет над более ранними указаниями: main — документация и архивы; ci-bridge-2.0 — единственный канонический актуальный исходник; ci-bridge-experimental — единственная постоянная дополнительная ветка экспериментов, НЕ кандидат на удаление. Перед новым экспериментом сверить tip, внешние привязки и уникальные изменения, синхронизировать с актуальной 2.0 без потери истории; после тестов и аудита интегрировать принятый результат обратно в 2.0. Не создавать дополнительные постоянные ветки. Экспериментальная ветка не получает Cloudflare deployment или секреты; существующие protected controls остаются только для 2.0. При необходимости инженерного CI эксперимента использовать отдельный безопасный non-deploy маршрут. Пока экспериментальный ref не изменён и не запускается: текущий tip 7e149d994b0b155ddf6c640697aef40d8889af35 уже предок 2.0. Это не параллельный стабильный продукт.

Кандидаты на удаление: ci-bridge (d954bda55614fbac248ddda3389e2d349cb4d86d), ci-bridge-dev (1fe12ca5cafde221b390b6e7255ac5ba0eb4afb9), deploy/cibridge-pilot-verified и work/cibridge-setup-wizard (оба 9b9f7e021e2612d5f4f9ad16d397c96ad17bb14c). Все уникальные commits сохранены в истории 2.0; 03.12 open PR=0, heads повторно сверены. Удалять только после проверки/переноса внешних GitHub environment и Cloudflare source bindings. Доступный интерфейс не подтверждает эти внешние настройки и не поддерживает delete-ref. Физических удалений нет. Остальные продукты не затрагивать. Исторический список из пяти refs выше заменён этим списком из четырёх. Live и runtime не изменены.
