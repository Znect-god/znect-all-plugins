# UI acceptance — unified product

**Расширенная 2.0:** [DESIGN_2_0](DESIGN_2_0.md) — обязательная рабочая спецификация, Light/Dark/Necromantis + Auto, центр проектов, диагностика, сравнение, AI-отчёты, подключения, оба провайдера. Проверить новые сценарии, адаптивность, RU/EN, контраст, восстановление/экспорт темы и сохранение действующих подключений в единой E8; прежние пункты ниже сохраняются как регрессия. Промежуточные проверки только при серьёзной технической необходимости.

Source candidate: shared EN/RU control labels and messages; default from browser language; explicit EN/RU selector. System/light/dark themes and reduced-motion/focus styles. UI preferences live only in the current tab, never store token or logs. Provider names, identifiers, raw CI output and upstream error text remain original. Some composed status messages refresh on subsequent operations, not all are retranslatable live.
 
Manual acceptance on Android and desktop:
1. Open both public landing pages, change language and all three themes. Check 320–560px widths, wrapping, contrast, touch targets, keyboard and screen-reader labels. Verify token is not entered on MCP landing.
2. Standard authenticate, select project and connection, view runs and events. Open run/job, read details, choose observed step/execution and stdout/stderr, read tests and allowed text artifact. Raw text is not executable; never render CI data as HTML. Binary/credential artifacts must not be offered for text reading.
3. Verify 429 and partial markers, no background retry, scope change/close clears results and stale responses cannot be shown. Concurrent job control clicks blocked while same operation runs. Review/export summary and diagnostic JSON explicitly; no automatic AI upload.
4. Verify paired HTTPS health checks only against configured peer, no credentials cross-origin. UI status does not claim remote AI link.
5. Record exact SHA, browser/Android version, evidence and unresolved issues. Source unit/VM tests are not device acceptance. No production changes without approval.
