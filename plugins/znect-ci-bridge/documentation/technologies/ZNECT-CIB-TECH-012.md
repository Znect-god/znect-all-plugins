# ZNECT-CIB-TECH-012 — Znect Chronos — Adaptive Core: ограниченный приоритетный допуск

**Public name / Публичное название:** Znect Chronos.  
**Назначение:** Adaptive Core: ограниченный приоритетный допуск запросов.  
**Польза:** Исследует распределение ограниченного сетевого бюджета по приоритетам; пока не интегрирован в продукт.  
**Примечание:** наименование утверждено владельцем проекта 2026-12-05; внутренний ID, исходные реализации, исторические гранты и статус не изменены. Название не означает регистрацию товарного знака или мировую новизну.

**Исходный вклад:** Znect / Жнец (Znect-god).  
**Register name:** Adaptive Core: bounded priority admission research.  
**Status:** RESEARCH — исследовательский прототип.  
**Точный снимок:** [c83bd9c4937bfa68ecfc02f0bcd4308cb269628a](https://github.com/Znect-god/znect-all-plugins/tree/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge).  
**Грант:** [ZTAL-1.0](../../TECHNOLOGY_LICENSE.md), коммерческая интеграция перечисленного оригинального кода с обязательной атрибуцией.

## 1. Назначение и механизм

Исследовательская модель scheduling независимых задач с envelope времени/байтов, лимитами и приоритетом. Сравнивает serial, eager, bounded FIFO и priority, не создаёт физические вычислительные ресурсы.

## 2. Код и интерфейсы

- [`research/e9/admission-model.mjs`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/research/e9/admission-model.mjs) — Git blob `442fc0822f9de12790a6bcef56a44b3ce5713cda`

Справочные исходники (не получают дополнительного гранта по этой записи):

- [`research/e9/http-replay.mjs`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/research/e9/http-replay.mjs)

Внутренние simulate/experiment; Node CLI, production API не экспортируется.

## 3. Интеграция

Запустить точный CLI на synthetic tasks, сохранить receipt. Измерить реальные независимые чтения, сформировать envelopes, учитывать общий NetworkBudget и cancellation. При переносе отдельно реализовать авторизацию и runtime I/O, не считать симуляцию доказательством производительности. Проверить 200 deterministic profiles и отрицательные controls 429/bytes/requests/deadline/503/empty/duplicate.

Сохраняйте относительные импорты и условия зависимостей. Если необходимый файл не указан в каталоге, реализуйте собственный адаптер либо получите отдельное разрешение. Руководство не является готовым SDK; сверяйте интерфейсы с pinned source.

## 4. Пример

```sh
node research/e9/admission-model.mjs
```

Пример иллюстративный; имена fixture/example не относятся к реальным аккаунтам. Авторизация и конфигурация выполняются в своей среде.

## 5. Испытания и ограничения

Исторические исследования и проверки — в Appendix A файла TECHNOLOGY_LICENSE.md и E9 research.

RESEARCH; виртуальное время не реальная сеть, CPU или память. Требует отдельного runtime и измерений, не готовый движок.

[Исторический реестр доказательств](../../TECHNOLOGY_LICENSE.md) · [исследования E9](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/documentation/E9_RESEARCH_AND_ACCELERATION.md). Исторические результаты не подтверждают вашу интеграцию.

## 6. Атрибуция

Используется технология Znect / Жнец (Znect-god), ZNECT-CIB-TECH-012, Adaptive Core: bounded priority admission research. Оригинал: https://github.com/Znect-god/znect-all-plugins/tree/ci-bridge-2.0/plugins/znect-ci-bridge. Поддержать первоначального автора: https://github.com/Znect-god/znect-all-plugins/blob/main/SUPPORT.md. Сохраняйте notices и указывайте изменения. Ссылка обязательна, пожертвования добровольны. Не выдавайте свой продукт за официальный Znect. Не присваиваются общие алгоритмы, сторонний код или патенты; юридическая цепочка прав и независимый аудит остаются открытыми.

Общая лицензия технологий: [TECHNOLOGY_LICENSE.md](../../TECHNOLOGY_LICENSE.md). Для новых версий, явно предложенных под ZTAL-1.1, действует правило 75% в разделе 6; прежние гранты ZTAL-1.0 не изменяются. Вопросы и предложения: https://github.com/Znect-god/znect-all-plugins/issues/41.


## 7. Дополнительное исследование: ограничение fan-out — 06.12.2026

[Стенд](../../research/e9/chronos-bounded-fanout.mjs) Git blob 7c07c09f8b84102b515be47be7a9953dec1b8190; [точный результат](../../research/e9/chronos-bounded-fanout-20261206.json) Git blob 38fc73cb617d44990c22b5f79211bffefa7b3b3d. Проверка на исходнике Standard из CI 47575957044, ZIP 15956725168 SHA256 ae58677f8d5fba61ea037f9b0dc7517085737cfd5840b08993499c0affd3a42c, внутренний tar SHA256 4455b6ee9c4d87ccaf6a077faf06e22080a58eb79a702160710b57ba51ed40a4; пять точных Git blob исходников сверены. Node 22.16.0, experimental-transform-types. Временный кандидат read-api.ts SHA256 3ec40549b3ad3e40befdb7371bedbb2c8c5c91ace3547d049a38a8c179aa635b ограничивает до 3 одновременных listJobs (исходный Promise.all до 10) с сохранением индексов результатов и исходных ownership/budget проверок. Семь сценариев: 0/1/3/10 workflows, 503, foreign job ownership, 429. Во всех тело/статус/Retry-After совпали; 429: 14→7 вызовов, пик 10→3, новых вызовов после throttle 0. Обычный fixture из 10: 34.65→86.68 мс (одиночные наблюдения, не benchmark). Фиксированный cap 3 НЕ принят: задержка растёт; при ограниченном бюджете порядок допуска может менять наблюдаемые данные. Следующий исследовательский вопрос — адаптивная параллельность, fairness/byte/deadline и отмена; не считать безопасной интеграцией. Новый стенд/патч — RESEARCH, вне исторического коммерческого гранта; исходные source_files и ранее предоставленные права неизменны.

Воспроизведение: `node --experimental-transform-types research/e9/chronos-bounded-fanout.mjs /path/to/verified/standard`.


## 06.12.2026 — Chronos adaptive admission comparison and scoped cancellation research

Previous exact engineering [47577786411](https://github.com/Znect-god/znect-all-plugins/actions/runs/47577786411), source a33ba3adff785d72fb22b132a2ffc6e6a4c6f0a6, terminal 4/4 SUCCESS. Native Node22.16.0 research on verified archived Standard fixture source from CI47575957044, artifact15956725168, five pinned production source blobs; intercepted GET-only provider, no real network or credentials. [Adaptive harness](../../research/e9/chronos-adaptive.mjs) Git blob 05a6632ef496b8911c1d4fa7c38ff0cb023d49f6, exact adaptive temporary read-api.ts SHA256 6e368bba9c16d4ba2e659b5959f37d48a5a75ee79dcf04d8ffc3f4eed75e7a00; [cancellation harness](../../research/e9/chronos-cancel.mjs) Git blob 16b3d0070544139e73e29cd66bf26533f69ab553, exact temporary read-api.ts SHA256 813b244f4dc7c8a1c26e598b0d5a089b55d4b051e73bfdc3f2a067443f7ab305; network-budget.ts SHA256 e6f89e80734551a9c3113c3cd9ba14816081d264432028bfa1bcd4a8eba36c35, security.ts SHA256 bbd94beea10bdd962a98773bbda4064d60d7ad9117dce557c930e9c83155891a. Both exact executed harnesses and complete raw JSON results are preserved; [archive](../../research/e9/chronos-e9-native-20261206.tar.xz) Git blob c3c6ecaa87832c30fd83146dd87eab9ca3774ca6, SHA256 5bbcb26a74ed874a400fd782dbe01bab0f11e489fe4fc6a270ba237e28eec7b1, 7768 bytes; [summary](../../research/e9/chronos-adaptive-cancel-20261206.json) Git blob 52fbc2632774634b0737a926aa8897a881478067. Archive contains unmodified chronos-adaptive.json SHA256 3897bae83561a32292c404463eedc2fbd8d210c43eb1290004e437c6263b61af and chronos-cancel.json SHA256 a154369da6db915409cab6ccf9c979ad65492a671598571fa7a9ba575ca13e82.

Adaptive: 10 scenarios × 8 counterbalanced rounds × 4 strategies, 320 measured handler operations, 40 warmups excluded. Eager/fixed3/fixed6/adaptive(3→6 success, halves on unavailable): healthy median 17.51/42.80/26.57/30.84ms, early429 calls14/7/10/7, late429 calls14/13/11–12/11. All arm statuses/Retry-After equal; non-byte-pressure body parity; no calls after observed 429, existing budgets and ownership checks retained. Byte-pressure (10 × 900k fixture padding) all hit exact 8MiB, 9 workflows available, none of 8 rounds for any bounded variant matched baseline full body, selected workflow identities differ. All arms still sent up to nine requests after caller abort. Fixed and tested adaptive variants NOT ADOPTED; healthy latency cost and partial evidence selection changes; no blanket provider acceleration claim. Do not retry equivalent caps absent new hypothesis, do not claim actual Cloudflare concurrency limit from native fixture peak.

Separate scoped cancellation prototype uses optional operation AbortSignal in NetworkBudget, propagates to fetch and fork, reuses existing abort-aware bounded byte consumer for opted-in text reader, applies only to /api/v1/runs/:id. 8 native scenario pairs pass asserted controls: normal/rate429/foreign ownership/oversize exact body/status/calls/retry parity. Pre-abort calls14→0, abort during resolution14→1, abort during headers14→5, body abort14→14 calls already admitted but 0→10 stalled bodies cancelled. Candidate zero dispatch after abort in all abort fixtures, synthetic abort reason/token absent. Abort header fixture honors signal, body fixture deliberately ignores fetch signal until consumer cancels; no live network. Current cancellation responses are generic 502 before inventory or partial HTTP200 during inventory, not explicit cancellation contract. Extra working chunk copies, cancellation accounting/semantics, strict TS compile, true workerd client disconnect (Standard enable_request_signal, verify Combined/Public and MCP reconstruction), hung headers/noncooperative cancel and resource effects remain open. No product code change, no grant, no new branch or deployment. E8 external/E9.1–5/E10 OPEN.

### Воспроизведение
`node --experimental-transform-types research/e9/chronos-adaptive.mjs /path/to/verified/standard`
`node --experimental-transform-types research/e9/chronos-cancel.mjs /path/to/verified/standard`
`tar -xJf research/e9/chronos-e9-native-20261206.tar.xz`

Новые дополнения — исследовательский код без расширения исторического коммерческого гранта TECH-012; имя Znect Chronos сохранено. Нативные проверки не заменяют реальный Worker, независимый аудит и приёмку.


## 06.12.2026 — Chronos scoped cancellation v2, explicit incomplete response and local Worker gate

Exact previous [engineering 47579469331](https://github.com/Znect-god/znect-all-plugins/actions/runs/47579469331), source 61a19b2ea6b3c3f300c1e078040bed54e91f2062, terminal 4/4 SUCCESS. Adaptive/fixed concurrency caps remain rejected; no additional cap experiment. New cancellation-only candidate retains inventory order and original request/byte/deadline/ownership rules, applies only to /api/v1/runs/:id with no internal target/shared/comparison budget. [Exact prepare](../../research/e9/chronos-cancel-v2-prepare.mjs) Git blob efad830cf708266276f7454cc45180d0ba54f067, [native test](../../research/e9/chronos-cancel-v2-native.mjs) Git blob e01580b03d853ac5618ef23b28ea3d6be5509c2a, [original native receipt](../../research/e9/chronos-cancel-v2-native-20261206.json) Git blob 0e4a9d402d0d035dd2aa7a4d42af0b35e3917320, SHA256 d7324223bb12958a66f120cca3aa0cabc26ecea6aa736981f35a7ae111471072. Executed locally against same verified archived Standard fixture source, Node22.16.0 experimental-transform-types; five original source Git blobs checked. Exact candidate SHA256: src/read-api.ts 4285f71228b9154c2acb44818b556d6f13f08e182a0dca4134ce594ba5481277; src/network-budget.ts fc932dc542b13de402a7c8bb9a38fefb1b896c3d79bcd4bdce3e80d24acd69d2; src/security.ts 2c6480b8467d19aee2de4267193d14650d40a23c82f27c05bfdee8597dc6f26a; src/providers/circleci.ts d76a59278385c6eb3e248f54f0407720f99bc868d059dd2e261e6543e3817c7e; src/circleci-v3.ts 71781fb8e52976425e24d5919f4eba7a66a3de949351b126e0b37ddec5f90500. Temporary copy only, no product source modification.

13 handler scenarios pass: 5 exact ordinary body/status/retry/provider-count comparisons including 404 unknown scope even with pre-abort; 6 cancellation paths return candidate nonstandard HTTP499 {error:request_cancelled,incomplete:true}, no raw reason/token; pre-abort 0 calls, resolution/never-settling header/late header 1 call, header-abort 5, all 10 already-admitted stalled body readers cancelled with 14 total calls, zero new calls after abort in all 6 fixtures. Late response body cancellation observed. 2 extra 429 cases (nonsettling discard and cancellation simultaneous with known provider throttle) preserve Retry-After17 and 429 precedence. 930 exact split/truncation/UTF8 BOM and invalid-byte decoder comparisons with equal budget snapshots. 4 parent/request/byte/deadline controls, including noncooperative fetch resolved late after deadline; late body cancellation attempted. Scoped reader decodes progressively with same behavior instead of copying all accepted chunks into aggregate byte buffer. This is native evidence, not proof of RAM/CPU gain or remote termination; nonstandard 499 is research response, not adopted public contract. Known limitation: already-admitted remote calls may still complete; cancel is best effort. First local generator attempt failed strict count (13 discardResponseBody anchors, not 12); corrected before successful native execution. No external traffic or real credentials.

[Local Worker harness](../../research/e9/chronos-cancel-v2-workerd.mjs) Git blob f80f79caf44482e5b23bf503cda65679c2a1e591, syntax checked, not yet executed at commit time. Existing engineering CI opt-in [chronos-cancel-v2] requests strict TS checks and exact candidate dry-run bundles for Standard/Combined/Public; fixture test of normal, throttle, foreign job, unauthenticated/unknown scope, injected pre-abort and provider-dispatch-gated abort. Actual socket disconnect observed separately for Standard and Combined with enable_request_signal, Combined current flags also observed; test wrapper records whether ingress signal arrives and counts downstream calls. Test-only service binding/waitUntil instrumentation may change request lifetime; negative or missing signal remains an open gate. Public actual isolated session path tests injected signal only. No MCP reconstruction, hosted CPU/RAM or real client acceptance inferred. Keep compatibility flags unchanged in product config. Research only; no new grant, branch, runtime adoption, deploy, paid resources or provider build. E8 external/E9.1–5/E10 OPEN.

### Воспроизведение нового прототипа
`node --experimental-transform-types research/e9/chronos-cancel-v2-native.mjs /path/to/verified/standard`.
`node research/e9/chronos-cancel-v2-prepare.mjs SOURCE EMPTY_TARGET`.
Не переносить патч в продукт до строгой типизации, подтверждения поведения transport и независимой проверки. Изменение кода только во временной копии; Znect Chronos TECH-012 RESEARCH, прежний коммерческий грант не расширен.


### 2026-12-06 — Chronos v2 transport harness correction
Engineering run 47580734519, independent Standard job 145864343576: native candidate reproduced under Node 22.23.5, strict TypeScript and candidate Worker dry-run succeeded, but local Worker harness failed when parsing the existing plain-text HTTP 401 Unauthorized as JSON (not a product authorization regression). Harness research/e9/chronos-cancel-v2-workerd.mjs now checks content type, accepts non-JSON only for exact 401 Unauthorized, preserves zero-provider-call assertions and strict JSON cancellation assertions. Old harness blob f80f79caf44482e5b23bf503cda65679c2a1e591; corrected 6a3aaec113b2bbec2486d1b5ff871450a99f23a5. Candidate sources unchanged; repeat required; no release, hosted or MCP acceptance claimed.


### 2026-12-06 — Chronos Standard local transport observation
Run 47580734519 both Standard and Combined failed solely at the plain-text 401 fixture parser; strict candidate typecheck/dry-runs succeeded including Combined/Public bundles. Corrected run 47581043496 Standard job 145865303686 succeeded: normal, rate, foreign exact response parity and 14 calls each; unauthorized 401 and unknown scope 404 with 0 calls; injected pre/gated cancellation 499 with 0/1 calls. Actual local socket-close probe: signal NOT observed in either arm, 14 provider calls, 13 after close in both. This is a negative transport result, not a cancellation improvement for actual disconnect; no hosted/MCP claim. Artifact 15958756823 SHA-256 9d2601153116c4b02eb4db00dc062925dd94933afb454e894fbaa2e4470724e9. Combined/Public job not terminal at this checkpoint. Candidate remains RESEARCH, not adopted.
