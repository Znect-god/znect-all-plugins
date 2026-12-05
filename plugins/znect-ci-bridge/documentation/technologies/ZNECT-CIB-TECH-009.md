# ZNECT-CIB-TECH-009 — Znect RelaySeal — Закрытый неизменяемый Relay отчётов

**Public name / Публичное название:** Znect RelaySeal.  
**Назначение:** Ретрансляция CI-отчётов с проверкой источника и запретом перезаписи.  
**Польза:** Защищает целостность опубликованных доказательств сборки; внешняя приёмка остаётся открытой.  
**Примечание:** наименование утверждено владельцем проекта 2026-12-05; внутренний ID, исходные реализации, исторические гранты и статус не изменены. Название не означает регистрацию товарного знака или мировую новизну.

**Исходный вклад:** Znect / Жнец (Znect-god).  
**Register name:** Configured private immutable CI report relay.  
**Status:** IMPLEMENTED — исходная реализация, не финальный релиз.  
**Точный снимок:** [c83bd9c4937bfa68ecfc02f0bcd4308cb269628a](https://github.com/Znect-god/znect-all-plugins/tree/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge).  
**Грант:** [ZTAL-1.0](../../TECHNOLOGY_LICENSE.md), коммерческая интеграция перечисленного оригинального кода с обязательной атрибуцией.

## 1. Назначение и механизм

Доставить в закрытый репозиторий строго ограниченный отчёт по проверенному policy/inbox, run/recipe/revision/window, отдельным read/publish credentials и create-only записи. Существующий matching receipt — short circuit, конфликт — отказ.

## 2. Код и интерфейсы

- [`scripts/configured-relay.mjs`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/scripts/configured-relay.mjs) — Git blob `12093b2cd3218129012b8aecc40aff571d247e15`
- [`scripts/configured-relay.d.mts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/scripts/configured-relay.d.mts) — Git blob `a7066cab5100d4ea761e0bea2815ef857cf7cc00`
- [`scripts/relay-product-identity.mjs`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/scripts/relay-product-identity.mjs) — Git blob `49bbac4da64798a690646ad2cdf599b10b440e0c`
- [`scripts/prepare-relay-request.mjs`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/scripts/prepare-relay-request.mjs) — Git blob `fca5b8ba3ee34b08cc0191a92c5b424f4eaa78af`
- [`src/configured-relay.ts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/src/configured-relay.ts) — Git blob `90d2a406ff071a9e7c65fe9d2533e9f539b435f2`

Справочные исходники (не получают дополнительного гранта по этой записи):

- [`src/private-pilot.ts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/src/private-pilot.ts)
- [`scripts/private-report-relay.mjs`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/scripts/private-report-relay.mjs)
- [`src/read-api.ts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/src/read-api.ts)

parseRelayPolicy, parseRelayRequest, verifyConfiguredRevision, prepareRelayRequest, runConfiguredRelay({enabled,policyRaw,now,githubToken,fetchImpl,validateRoute,readRuns,resolveRevision,readDiagnostic,monotonicNow?}).

## 3. Интеграция

Использовать общий configured mode и свои private repos/branches, не исторический pilot. Подключить relay-product-identity и собственные readRuns/resolveRevision/readDiagnostic; Worker wrapper src/configured-relay.ts требует свой read API или отдельное разрешение на продуктовый read-api.ts. Создать свежее узкое разрешение с expiry; verify repository/branch/recipe/source/run и sink. Не разрешать inbox выбирать произвольный URL или credentials. Сохранить повторную проверку monotonic elapsed до PUT.

Сохраняйте относительные импорты и условия зависимостей. Если необходимый файл не указан в каталоге, реализуйте собственный адаптер либо получите отдельное разрешение. Руководство не является готовым SDK; сверяйте интерфейсы с pinned source.

## 4. Пример

```ts
// Только собственные фикстуры/адаптеры:
// await runConfiguredRelay({enabled:true,policyRaw,now:Date.now(),
// githubToken:ownPublisher,fetchImpl:fixtureFetch,validateRoute,
// readRuns,resolveRevision,readDiagnostic});
```

Пример иллюстративный; имена fixture/example не относятся к реальным аккаунтам. Авторизация и конфигурация выполняются в своей среде.

## 5. Испытания и ограничения

- [`test/configured-relay.node.mjs`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/test/configured-relay.node.mjs)
- [`test/configured-relay-product.node.mjs`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/test/configured-relay-product.node.mjs)
- [`test/relay-product-identity.node.mjs`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/test/relay-product-identity.node.mjs)

В исходном проекте: npm ci, npm run check; для Relay отдельно npm run test:relay в Standard. Для своей интеграции повторить проверки.

Проверить 92/92 relay controls, задержку за expiry в workerd, повтор/конфликт, отсутствие raw logs. Уже отправленный HTTP может завершиться после expiry. Не повторять старые Znect grants.

[Исторический реестр доказательств](../../TECHNOLOGY_LICENSE.md) · [исследования E9](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/documentation/E9_RESEARCH_AND_ACCELERATION.md). Исторические результаты не подтверждают вашу интеграцию.

## 6. Атрибуция

Используется технология Znect / Жнец (Znect-god), ZNECT-CIB-TECH-009, Configured private immutable CI report relay. Оригинал: https://github.com/Znect-god/znect-all-plugins/tree/ci-bridge-2.0/plugins/znect-ci-bridge. Поддержать первоначального автора: https://github.com/Znect-god/znect-all-plugins/blob/main/SUPPORT.md. Сохраняйте notices и указывайте изменения. Ссылка обязательна, пожертвования добровольны. Не выдавайте свой продукт за официальный Znect. Не присваиваются общие алгоритмы, сторонний код или патенты; юридическая цепочка прав и независимый аудит остаются открытыми.

Общая лицензия технологий: [TECHNOLOGY_LICENSE.md](../../TECHNOLOGY_LICENSE.md). Для новых версий, явно предложенных под ZTAL-1.1, действует правило 75% в разделе 6; прежние гранты ZTAL-1.0 не изменяются. Вопросы и предложения: https://github.com/Znect-god/znect-all-plugins/issues/41.
