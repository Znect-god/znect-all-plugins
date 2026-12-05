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
