# Cibridge — критерии следующего крупного релиза

03.12.2026. Исходный инженерный кандидат имеет синхронизированную версию 2.0.0; размещённый ранее Worker остаётся 1.0.0. Публикация и активация только после выполнения критериев. Номер сам по себе не подтверждает релиз.

## Обоснование

Разделение физического CI-провайдера и логического продукта, обязательная точная идентичность запроса для новых привязанных маршрутов, поддержка проверенных одноразовых рецептов общей ветки, независимая сверка run/revision, безопасное обновление и откат. Новый строгий контракт привязанных маршрутов требует согласованной миграции отправителей; это существенное изменение, а не косметическое обновление. Старый Web/MCP интерфейс и существующие ключи должны остаться совместимыми.

## Подтверждено

- [47063199685](https://github.com/Znect-god/znect-all-plugins/actions/runs/47063199685): все четыре задания инженерной регрессии.
- [47064087179](https://github.com/Znect-god/znect-all-plugins/actions/runs/47064087179): новая версия прошла проверку при 0% трафика; точное каноническое равенство архивной и действующей политики, проверка 30 запусков, трёх контрольных заданий, артефактов, журнала и экспорта. Старая версия восстановлена, три health HTTP200. Новый подтверждённый old-only deployment 9430531f-fbb5-452e-ae79-a2f76b267265. Кандидат b58f4438-91e5-4c9e-9548-2f6f436ceae9, исходник f9bcd931fb1f1a42dab71eaeb891c4ef133fbf38, activated=false.
- Частный кандидат политики Build: 92953a797035802a434efaa31cb413a498a25964. Пять привязанных маршрутов и один контрольный shared-main с проверенным историческим одноразовым рецептом. 1 корректный синтетический запрос, 8 подмен отклонены, срок действия проверен. Не запускать старый рецепт; не считать статическую проверку реальным исполнением или разрешением сборки.

## Обязательные открытые критерии

1. Миграция всех известных отправителей диагностических запросов на точные product/source/ref/path/run/recipe pins; не отключать действующие интеграции вслепую. Проверить обратную совместимость legacy и отсутствие новых разрешений на сборки.
2. Для API-рецептов, используемых разными продуктами при одном SHA, независимое подтверждение точной идентичности запуска и исходников. При недостатке доказательств — явно неопределённое происхождение, без угадывания. Не выдавать запрошенный продукт за реально исполненный.
3. Проверка реальной миграции политики: сохранение всех пяти зарегистрированных маршрутов, закрытый отчётный репозиторий, действующие секреты и безопасный откат. Доказанное равенство архива позволяет готовить миграцию, но не означает её применение. Не применять исторический тестовый pin как постоянное разрешение.
4. Синхронизация версии в root/Standard/MCP manifests и lockfiles, runtime identity, release_target в staging, тесты идентичности и документация. Не менять версии протоколов, зависимостей или тестовых клиентов автоматически. Сохранить историю 1.0.0 и лицензию.
5. Точная CI финального source SHA, проверка пакетов и публичного шаблона, повторная облачная приёмка только изменённого релизного кандидата; безопасная активация, контроль прежних ключей и новых подключений, проверка отчётов и rollback. Финальный статус публикации, реальные клиентские/Android ограничения и результаты отдельно. Не считать старые проверки доказательством нового SHA.

Никаких дополнительных веток, дублирующих продуктов или сборок ради тестовых данных. Рабочая ветка ci-bridge-dev. До полного выполнения критериев 2.0.0 — цель, а не выпущенная версия.

### Подготовка отправителей

Добавлен общий offline CLI подготовки точного диагностического запроса в root/Standard, с повторным использованием действующего parser/revision verifier. Формат и инструкция в AUTONOMOUS_CIRCLECI_FOR_AI.md. Это не автоматическая миграция всех отправителей и не доказательство происхождения исходников. До live policy migration проверить реальных отправителей; CI новой ревизии ожидается.

### Общий API-рецепт

Добавлен opt-in api_bindings с точным подтверждением параметров запуска по существующему scoped pipeline GET. При отсутствии полей публикация отклоняется. Это подтверждает параметры запроса, не исполнение исходников. Реальная доступность параметров, источник исполнения, отправители и миграция политики остаются открытыми; CI ожидается.

### 03.12.2026 — API capability checkpoint

[47069093174](https://github.com/Znect-god/znect-all-plugins/actions/runs/47069093174) — 4/4 PASS for the exact API-binding implementation d5280b95. Reuse the existing isolated read-only receipt controller with a fresh grant original-api-parameters-20261203; inspect at most 12 recent pipeline IDs from the exact scoped provider project, re-read exact revision, confirm terminal API run via v3 ownership and both Bridge modes. Report only counts of field presence/types, never raw values, IDs or secrets. No product build, policy mutation, traffic or deployment. Missing data or no verified API run is not proof of attribution. Old receipt grant rejected. Actual hosted measurement still pending.

### 03.12.2026 — единый инженерный кандидат 2.0.0

Подготовлена синхронизация версии исходников до окончательной миграции политики: root, Standard, MCP, корни lockfiles, runtime identity, plugin manifest, staging target и offline verification. Версии зависимостей, лицензия, протоколы, полномочия и активный Worker не изменены. Пакет остаётся source_candidate_not_released. Добавлены проверки совпадения версии и отказа при подменённом release_target даже с пересчитанным checksum. Точный CI новой ревизии, реальная миграция и финальная приёмка остаются открытыми.

### 03.12.2026 — актуальная проверка Cibridge 2.0.0 и регрессия OpenMW diagnostic

[47077190665](https://github.com/Znect-god/znect-all-plugins/actions/runs/47077190665) SUCCESS, read-only provider capability measurement: inspected=12, api=0, verified_terminal_api=0, parameters_object=0, source_provenance_verified=false, mutated=false; all three health HTTP200. This is inconclusive for API parameter availability, not evidence that the provider never exposes fields. Do not replay this grant or launch a product to obtain fixtures. Future exact already-existing API run may be used, otherwise keep API attribution unavailable and fail closed. No policy change.

[47077147332](https://github.com/Znect-god/znect-all-plugins/actions/runs/47077147332) 2/4 jobs PASS, core failed with 585 tests passed and one discovered file test/openmw-executor-report.test.mjs containing node:test rather than Vitest suite; unified staging skipped. Preserve the OpenMW diagnostic and move its test to .node.mjs, explicitly execute it in existing Node evidence parser CI step. No diagnostic behavior changes. New exact CI required. Source 2.0.0 candidate (42cd22b2) synchronized; previous hosted 1.0.0 unchanged. Final release blocked on migration and exact acceptance.

### 03.12.2026 — runtime identity regression

[47077554869](https://github.com/Znect-god/znect-all-plugins/actions/runs/47077554869): 585/585 Vitest, 47/47 files, both independent packages PASS; public local workerd stopped at wrong_runtime because probePublic pinned the historical 1.0.0. Fix: explicit expectedVersion, historical default 1.0.0 for old callers, local smoke obtains exact source package version, CLI supports EXPECTED_PRODUCT_VERSION=2.0.0. Exact SHA and version checks still precede credentials, unknown/mismatched version rejected. Credential-free health observer now records only supported version 1.0.0/2.0.0 and never claims live acceptance. New tests cover both versions and rejection. No deployment, policy or key changes. Repeat exact candidate regression, not historic cloud fixtures.

### 03.12.2026 — 2.0.0 comprehensive security/acceptance checkpoint

[47077972404](https://github.com/Znect-god/znect-all-plugins/actions/runs/47077972404) passed all four exact engineering jobs for 373fe433. Identified gaps in best-effort log redaction: quoted values with spaces, prefixed credential fields, truncated PEM material and overlapping configured tokens. Hardened the shared redactor for text and structured JSON with targeted negative fixtures; no new dependencies. Redaction remains best effort, not permission to transmit unrestricted logs. Actual hosted release still gated. Prepared fresh original upload-only grant original-2-0-0-upload-20261203, restricted to confirmed old-only lease 9430531f and latest inactive b58f4438, exact CI, immutable source, dry run and binding/routing fingerprint. Old upload grant denied; historical preview lease pinned and not advanced. No activation, traffic change, secret rotation, relay-policy mutation or product dispatch. Exact regression of this revision required before upload. Existing live 1.0.0 remains active.

### 03.12.2026 — verified security build and inactive 2.0.0 upload

[47078888418](https://github.com/Znect-god/znect-all-plugins/actions/runs/47078888418) 4/4 PASS, 590/590 Vitest, 47 files, dependency audit zero reported, local public HTTPS Chromium/key restore/clipboard/isolation and both independent packages. [47079468374](https://github.com/Znect-god/znect-all-plugins/actions/runs/47079468374) successful upload-only: original version 3bbd88c3-5a65-4339-a6f5-4810a6d6e1d4, source b6990ee0bca46826a2a1dc6eaa1d076055cb562e, previous active 7002604c-3354-435b-b4a7-7700ef69b5c1, deployment 9430531f-fbb5-452e-ae79-a2f76b267265, binding metadata preserved, activated=false, secret values not read, all three health HTTP200. Do not upload again. Fresh preview-only grant original-2-0-0-preview-20261203, exact source/IDs and unchanged runtime, old lease rejected. Candidate traffic must remain 0%; require exact archived-policy digest equality and registered routes, reject mismatch even if reads pass; before restoration require stage identity and exact 100/0 allocation. Recheck old deployment after rollback. Control-only regression required before request. No policy change or product dispatch. Public isolated-session Worker remains 1.0.0; release not accepted.


### 03.12.2026 — единая ветка 2.0 (решение владельца)

[Действующий регламент](BRANCH_POLICY.md) заменяет прежнюю схему stable/develop/experiments. ci-bridge-dev — единственная рабочая ветка 2.0. Все наработки и документы сохраняются здесь; исторические альтернативы сохраняются в Git-истории и архивном индексе, не в отдельных активных реализациях. Старые refs — только для безопасного перехода, удалить после проверки внешних связей и подтверждённого сохранения. Техническое имя пока не меняется: защищённые workflows, Cloudflare и Build используют точную ветку ci-bridge-dev. Не создавать новых веток. Приватные данные остаются в приватном хранилище; не копировать их в публичный репозиторий.

[47080612589](https://github.com/Znect-god/znect-all-plugins/actions/runs/47080612589) завершён SUCCESS: source b6990ee0, inactive 3bbd88c3, 0% preview passed, restored 6ca95d01 old-only, archive_policy_matches=true, 30 runs, 3 fixtures (1 empty, 2 nonempty, 1 downloaded), 4000 log chars, export verified, 3 health HTTP200. Не повторять завершённые проверки или grants. Следующие gates: безопасная migration sender/policy, public Worker 2.0, авторитетная итоговая Build-приёмка и independent release acceptance. Никакой активации, мутации политики, ротации credentials или dispatch этим коммитом.


## 03.12.2026 — окончательная структура Cibridge 2.0

Прямое решение владельца: единственная каноническая ветка `ci-bridge-2.0`, содержащая все исходники, lockfiles, варианты Standard/MCP/Combined/Public, конфигурацию, тесты, аудит безопасности, CI и защищённые инструменты развёртывания, документацию и историю. Историческая точка консолидации `1fe12ca5cafde221b390b6e7255ac5ba0eb4afb9` сохраняется предком. Старые названия в исторических разделах относятся к прежним ревизиям и НЕ являются рабочими маршрутами. В main только общая документация и архивные снимки; не вести вторую разработку. Git не поддерживает вложенные ветки под существующим ref; эксперименты по умолчанию в каталогах этой ветки, дополнительные временные refs только при необходимости и с последующим объединением, без постоянных параллельных реализаций. Секреты и приватные отчёты остаются в защищённых хранилищах.

Перенос workflow/CI gates на точную ветку ci-bridge-2.0, без wildcard и без автоматического deployment: Cloudflare control пропускает создание ветки, требует существующее protected environment znect-cloudflare и явную переменную репозитория ZNECT_CIBRIDGE_CONTROL_BRANCH=ci-bridge-2.0 после проверки/переноса внешних привязок; старый request заменён безопасным inspect-hold. Исторические grants из предыдущих операций не повторять; проверки старых CI SHA принадлежат прежним веткам и не являются новым разрешением. Pilot bootstrap остаётся историческим механизмом, до переноса Cloudflare Git integration не запускать; текущий пилот не изменён. Существующий manifest provenance v1 проверяет исторический source_ref ci-bridge; для новой ветки отдельный проверенный центральный рецепт/receipt обязателен, не расширять доверие автоматически. Build registry identity and candidate policy должны быть согласованы отдельно без выдачи новых прав. Live 1.0.0, проверенный неактивный 2.0.0 b6990ee0, old-only lease 6ca95d01 сохранены; не повторять upload/preview. Новая CI-ревизия требует инженерной проверки. Внешние environment/Cloudflare ветки не подтверждены через доступный интерфейс; это блокер live cutover, а не повод обходить защиту.
