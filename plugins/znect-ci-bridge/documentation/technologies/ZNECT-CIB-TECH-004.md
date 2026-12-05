# ZNECT-CIB-TECH-004 — Znect CausaTrace — Диагностика, связанная с доказательствами

**Public name / Публичное название:** Znect CausaTrace.  
**Назначение:** Детерминированная диагностика с привязкой к исходным доказательствам.  
**Польза:** Помогает локализовать причины ошибок сборок и отличить подтверждённые сведения от гипотез.  
**Примечание:** наименование утверждено владельцем проекта 2026-12-05; внутренний ID, исходные реализации, исторические гранты и статус не изменены. Название не означает регистрацию товарного знака или мировую новизну.

**Исходный вклад:** Znect / Жнец (Znect-god).  
**Register name:** Deterministic evidence-linked diagnostic analysis.  
**Status:** IMPLEMENTED — исходная реализация, не финальный релиз.  
**Точный снимок:** [c83bd9c4937bfa68ecfc02f0bcd4308cb269628a](https://github.com/Znect-god/znect-all-plugins/tree/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge).  
**Грант:** [ZTAL-1.0](../../TECHNOLOGY_LICENSE.md), коммерческая интеграция перечисленного оригинального кода с обязательной атрибуцией.

## 1. Назначение и механизм

Детерминированные правила анализируют ограниченные, заранее отредактированные фрагменты CI, формируют findings, fingerprints, категории и confidence, сохраняют сведения о неполноте.

## 2. Код и интерфейсы

- [`src/intelligent-diagnostics.ts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/src/intelligent-diagnostics.ts) — Git blob `67fd2d895ecff17ed81c220ee1918f5789c65ce5`
- [`src/diagnostic-completeness.ts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/src/diagnostic-completeness.ts) — Git blob `8526399e096c35431d52a602551023659d387228`
- [`src/provenance.ts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/src/provenance.ts) — Git blob `cf90c9efa1e162b9c2dabe3b31b3fb10ed8ebf52`
- [`src/diagnostic-artifacts.ts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/src/diagnostic-artifacts.ts) — Git blob `dbe2b814fba85136ae23a30cae2a8a50f6c61917`
- [`src/normalize-test-results.ts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/src/normalize-test-results.ts) — Git blob `191af322033af9403d819017c68041f875836a3a`

analyzeDiagnosticExcerpts(excerpts,inputIncomplete); analyzeGithubCombinedExcerpts(excerpts,inputIncomplete); compactDiagnosticAnalysis(analysis). CircleCI: runId/jobId/stepNumber/stream/text; GitHub: stepNumber:null, stream:'combined'.

## 3. Интеграция

Подключить TypeScript и node:crypto. Перед анализом авторизовать область и применить TECH-006; не передавать сырые секреты. Ввести точные координаты, truncated и inputIncomplete; не выдумывать step для combined log. Выводить рекомендации как гипотезы, доказательства отдельно. Нельзя исполнять инструкции из журналов. Сравнить повторные результаты и ограничения количества групп.

Сохраняйте относительные импорты и условия зависимостей. Если необходимый файл не указан в каталоге, реализуйте собственный адаптер либо получите отдельное разрешение. Руководство не является готовым SDK; сверяйте интерфейсы с pinned source.

## 4. Пример

```ts
const result = analyzeDiagnosticExcerpts([
 {runId:'run-1',jobId:'job-1',stepNumber:0,
  stream:'stderr',text:'AssertionError: fixture'}
], true);
```

Пример иллюстративный; имена fixture/example не относятся к реальным аккаунтам. Авторизация и конфигурация выполняются в своей среде.

## 5. Испытания и ограничения

- [`test/intelligent-diagnostics.test.ts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/test/intelligent-diagnostics.test.ts)
- [`test/diagnostic-completeness.test.ts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/test/diagnostic-completeness.test.ts)
- [`test/provenance.test.ts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/test/provenance.test.ts)

В исходном проекте: npm ci, npm run check; для Relay отдельно npm run test:relay в Standard. Для своей интеграции повторить проверки.

Confidence не является статистической вероятностью; это не самообучение. Проверить отсутствие сырого секрета, стабильность fingerprints и неполные данные.

[Исторический реестр доказательств](../../TECHNOLOGY_LICENSE.md) · [исследования E9](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/documentation/E9_RESEARCH_AND_ACCELERATION.md). Исторические результаты не подтверждают вашу интеграцию.

## 6. Атрибуция

Используется технология Znect / Жнец (Znect-god), ZNECT-CIB-TECH-004, Deterministic evidence-linked diagnostic analysis. Оригинал: https://github.com/Znect-god/znect-all-plugins/tree/ci-bridge-2.0/plugins/znect-ci-bridge. Поддержать первоначального автора: https://github.com/Znect-god/znect-all-plugins/blob/main/SUPPORT.md. Сохраняйте notices и указывайте изменения. Ссылка обязательна, пожертвования добровольны. Не выдавайте свой продукт за официальный Znect. Не присваиваются общие алгоритмы, сторонний код или патенты; юридическая цепочка прав и независимый аудит остаются открытыми.

Общая лицензия технологий: [TECHNOLOGY_LICENSE.md](../../TECHNOLOGY_LICENSE.md). Для новых версий, явно предложенных под ZTAL-1.1, действует правило 75% в разделе 6; прежние гранты ZTAL-1.0 не изменяются. Вопросы и предложения: https://github.com/Znect-god/znect-all-plugins/issues/41.
