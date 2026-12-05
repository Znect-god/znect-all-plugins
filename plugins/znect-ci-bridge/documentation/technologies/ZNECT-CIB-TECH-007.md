# ZNECT-CIB-TECH-007 — Znect ArtifactGate — Нативная загрузка, квота и возобновление артефактов

**Public name / Публичное название:** Znect ArtifactGate.  
**Назначение:** Проверка допуска и квот при загрузке артефактов, поддерживаемая докачка.  
**Польза:** Контролирует разрешения на передачу файлов; позволяет возобновлять совместимые GET-загрузки при неизменном валидаторе.  
**Примечание:** наименование утверждено владельцем проекта 2026-12-05; внутренний ID, исходные реализации, исторические гранты и статус не изменены. Название не означает регистрацию товарного знака или мировую новизну.

**Исходный вклад:** Znect / Жнец (Znect-god).  
**Register name:** Scoped native artifact admission, download and resume.  
**Status:** IMPLEMENTED — исходная реализация, не финальный релиз.  
**Точный снимок:** [c83bd9c4937bfa68ecfc02f0bcd4308cb269628a](https://github.com/Znect-god/znect-all-plugins/tree/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge).  
**Грант:** [ZTAL-1.0](../../TECHNOLOGY_LICENSE.md), коммерческая интеграция перечисленного оригинального кода с обязательной атрибуцией.

## 1. Назначение и механизм

Проверять scope и каталог, использовать admission lease, безопасный redirect, streaming/backpressure и валидатор объекта. Native POST выдаёт короткоживущий одноразовый ticket, повторно авторизует при redemption.

## 2. Код и интерфейсы

- [`src/native-artifact.ts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/src/native-artifact.ts) — Git blob `c775c2b39ebf752854741a261262e5113caecf2f`
- [`src/artifact-admission.ts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/src/artifact-admission.ts) — Git blob `12d3a9026c060316cce5697ce74af40649bebdbf`
- [`src/security.ts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/src/security.ts) — Git blob `5cca1e49c1a61d5e9c0e02d2f166e0f86a5dacca`

Справочные исходники (не получают дополнительного гранта по этой записи):

- [`src/read-api.ts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/src/read-api.ts)

parseArtifactResume(headers), boundedArtifactStream(response,expectedSize,signal,options), artifactDownloadResponse(...), createArtifactAdmission(...), handleNativeArtifact(request,options). Ticket 60 s, one-use; native resume не поддерживается.

## 3. Интеграция

Подключить TECH-001,002,006,010, собственный квотный SQLite DO и авторизованный каталог. Выдавать ticket после явного запроса и подтверждённого path/execution; использовать same-origin HTTPS POST, не URL token. Передавать поток с backpressure и проверкой размера/validator; Range только для идентичного объекта. При отмене освобождать lease, не объявлять успех до получения точных байтов. Не переносить private bindings.

Сохраняйте относительные импорты и условия зависимостей. Если необходимый файл не указан в каталоге, реализуйте собственный адаптер либо получите отдельное разрешение. Руководство не является готовым SDK; сверяйте интерфейсы с pinned source.

## 4. Пример

```ts
// Для совместимого авторизованного GET:
// Range: bytes=<offset>-; If-Range: <verified strong validator>
// Серверный разбор: parseArtifactResume(request.headers).
```

Пример иллюстративный; имена fixture/example не относятся к реальным аккаунтам. Авторизация и конфигурация выполняются в своей среде.

## 5. Испытания и ограничения

- [`test/security.test.ts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/test/security.test.ts)
- [`test/standard-edition.test.ts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/test/standard-edition.test.ts)

В исходном проекте: npm ci, npm run check; для Relay отдельно npm run test:relay в Standard. Для своей интеграции повторить проверки.

Проверить чужую область, отзыв, reuse ticket, 429, отмену, обрыв, Content-Range, размер/хэш. 3 GB локально и 48.96 MB hosted — разные доказательства; предел реализации не гарантия live multi-GB.

[Исторический реестр доказательств](../../TECHNOLOGY_LICENSE.md) · [исследования E9](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/documentation/E9_RESEARCH_AND_ACCELERATION.md). Исторические результаты не подтверждают вашу интеграцию.

## 6. Атрибуция

Используется технология Znect / Жнец (Znect-god), ZNECT-CIB-TECH-007, Scoped native artifact admission, download and resume. Оригинал: https://github.com/Znect-god/znect-all-plugins/tree/ci-bridge-2.0/plugins/znect-ci-bridge. Поддержать первоначального автора: https://github.com/Znect-god/znect-all-plugins/blob/main/SUPPORT.md. Сохраняйте notices и указывайте изменения. Ссылка обязательна, пожертвования добровольны. Не выдавайте свой продукт за официальный Znect. Не присваиваются общие алгоритмы, сторонний код или патенты; юридическая цепочка прав и независимый аудит остаются открытыми.

Общая лицензия технологий: [TECHNOLOGY_LICENSE.md](../../TECHNOLOGY_LICENSE.md). Для новых версий, явно предложенных под ZTAL-1.1, действует правило 75% в разделе 6; прежние гранты ZTAL-1.0 не изменяются. Вопросы и предложения: https://github.com/Znect-god/znect-all-plugins/issues/41.
