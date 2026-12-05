# ZNECT-CIB-TECH-005 — Znect DeltaTrace — Сопоставление диагностики и compact/delta

**Public name / Публичное название:** Znect DeltaTrace.  
**Назначение:** Сопоставление диагностики, снимков и compact/delta-передача.  
**Польза:** Сокращает повторную передачу неизменившейся информации при совместимых условиях.  
**Примечание:** наименование утверждено владельцем проекта 2026-12-05; внутренний ID, исходные реализации, исторические гранты и статус не изменены. Название не означает регистрацию товарного знака или мировую новизну.

**Исходный вклад:** Znect / Жнец (Znect-god).  
**Register name:** Scope-bound diagnostic comparison and compact/delta delivery.  
**Status:** IMPLEMENTED — исходная реализация, не финальный релиз.  
**Точный снимок:** [c83bd9c4937bfa68ecfc02f0bcd4308cb269628a](https://github.com/Znect-god/znect-all-plugins/tree/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge).  
**Грант:** [ZTAL-1.0](../../TECHNOLOGY_LICENSE.md), коммерческая интеграция перечисленного оригинального кода с обязательной атрибуцией.

## 1. Назначение и механизм

Сравнивать только совместимые snapshots одной области, различая новые, повторённые, ненаблюдавшиеся и неизвестные результаты. Компактная доставка привязана к scope checkpoint.

## 2. Код и интерфейсы

- [`src/diagnostic-comparison.ts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/src/diagnostic-comparison.ts) — Git blob `5533f47424dc45f8a776518568ac6927379d10cf`
- [`src/intelligent-diagnostics.ts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/src/intelligent-diagnostics.ts) — Git blob `67fd2d895ecff17ed81c220ee1918f5789c65ce5`

Справочные исходники (не получают дополнительного гранта по этой записи):

- [`src/read-api.ts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/src/read-api.ts)

compareDiagnosticSnapshots(baseline,current), snapshotFromDiagnostic(data,scope), compactCheckpointScope(projectId,connectionId,provider,nativeProject,runId,observed), compactDiagnosticDelivery(scope,summary,analysis,previous?).

## 3. Интеграция

Подключить TECH-004 и типы TECH-001. Создать ComparisonSnapshot с различными runId одной области; analysis может быть null. Не трактовать неполноту как отсутствие ошибок. Хранить checkpoint только у соответствующего клиента; при несовпадении версии/области получать полный результат. При смене проекта сбрасывать устаревшие данные. Не использовать checkpoint как токен.

Сохраняйте относительные импорты и условия зависимостей. Если необходимый файл не указан в каталоге, реализуйте собственный адаптер либо получите отдельное разрешение. Руководство не является готовым SDK; сверяйте интерфейсы с pinned source.

## 4. Пример

```ts
const delta = compareDiagnosticSnapshots(before, after);
const scope = compactCheckpointScope('app-one','ci-one',
 'circleci','gh/example/app','run-2',true);
const compact = compactDiagnosticDelivery(scope, summary, analysis);
```

Пример иллюстративный; имена fixture/example не относятся к реальным аккаунтам. Авторизация и конфигурация выполняются в своей среде.

## 5. Испытания и ограничения

- [`test/diagnostic-comparison.test.ts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/test/diagnostic-comparison.test.ts)
- [`test/intelligent-diagnostics.test.ts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/test/intelligent-diagnostics.test.ts)

В исходном проекте: npm ci, npm run check; для Relay отдельно npm run test:relay в Standard. Для своей интеграции повторить проверки.

Проверить разные scope, одинаковый run, изменение checkpoint и неполный анализ. Размер выигрыша зависит от данных; не гарантирует меньше сетевых запросов.

[Исторический реестр доказательств](../../TECHNOLOGY_LICENSE.md) · [исследования E9](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/documentation/E9_RESEARCH_AND_ACCELERATION.md). Исторические результаты не подтверждают вашу интеграцию.

## 6. Атрибуция

Используется технология Znect / Жнец (Znect-god), ZNECT-CIB-TECH-005, Scope-bound diagnostic comparison and compact/delta delivery. Оригинал: https://github.com/Znect-god/znect-all-plugins/tree/ci-bridge-2.0/plugins/znect-ci-bridge. Поддержать первоначального автора: https://github.com/Znect-god/znect-all-plugins/blob/main/SUPPORT.md. Сохраняйте notices и указывайте изменения. Ссылка обязательна, пожертвования добровольны. Не выдавайте свой продукт за официальный Znect. Не присваиваются общие алгоритмы, сторонний код или патенты; юридическая цепочка прав и независимый аудит остаются открытыми.

Общая лицензия технологий: [TECHNOLOGY_LICENSE.md](../../TECHNOLOGY_LICENSE.md). Для новых версий, явно предложенных под ZTAL-1.1, действует правило 75% в разделе 6; прежние гранты ZTAL-1.0 не изменяются. Вопросы и предложения: https://github.com/Znect-god/znect-all-plugins/issues/41.
