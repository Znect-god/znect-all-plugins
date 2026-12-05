# UI acceptance — unified product

**Расширенная 2.0:** [DESIGN_2_0](DESIGN_2_0.md) — обязательная рабочая спецификация, Light/Dark/Necromantis + Auto, центр проектов, диагностика, сравнение, AI-отчёты, подключения, оба провайдера. Проверить новые сценарии, адаптивность, RU/EN, контраст, восстановление/экспорт темы и сохранение действующих подключений в единой E8; прежние пункты ниже сохраняются как регрессия. Промежуточные проверки только при серьёзной технической необходимости.

Source candidate: shared EN/RU control labels and messages; default from browser language; explicit EN/RU selector. System/light/dark themes and reduced-motion/focus styles. UI preferences live only in the current tab, never store token or logs. Provider names, identifiers, raw CI output and upstream error text remain original. Some composed status messages refresh on subsequent operations, not all are retranslatable live.
 
Manual acceptance on Android and desktop:
1. Open both public landing pages, change language and all three themes. Check 320–560px widths, wrapping, contrast, touch targets, keyboard and screen-reader labels. Verify token is not entered on MCP landing.
2. Standard authenticate, select project and connection, view runs and events. Open run/job, read details, choose observed step/execution and stdout/stderr, read tests and allowed text artifact. Raw text is not executable; never render CI data as HTML. Binary/credential artifacts must not be offered for text reading.
3. Verify 429 and partial markers, no background retry, scope change/close clears results and stale responses cannot be shown. Concurrent job control clicks blocked while same operation runs. Review/export summary and diagnostic JSON explicitly; no automatic AI upload.
4. Verify paired HTTPS health checks only against configured peer, no credentials cross-origin. UI status does not claim remote AI link.
5. Record exact SHA, browser/Android version, evidence and unresolved issues. Source unit/VM tests are not device acceptance. No production changes without approval.

## E8 — физическое устройство и TalkBack: обязательная финальная приёмка

Статус: **OPEN — требуется физическое устройство.** Не считать Chromium CDP, эмуляцию ширины экрана, виртуальные клавиатурные события или прохождение unit-тестов доказательством работы Android TalkBack. Проверять только согласованный изолированный кандидат 2.0 с подтверждёнными исходным SHA и версией развёртывания; не переключать production 1.0 ради проверки.

Проверка владельцем устройства или независимым тестировщиком после допуска кандидата:

| ID | Действие | Ожидаемый результат |
|---|---|---|
| A01 | Запустить TalkBack, открыть страницу подключения в Chrome Android. Пройти заголовки, поля, кнопки, выбор режима. | Все необходимые элементы имеют осмысленные имена, порядок чтения соответствует задаче. |
| A02 | Добавить две строки проектов вручную, затем через поиск и выбор доступных проектов. | Группы различимы по порядковому номеру; после явного добавления фокус переносится к первому полю добавленной строки. |
| A03 | Удалить среднюю и последнюю добавленную строку в публичной форме, мастере настройки и управлении проектами. | После удаления фокус остаётся на соседней кнопке удаления либо возвращается к кнопке добавления; оставшиеся группы перенумерованы, введённые данные сохранены. |
| A04 | Переключить RU/EN в открытой форме. | TalkBack получает новое доступное имя группы на выбранном языке; значения пользовательских полей не переводятся и не сбрасываются. |
| A05 | Включить крупный системный шрифт, портретный и альбомный режимы, пройти все темы Auto/Light/Dark/Angelus/Daimon/Necromantis. | Текст и кнопки доступны без обрезки; масштабирование, видимый фокус и контраст остаются пригодными для работы. |
| A06 | Открыть Web и MCP, выбрать проект, диагностику, журнал, поиск и экспорт. | Область и режим понятны; ошибки, частичные данные и статусы объявляются; фокус не теряется при смене проекта. |
| A07 | Проверить разрешённый тестовый бинарный файл через штатный диалог сохранения Android, отмену и повторное получение. | Нет утечки ключа в адресной строке; проверены имя, размер и SHA256 сохранённого файла, отсутствие ложного статуса успеха. |
| A08 | Завершить тестовую сессию, проверить отзыв ключей и очистку временных данных. | Доступ закрыт, действующие независимые подключения не изменены; не публикуются токены, private URL, содержимое журналов или персональные данные. |

Свидетельства: дата UTC, точный исходный SHA и развёрнутая версия, модель устройства, версия Android/Chrome/TalkBack, язык, тема, ориентация и масштаб шрифта, PASS/FAIL/BLOCKED по каждому ID с кратким описанием воспроизведения. Допускаются обезличенные записи экрана только с тестовыми данными. Физическое испытание остаётся открытым, пока нет фактического подтверждения; автоматические тесты дополняют его, не заменяют. Не требовать от владельца запуска сборок на телефоне. Объём передачи и тип тестового файла согласовываются заранее; A07 не является подтверждением multi-GB cloud gate.

