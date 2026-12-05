# ZNECT-CIB-TECH-010 — Znect ActionLens — GitHub Actions: безопасное чтение доказательств и ZIP

**Public name / Публичное название:** Znect ActionLens.  
**Назначение:** Адаптация доказательств GitHub Actions, обработка логов и ZIP с ограничениями.  
**Польза:** Приводит результаты GitHub Actions к общему формату и ограничивает риски обработки архивов.  
**Примечание:** наименование утверждено владельцем проекта 2026-12-05; внутренний ID, исходные реализации, исторические гранты и статус не изменены. Название не означает регистрацию товарного знака или мировую новизну.

**Исходный вклад:** Znect / Жнец (Znect-god).  
**Register name:** GitHub Actions evidence adapters and guarded log/artifact processing.  
**Status:** IMPLEMENTED — исходная реализация, не финальный релиз.  
**Точный снимок:** [c83bd9c4937bfa68ecfc02f0bcd4308cb269628a](https://github.com/Znect-god/znect-all-plugins/tree/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge).  
**Грант:** [ZTAL-1.0](../../TECHNOLOGY_LICENSE.md), коммерческая интеграция перечисленного оригинального кода с обязательной атрибуцией.

## 1. Назначение и механизм

Подтвердить repository/run/attempt/job, выполнять bounded GET, исключать provider credential при storage redirect, проверять ZIP и text evidence.

## 2. Код и интерфейсы

- [`src/providers/github-actions.mjs`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/src/providers/github-actions.mjs) — Git blob `0a33de93f1d0c57866fd92b01436e794c503f52b`
- [`src/providers/github-actions.d.mts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/src/providers/github-actions.d.mts) — Git blob `63653d352c9384118f8da4ff4a98bab06028293a`
- [`src/github-actions-config.mjs`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/src/github-actions-config.mjs) — Git blob `bcc04491d226740723fbbf47b0bbb5da75087f02`
- [`src/github-actions-config.d.mts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/src/github-actions-config.d.mts) — Git blob `819f059648d9087d4272dd17abae43d8f2a28460`
- [`src/github-actions-zip.mjs`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/src/github-actions-zip.mjs) — Git blob `4eb6c463b2da67a8a4ee0168d5e4a4eab01bc514`
- [`src/github-actions-zip.d.mts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/src/github-actions-zip.d.mts) — Git blob `a306e718644592d761cf6b84a269554e54e6ba3a`
- [`src/github-actions-diagnostics.ts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/src/github-actions-diagnostics.ts) — Git blob `6726fb55c8b9a0fa5673c10cec9408407df14130`
- [`src/github-actions-mcp.ts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/src/github-actions-mcp.ts) — Git blob `2963d7797aff0536f83d2ebebfd19bce992c4b04`

Справочные исходники (не получают дополнительного гранта по этой записи):

- [`src/read-api.ts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/src/read-api.ts)

GithubActionsMetadataReader, githubActionsRunId(run,attempt), parseGithubActionsRunId, parseGithubActionsJobId, readDiagnosticZip(bytes,textPath), allowedGithubDiagnosticTextPath, resolveGithubActionsConnection.

## 3. Интеграция

Подключить TECH-001,004,006 и Node crypto/zlib либо совместимый Worker. Использовать собственный scoped credential, проверить immutable repository ID и run attempt. На storage redirect исключить auth/cookies, проверять допустимый HTTPS host. ZIP ограниченно читать без распаковки путей на диск. Проверять входные и выходные лимиты, CRC, safe path и редакцию.

Сохраняйте относительные импорты и условия зависимостей. Если необходимый файл не указан в каталоге, реализуйте собственный адаптер либо получите отдельное разрешение. Руководство не является готовым SDK; сверяйте интерфейсы с pinned source.

## 4. Пример

```ts
const id = githubActionsRunId(12345, 1);
const parsed = parseGithubActionsRunId(id);
// До чтения подтвердить repository и attempt.
```

Пример иллюстративный; имена fixture/example не относятся к реальным аккаунтам. Авторизация и конфигурация выполняются в своей среде.

## 5. Испытания и ограничения

- [`test/providers-github-actions.test.ts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/test/providers-github-actions.test.ts)
- [`test/github-actions-zip.test.ts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/test/github-actions-zip.test.ts)
- [`test/github-actions-config.test.ts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/test/github-actions-config.test.ts)
- [`test/github-actions-diagnostics.test.ts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/test/github-actions-diagnostics.test.ts)

В исходном проекте: npm ci, npm run check; для Relay отдельно npm run test:relay в Standard. Для своей интеграции повторить проверки.

Проверить traversal, CRC, неверный attempt, запрещённый redirect, 429 и отсутствие credentials. 2 MiB limit диагностического ZIP не относится ко всем бинарным артефактам.

[Исторический реестр доказательств](../../TECHNOLOGY_LICENSE.md) · [исследования E9](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/documentation/E9_RESEARCH_AND_ACCELERATION.md). Исторические результаты не подтверждают вашу интеграцию.

## 6. Атрибуция

Используется технология Znect / Жнец (Znect-god), ZNECT-CIB-TECH-010, GitHub Actions evidence adapters and guarded log/artifact processing. Оригинал: https://github.com/Znect-god/znect-all-plugins/tree/ci-bridge-2.0/plugins/znect-ci-bridge. Поддержать первоначального автора: https://github.com/Znect-god/znect-all-plugins/blob/main/SUPPORT.md. Сохраняйте notices и указывайте изменения. Ссылка обязательна, пожертвования добровольны. Не выдавайте свой продукт за официальный Znect. Не присваиваются общие алгоритмы, сторонний код или патенты; юридическая цепочка прав и независимый аудит остаются открытыми.

Общая лицензия технологий: [TECHNOLOGY_LICENSE.md](../../TECHNOLOGY_LICENSE.md). Для новых версий, явно предложенных под ZTAL-1.1, действует правило 75% в разделе 6; прежние гранты ZTAL-1.0 не изменяются. Вопросы и предложения: https://github.com/Znect-god/znect-all-plugins/issues/41.
