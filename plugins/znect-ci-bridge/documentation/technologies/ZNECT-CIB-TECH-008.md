# ZNECT-CIB-TECH-008 — Znect EventSeal — Подписанные события и защита от повторной доставки

**Public name / Публичное название:** Znect EventSeal.  
**Назначение:** Приём подписанных событий, проверка подлинности и защита от повторов.  
**Польза:** Отсекает неподтверждённые и повторные события с сохранением идентификаторов в пределах политики хранения.  
**Примечание:** наименование утверждено владельцем проекта 2026-12-05; внутренний ID, исходные реализации, исторические гранты и статус не изменены. Название не означает регистрацию товарного знака или мировую новизну.

**Исходный вклад:** Znect / Жнец (Znect-god).  
**Register name:** Signed event inbox with independent replay retention.  
**Status:** IMPLEMENTED — исходная реализация, не финальный релиз.  
**Точный снимок:** [c83bd9c4937bfa68ecfc02f0bcd4308cb269628a](https://github.com/Znect-god/znect-all-plugins/tree/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge).  
**Грант:** [ZTAL-1.0](../../TECHNOLOGY_LICENSE.md), коммерческая интеграция перечисленного оригинального кода с обязательной атрибуцией.

## 1. Назначение и механизм

Валидировать подпись точных исходных байтов, нормализовать событие и отдельно хранить replay ID, не смешивая его с ограниченной историей.

## 2. Код и интерфейсы

- [`src/events.ts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/src/events.ts) — Git blob `a1f263d68b67c2a05815e8f16ab5a473f75ff0ce`

Справочные исходники (не получают дополнительного гранта по этой записи):

- [`src/standard.ts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/src/standard.ts)

verifyCircleCiSignature(...), normalizeCircleCiWebhook(...), BuildEventStore. Использовать точные сигнатуры в исходниках и SQLite Durable Object.

## 3. Интеграция

Подключить registry TECH-001, собственный EVENT_STORE. Удалить исторические DEFAULT_PROJECT_SLUGS Znect, заменить явным собственным реестром и fail closed при отсутствии. Проверить собственный webhook secret на raw body до JSON.parse. Проверить project/timestamp, записывать replay ID атомарно; применять лимиты хранения, owner scope и безопасный cursor.

Сохраняйте относительные импорты и условия зависимостей. Если необходимый файл не указан в каталоге, реализуйте собственный адаптер либо получите отдельное разрешение. Руководство не является готовым SDK; сверяйте интерфейсы с pinned source.

## 4. Пример

```ts
// Псевдокод:
// raw body -> verifyCircleCiSignature -> normalizeCircleCiWebhook
// -> authorized project store -> safe projection
```

Пример иллюстративный; имена fixture/example не относятся к реальным аккаунтам. Авторизация и конфигурация выполняются в своей среде.

## 5. Испытания и ограничения

- [`test/events.test.ts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/test/events.test.ts)
- [`test/webhook-ingress.test.ts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/test/webhook-ingress.test.ts)

В исходном проекте: npm ci, npm run check; для Relay отдельно npm run test:relay в Standard. Для своей интеграции повторить проверки.

Проверить неверную подпись, чужой проект, replay после вытеснения истории/перезапуска. Локальные 16/16 SQLite controls, 502 события не подтверждают текущего внешнего отправителя.

[Исторический реестр доказательств](../../TECHNOLOGY_LICENSE.md) · [исследования E9](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/documentation/E9_RESEARCH_AND_ACCELERATION.md). Исторические результаты не подтверждают вашу интеграцию.

## 6. Атрибуция

Используется технология Znect / Жнец (Znect-god), ZNECT-CIB-TECH-008, Signed event inbox with independent replay retention. Оригинал: https://github.com/Znect-god/znect-all-plugins/tree/ci-bridge-2.0/plugins/znect-ci-bridge. Поддержать первоначального автора: https://github.com/Znect-god/znect-all-plugins/blob/main/SUPPORT.md. Сохраняйте notices и указывайте изменения. Ссылка обязательна, пожертвования добровольны. Не выдавайте свой продукт за официальный Znect. Не присваиваются общие алгоритмы, сторонний код или патенты; юридическая цепочка прав и независимый аудит остаются открытыми.

Общая лицензия технологий: [TECHNOLOGY_LICENSE.md](../../TECHNOLOGY_LICENSE.md). Для новых версий, явно предложенных под ZTAL-1.1, действует правило 75% в разделе 6; прежние гранты ZTAL-1.0 не изменяются. Вопросы и предложения: https://github.com/Znect-god/znect-all-plugins/issues/41.
