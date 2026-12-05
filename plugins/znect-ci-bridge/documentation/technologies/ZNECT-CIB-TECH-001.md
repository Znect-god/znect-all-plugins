# ZNECT-CIB-TECH-001 — Znect Nexus — Изоляция проекта, подключения и сетевого бюджета

**Public name / Публичное название:** Znect Nexus.  
**Назначение:** Изоляция проекта, подключения и бюджета сетевых запросов.  
**Польза:** Единый контролируемый доступ к CI-провайдерам в пределах разрешённого проекта.  
**Примечание:** наименование утверждено владельцем проекта 2026-12-05; внутренний ID, исходные реализации, исторические гранты и статус не изменены. Название не означает регистрацию товарного знака или мировую новизну.

**Исходный вклад:** Znect / Жнец (Znect-god).  
**Register name:** Project/connection-scoped read-only bridge.  
**Status:** IMPLEMENTED — исходная реализация, не финальный релиз.  
**Точный снимок:** [c83bd9c4937bfa68ecfc02f0bcd4308cb269628a](https://github.com/Znect-god/znect-all-plugins/tree/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge).  
**Грант:** [ZTAL-1.0](../../TECHNOLOGY_LICENSE.md), коммерческая интеграция перечисленного оригинального кода с обязательной атрибуцией.

## 1. Назначение и механизм

Согласовать CI-проект с зарегистрированным провайдером и ресурсом; ограничить число чтений, байты и время. Вход — проверенный project/connection, результат — нормализованное чтение с бюджетом.

## 2. Код и интерфейсы

- [`src/registry.ts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/src/registry.ts) — Git blob `29fdc36d38678fccea78340dbbe25d882d16c5d1`
- [`src/network-budget.ts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/src/network-budget.ts) — Git blob `80ec52a4385315875745dbf69e2ca08a78a1d814`
- [`src/providers/contract.ts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/src/providers/contract.ts) — Git blob `20d2bc7c2b75c5d0eb61a56c008d4c4f38018890`
- [`src/providers/circleci.ts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/src/providers/circleci.ts) — Git blob `4cfeab524e8e2d8e0c8e32945d1bd32c0c2dd737`
- [`src/circleci-v3.ts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/src/circleci-v3.ts) — Git blob `9e739a3202013279951a65f17f8bde8846cd26f6`

Справочные исходники (не получают дополнительного гранта по этой записи):

- [`src/read-api.ts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/src/read-api.ts)

parseProjectRegistry(raw), findProject(registry,id), selectProjectConnection(...), NetworkBudget.begin(signal), consumeBytes(n), snapshot(). По умолчанию 40 запросов, 8 MiB, 60 с; forkHalf() разделяет общий бюджет.

## 3. Интеграция

Скопировать модули в TypeScript-проект; подключить зависимости TECH-006 и TECH-010 по необходимости. Реестр version=1 содержит projects, repositories, components, connections, но не ключи. Авторизовать вызывающего на конкретный project/connection до provider lookup. Получать точные slug/repositoryId из собственного каталога, не выводить их из непроверенного URL. Создавать NetworkBudget на одну операцию, передавать begin() как AbortSignal, учитывать принятые блоки. При 429/исчерпании бюджета остановить дальнейшие чтения. Справочный read-api.ts не входит в отдельный грант.

Сохраняйте относительные импорты и условия зависимостей. Если необходимый файл не указан в каталоге, реализуйте собственный адаптер либо получите отдельное разрешение. Руководство не является готовым SDK; сверяйте интерфейсы с pinned source.

## 4. Пример

```ts
const budget = new NetworkBudget();
const signal = budget.begin();
// Передать signal своему авторизованному fetch.
// Для каждого принятого блока: budget.consumeBytes(chunk.byteLength).
const usage = budget.snapshot();
```

Пример иллюстративный; имена fixture/example не относятся к реальным аккаунтам. Авторизация и конфигурация выполняются в своей среде.

## 5. Испытания и ограничения

- [`test/registry.test.ts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/test/registry.test.ts)
- [`test/network-budget.test.ts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/test/network-budget.test.ts)
- [`test/providers-circleci.test.ts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/test/providers-circleci.test.ts)

В исходном проекте: npm ci, npm run check; для Relay отдельно npm run test:relay в Standard. Для своей интеграции повторить проверки.

Проверить чужую область, неверный slug, 429, дедлайн и родительский бюджет. Не принимать пользовательский произвольный URL. Это не лимит памяти/CPU Worker и не замена аутентификации.

[Исторический реестр доказательств](../../TECHNOLOGY_LICENSE.md) · [исследования E9](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/documentation/E9_RESEARCH_AND_ACCELERATION.md). Исторические результаты не подтверждают вашу интеграцию.

## 6. Атрибуция

Используется технология Znect / Жнец (Znect-god), ZNECT-CIB-TECH-001, Project/connection-scoped read-only bridge. Оригинал: https://github.com/Znect-god/znect-all-plugins/tree/ci-bridge-2.0/plugins/znect-ci-bridge. Поддержать первоначального автора: https://github.com/Znect-god/znect-all-plugins/blob/main/SUPPORT.md. Сохраняйте notices и указывайте изменения. Ссылка обязательна, пожертвования добровольны. Не выдавайте свой продукт за официальный Znect. Не присваиваются общие алгоритмы, сторонний код или патенты; юридическая цепочка прав и независимый аудит остаются открытыми.

Общая лицензия технологий: [TECHNOLOGY_LICENSE.md](../../TECHNOLOGY_LICENSE.md). Для новых версий, явно предложенных под ZTAL-1.1, действует правило 75% в разделе 6; прежние гранты ZTAL-1.0 не изменяются. Вопросы и предложения: https://github.com/Znect-god/znect-all-plugins/issues/41.
