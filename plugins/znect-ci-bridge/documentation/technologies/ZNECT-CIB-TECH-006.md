# ZNECT-CIB-TECH-006 — Znect StreamGuard — Потоковая проекция логов с приватностью

**Public name / Публичное название:** Znect StreamGuard.  
**Назначение:** Потоковая обработка логов, маскирование чувствительных данных и координаты доказательств.  
**Польза:** Ограничивает объём обрабатываемого и выдаваемого материала, сохраняя полезный диагностический контекст.  
**Примечание:** наименование утверждено владельцем проекта 2026-12-05; внутренний ID, исходные реализации, исторические гранты и статус не изменены. Название не означает регистрацию товарного знака или мировую новизну.

**Исходный вклад:** Znect / Жнец (Znect-god).  
**Register name:** Bounded streaming log projection with privacy and evidence coordinates.  
**Status:** IMPLEMENTED — исходная реализация, не финальный релиз.  
**Точный снимок:** [c83bd9c4937bfa68ecfc02f0bcd4308cb269628a](https://github.com/Znect-god/znect-all-plugins/tree/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge).  
**Грант:** [ZTAL-1.0](../../TECHNOLOGY_LICENSE.md), коммерческая интеграция перечисленного оригинального кода с обязательной атрибуцией.

## 1. Назначение и механизм

Однопроходно нормализовать UTF-8/CRLF/terminal controls, маскировать credentials и строить bounded scan/tail/range, snapshot и координаты редактированного текста.

## 2. Код и интерфейсы

- [`src/large-log.ts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/src/large-log.ts) — Git blob `3e977dfaef2cd3ab1a0a2f8e16674820557af5dc`
- [`src/security.ts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/src/security.ts) — Git blob `5cca1e49c1a61d5e9c0e02d2f166e0f86a5dacca`
- [`src/network-budget.ts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/src/network-budget.ts) — Git blob `80ec52a4385315875745dbf69e2ca08a78a1d814`

Справочные исходники (не получают дополнительного гранта по этой записи):

- [`src/read-api.ts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/src/read-api.ts)

createStreamLogProjection(options,scopeKey,env) -> accept(Uint8Array), finish(truncated). Блок ≤65536 bytes, предел 25 MiB, maxChars 256–30000, строки до 65536 units; coordinate_space normalized_redacted_utf16.

## 3. Интеграция

Подключить NetworkBudget и github-actions-config.mjs из TECH-010; обеспечить Node crypto или совместимый Worker. Создать проекцию на уникальную авторизованную область. Читать stream блоками ≤64 KiB, контролировать размер и отмену, не буферизовать всё. finish(true) для ограниченного префикса, finish(false) при EOF; при 409 snapshot изменился — начать заново. Отображать текст безопасно, не HTML.

Сохраняйте относительные импорты и условия зависимостей. Если необходимый файл не указан в каталоге, реализуйте собственный адаптер либо получите отдельное разрешение. Руководство не является готовым SDK; сверяйте интерфейсы с pinned source.

## 4. Пример

```ts
const p = createStreamLogProjection({view:'scan',maxChars:2048},
 'fixture-project/run/job/stdout', {});
p.accept(new TextEncoder().encode('warning: fixture\n'));
const report = p.finish(false);
```

Пример иллюстративный; имена fixture/example не относятся к реальным аккаунтам. Авторизация и конфигурация выполняются в своей среде.

## 5. Испытания и ограничения

- [`test/large-log.test.ts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/test/large-log.test.ts)
- [`test/security.test.ts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/test/security.test.ts)
- [`test/large-log-transport.test.ts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/test/large-log-transport.test.ts)

В исходном проекте: npm ci, npm run check; для Relay отдельно npm run test:relay в Standard. Для своей интеграции повторить проверки.

Проверить split UTF-8/ANSI/PEM, известные секреты, malformed quotes, лимиты и изменение snapshot. Маскирование best effort; EOF ответа не доказывает полный исходный журнал.

[Исторический реестр доказательств](../../TECHNOLOGY_LICENSE.md) · [исследования E9](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/documentation/E9_RESEARCH_AND_ACCELERATION.md). Исторические результаты не подтверждают вашу интеграцию.

## 6. Атрибуция

Используется технология Znect / Жнец (Znect-god), ZNECT-CIB-TECH-006, Bounded streaming log projection with privacy and evidence coordinates. Оригинал: https://github.com/Znect-god/znect-all-plugins/tree/ci-bridge-2.0/plugins/znect-ci-bridge. Поддержать первоначального автора: https://github.com/Znect-god/znect-all-plugins/blob/main/SUPPORT.md. Сохраняйте notices и указывайте изменения. Ссылка обязательна, пожертвования добровольны. Не выдавайте свой продукт за официальный Znect. Не присваиваются общие алгоритмы, сторонний код или патенты; юридическая цепочка прав и независимый аудит остаются открытыми.

Общая лицензия технологий: [TECHNOLOGY_LICENSE.md](../../TECHNOLOGY_LICENSE.md). Для новых версий, явно предложенных под ZTAL-1.1, действует правило 75% в разделе 6; прежние гранты ZTAL-1.0 не изменяются. Вопросы и предложения: https://github.com/Znect-god/znect-all-plugins/issues/41.


### 2026-12-06 — E9.5 StreamGuard single-pass delivery research
Research extension, no production route or grant. Source baseline: large-log.ts 3e977dfaef2cd3ab1a0a2f8e16674820557af5dc, security.ts 5cca1e49c1a61d5e9c0e02d2f166e0f86a5dacca, network-budget.ts 80ec52a4385315873745dbf69e2ca08a78a1d814. Native Node 22.16.0 harness pins these blobs and adds an observer only in temporary large-log.ts (SHA-256 741d4b83c8e3b583828986bd1d1d65eb493c3701e99401e33b0e4b36409dd7ce) after existing full-line normalization/redaction. Bounded async iterator emits provisional begin/part/end objects (not yet a wire protocol). Frames <=16,384 UTF-16 units, pending <=262,144 units, input <=25 MiB, total normalized <=32 MiB; scope-bound existing snapshot verified after footer and iterator EOF, not a signature/authentication. Source truncation supplied by trusted bounded caller at EOF. No full-source assembly by prototype or verifier; small parity tests do assemble fixtures. Sink must treat all parts as provisional until verification; do not persist or trust partial data as final. Native 16 parity, 16 negative controls, actual consumer pause/return stops cooperative source, 5 MiB fixture in 80 reads/320 parts/one source pass, cap 25 MiB and >cap rejected. Timing is local fixture only. Source EOF does not prove original provider completeness. No network/credentials. Current repeated stateless range route remains unchanged. Must still establish actual authorized source integration with deadline/cancellation and real backpressure, bounded wire encoding/parser, exact scope and session invalidation, failed/truncated stream semantics, client acceptance (direct Web/AI, MCP optional), resource measurements, independent security/rights. No storage or resume by default; no new grant. No E9.5 completion claim.
