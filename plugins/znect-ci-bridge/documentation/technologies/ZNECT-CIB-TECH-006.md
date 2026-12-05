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


## 06.12.2026 — E9 grouped research cycle: StreamGuard wire, source admission, repeated ranges, backpressure

Owner requests multiple sequential studies in a bounded working cycle, with approximately one-hour planning horizon rather than one report for each small experiment. This is a planning target, not a claim of elapsed time or background execution. Preserve exact checkpoints and report only measured results; do not lower acceptance criteria. Previous CI [47581416536](https://github.com/Znect-god/znect-all-plugins/actions/runs/47581416536) on b14d621b terminal 4/4 SUCCESS.

1. Bounded canonical JSONL prototype (research-only, no public wire/API contract). Exact implementation research/e9/streamguard-wire-v1.mjs blob a96f9d54db0c16caa84d0d8104eea1a7f55a8801, harness research/e9/streamguard-wire-v1-native.mjs blob ab84d8628a24e359159ecc92fabd3ced3762bb5b, receipt research/e9/streamguard-wire-v1-20261206.json blob bfdb879941df8ea22dae93a2f7a3c1199e108255. Native Node22.16.0 verified archived Standard sources large-log.ts 3e977dfaef2cd3ab1a0a2f8e16674820557af5dc, security.ts 5cca1e49c1a61d5e9c0e02d2f166e0f86a5dacca, network-budget.ts 80ec52a4385315875745dbf69e2ca08a78a1d814 and prior object delivery blob b995ef00253cd1241a83da528222467f5036f491. Exact temporary observer projector SHA256 741d4b83c8e3b583828986bd1d1d65eb493c3701e99401e33b0e4b36409dd7ce. Strict canonical serialization, fixed line buffer 100000 bytes, input chunk <=65536 bytes, part <=16384 UTF16 units, cap 4098 parts, <=32MiB normalized units, bounded aggregate wire size 201851136 bytes. Canonical encoding rejects malformed UTF8/BOM, missing newline, duplicate/unknown fields, noncanonical syntax, invalid offsets/order/digest/coverage, overlong fields and unpaired surrogate. It is an experimental encoding, not general NDJSON interoperability or cryptographic authentication. 21 exact parity controls +22 negative controls PASS, no selected synthetic secrets in parity output. No actual provider source or HTTP route. Keep first useful part immediate, coalesce subsequent small parts: tiny 32KiB fixture with 2-byte reads 16384→3 parts, serialized bytes999475→49637, no content loss. This is local object/JSONL framing comparison, not measured network bytes. Preserve existing stateless range fallback.
2. Scoped source guard: same module, 12 synthetic authorization/deadline/cancel controls PASS. One outstanding iterator.next(), checks predicate before pull and before yield including EOF; deadline <=60s, generic errors, abort races, late rejection observed, best effort return (do not await noncooperative return); test pre-denied, denied during pull/after yield, stalled next/auth/return, late data, paused deadline, EOF denied despite footer. Predicate is synthetic, not actual DO/revocation. Already emitted provisional bytes cannot be revoked retroactively; remote or noncooperative callback termination not established. Per-pull authorization queries could exceed real cloud subrequest budget, cannot simply replace predicate with DO reads. Need explicit bounded admission/revocation policy and cost validation. Existing snapshot binds normalized content, expected scope, truncation, not source_bytes or raw-provider completeness; no new signing claim.
3. Measured local comparison (same exact 1MiB ordinary projector fixture, three alternating-order pairs): existing range maxChars30000 needs 35 full passes (36700160 source bytes) vs candidate 1 (1048576). Exact snapshot and full output SHA256 equal all pairs. Median elapsed 1100.97→46.22ms (~23.82x); first local provisional useful part 31.70→2.81ms (~11.29x). Range payload1073100 bytes vs canonical wire1053562. NOT actual provider speedup, HTTP wire bytes, p95, hosted CPU/RAM or client latency. No extrapolation to all logs. First part not a verified final result.
4. Actual bounded reader backpressure study: source security.ts and network-budget.ts exact pins, candidate security.ts SHA256 a1508490c5aa976ade1ee43d11cad3f9aec37ffca1f064864194bb890e2481cb, harness research/e9/streamguard-backpressure-native.mjs blob e77efde0a53522f683fab9359279174c5e0d48b7, receipt research/e9/streamguard-backpressure-20261206.json blob 6c887b6b7c8c990d36058bc8c842b959b27c17fa. 11 native controls PASS. Current consumeBoundedBytes ignores async callback return; with first callback paused baseline reads 3 chunks+EOF and invokes 3 callbacks, candidate awaiting consumer with signal reads just 1 chunk and invokes 1 callback. Four exact sync parity controls for full/cap/budget/EOF, chunk <=64KiB, accounting preserved; tests oversized provider chunk, generic callback rejection, abort/deadline even with hanging callback/cancel, late rejection and sync abort. Existing budget charges full accepted provider chunk before callback; provider chunk itself may exceed working window. No strict TS, actual adapter, client or Worker confirmation yet. Awaiting callbacks cannot undo previously emitted data or stop noncooperative remote work. Candidate not applied.
5. Source integration audit (actual current source): CircleCI adapter consumeJobLog (providers/circleci.ts) and GitHub Actions consumeJobLog (providers/github-actions.mjs / .d.mts) currently accept sync callbacks through consumeBoundedBytes; merely adding async callback at route level breaks backpressure. read-api.ts CircleCI v2 and GitHub Actions additionally compare full response against redactJsonData and fail closed on privacy/coordinate collision. Prototype line projection/JSONL does NOT prove equivalence of complete-envelope privacy; do not expose provisional text before necessary privacy decisions, do not bypass current outer validation. Investigate safe bounded equivalent checks/explicit rejection of incompatible configurations, provider scope/attempt/stream identity and auth, actual revocation/deadline cost, both transport adapters and strict TS. No new public routes/format or infrastructure. E9.1–3 IN PROGRESS, E9.4/5 OPEN, E8/E10 unchanged; no release or production change.

Reproduction from project root with verified archived/staged Standard source: `node --experimental-transform-types research/e9/streamguard-wire-v1-native.mjs /path/to/standard`; `node --experimental-transform-types research/e9/streamguard-backpressure-native.mjs /path/to/standard`. Independent Standard opt-in CI [streamguard-wire-research] requests both exact native harnesses; no deployment. Existing historical TECH-006 grant unchanged; supplementary mechanisms recorded as RESEARCH, not separately granted; no novelty or independent rights approval claim.
