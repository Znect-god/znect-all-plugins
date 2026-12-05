# ZNECT-CIB-TECH-013 — Znect Sieve — Adaptive Core: консервативный фильтр разделителей

**Public name / Публичное название:** Znect Sieve.  
**Назначение:** Adaptive Core: консервативный фильтр обязательных разделителей.  
**Польза:** Исследует пропуск ненужных проверок маскирования без изменения результатов в проверенной области; пока не интегрирован в продукт.  
**Примечание:** наименование утверждено владельцем проекта 2026-12-05; внутренний ID, исходные реализации, исторические гранты и статус не изменены. Название не означает регистрацию товарного знака или мировую новизну.

**Исходный вклад:** Znect / Жнец (Znect-god).  
**Register name:** Adaptive Core: conservative assignment-delimiter gate.  
**Status:** RESEARCH — исследовательский прототип.  
**Точный снимок:** [c83bd9c4937bfa68ecfc02f0bcd4308cb269628a](https://github.com/Znect-god/znect-all-plugins/tree/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge).  
**Грант:** [ZTAL-1.0](../../TECHNOLOGY_LICENSE.md), коммерческая интеграция перечисленного оригинального кода с обязательной атрибуцией.

## 1. Назначение и механизм

Оптимизировать три regex-прохода только при доказанном отсутствии обязательного ASCII ':'/'=' в соответствующем текущем тексте, сохраняя остальные маскировки и переходы состояния.

## 2. Код и интерфейсы

- [`research/e9/redaction-delimiter-gate.mjs`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/research/e9/redaction-delimiter-gate.mjs) — Git blob `6664cfdf8afca6f2034405cf4e316b1321e34565`
- [`research/e9/delimiter-projection.mjs`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/research/e9/delimiter-projection.mjs) — Git blob `e59a5d9cc992111bbd4f3aa72262e2767d73f511`
- [`research/e9/delimiter-route.mjs`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/research/e9/delimiter-route.mjs) — Git blob `e1e36e75a22b560888999e4d2fae4da89bb493f0`
- [`research/e9/delimiter-gha.mjs`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/research/e9/delimiter-gha.mjs) — Git blob `4cd5942c72549e115e680bf1df23ae3f7fba148a`
- [`research/e9/delimiter-cc-repeat.mjs`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/research/e9/delimiter-cc-repeat.mjs) — Git blob `2fc3585bf9d1d2a86ecd562fb6c6441961758332`

Справочные исходники (не получают дополнительного гранта по этой записи):

- [`src/security.ts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/src/security.ts)

Research CLI redaction-delimiter-gate.mjs принимает корень источника (читает src/security.ts); остальные harness имеют собственные фиксированные условия.

## 3. Интеграция

Использовать точный security.ts из TECH-006, проверить единственность anchors; не применять dynamic patch к неизвестному коду. Запустить synthetic сравнения, сохранять known-secret/PEM/header folding/signed-query и прочие проверки. Проверять полный результат, snapshot/coverage, malformed/Unicode/ANSI, scope и отсутствие секретов. До интеграции необходимы независимый security review и измерения собственного транспорта, fallback.

Сохраняйте относительные импорты и условия зависимостей. Если необходимый файл не указан в каталоге, реализуйте собственный адаптер либо получите отдельное разрешение. Руководство не является готовым SDK; сверяйте интерфейсы с pinned source.

## 4. Пример

```sh
node research/e9/redaction-delimiter-gate.mjs .
```

Пример иллюстративный; имена fixture/example не относятся к реальным аккаунтам. Авторизация и конфигурация выполняются в своей среде.

## 5. Испытания и ограничения

Исторические исследования и проверки — в Appendix A файла TECHNOLOGY_LICENSE.md и E9 research.

RESEARCH; mixed 25 MiB local median CircleCI 2198.11→1497.64 ms, GHA 2166.52→1510.77 ms; warning-heavy +2.0%/+0.7%. Не обещать универсальный выигрыш.

[Исторический реестр доказательств](../../TECHNOLOGY_LICENSE.md) · [исследования E9](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/documentation/E9_RESEARCH_AND_ACCELERATION.md). Исторические результаты не подтверждают вашу интеграцию.

## 6. Атрибуция

Используется технология Znect / Жнец (Znect-god), ZNECT-CIB-TECH-013, Adaptive Core: conservative assignment-delimiter gate. Оригинал: https://github.com/Znect-god/znect-all-plugins/tree/ci-bridge-2.0/plugins/znect-ci-bridge. Поддержать первоначального автора: https://github.com/Znect-god/znect-all-plugins/blob/main/SUPPORT.md. Сохраняйте notices и указывайте изменения. Ссылка обязательна, пожертвования добровольны. Не выдавайте свой продукт за официальный Znect. Не присваиваются общие алгоритмы, сторонний код или патенты; юридическая цепочка прав и независимый аудит остаются открытыми.

Общая лицензия технологий: [TECHNOLOGY_LICENSE.md](../../TECHNOLOGY_LICENSE.md). Для новых версий, явно предложенных под ZTAL-1.1, действует правило 75% в разделе 6; прежние гранты ZTAL-1.0 не изменяются. Вопросы и предложения: https://github.com/Znect-god/znect-all-plugins/issues/41.
