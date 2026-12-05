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
