// Only allowlisted theme and language preferences persist across pages/tabs. No credentials or diagnostics.
export const UI_TRANSLATIONS:Readonly<Record<string,string>>={
  "Contribute a verified repair (optional)": "Поделиться проверенным исправлением (необязательно)",
  "Off by default. Prepare a minimized contribution after an equivalent failed and successful test. No log or code is uploaded. GitHub Actions attempt-level test evidence is not yet available through this panel.": "По умолчанию выключено. Подготовьте обезличенную карточку после эквивалентных неуспешной и успешной проверок. Журналы и код не загружаются. Доказательства тестов конкретной попытки GitHub Actions пока недоступны в этой панели.",
  "Failed run UUID": "UUID неуспешной сборки",
  "Successful run UUID": "UUID успешной сборки",
  "Exact workflow name": "Точное имя workflow",
  "Exact job name": "Точное имя задания",
  "Private repository (owner/repo)": "Приватный репозиторий (owner/repo)",
  "Authorized intake HTTPS origin": "Доверенный HTTPS-адрес приёмника",
  "Generalized error signature": "Обобщённая сигнатура ошибки",
  "Tool version (or unknown)": "Версия инструмента (или unknown)",
  "Verification wording is generated from the observed CI test pair.": "Описание подтверждения формируется по наблюдаемой паре проверок CI.",
  "Use short generalized English descriptions in this pilot. Do not copy test names, logs, project paths, source code, secrets or private information.": "В этой версии используйте краткие обобщённые описания на английском. Не копируйте имена тестов, журналы, пути проекта, исходный код, секреты или приватные сведения.",
  "I am authorized by the project owner to prepare a generalized repair contribution. Participation is optional.": "Владелец проекта разрешил мне подготовить обобщённое исправление. Участие добровольное.",
  "I checked that the configuration, environment and test purpose are equivalent and the fix did not disable checks.": "Я проверил эквивалентность конфигурации, среды и назначения тестов; исправление не отключает проверки.",
  "Check evidence and preview contribution": "Проверить доказательства и просмотреть карточку",
  "Review digest:": "Контрольная сумма карточки:",
  "I reviewed this exact card and destination and confirm it contains no private or unauthorized content.": "Я проверил эту карточку и адрес назначения; в карточке нет приватных данных или сведений без разрешения на передачу.",
  "Copy reviewed contribution": "Копировать проверенную карточку",
  "Copy review digest": "Копировать контрольную сумму",
  "Open isolated intake": "Открыть изолированный приёмник",
  "Nothing is sent from this dashboard. Copy the card and digest into the separate trusted intake review page, or use the authorized CLI with a private mode-0600 file. Public enrollment is not activated.": "Панель ничего не отправляет. Перенесите карточку и контрольную сумму на отдельную доверенную страницу приёмника либо используйте разрешённый CLI с приватным файлом mode-0600. Публичная регистрация не активирована.",
  "Explicit permission and equivalent checks are required.": "Необходимо явное разрешение и подтверждение эквивалентности проверок.",
  "Enter the private repository identity for local review.": "Укажите репозиторий только для локальной проверки.",
  "Observed failed and passed tests matched. Review the exact minimized card; nothing was sent. Causality requires separate review.": "Наблюдаемые наборы неуспешных и успешных тестов совпали. Проверьте обезличенную карточку: ничего не отправлено. Причинность требует отдельной проверки.",
  "Evidence incomplete or contribution invalid. Nothing was prepared or sent.": "Доказательства неполны или карточка недопустима. Ничего не подготовлено и не отправлено.",
  "Reviewed contribution copied. Nothing sent. Save privately for the separate submit command.": "Проверенная карточка скопирована. Ничего не отправлено. Используйте отдельную страницу или приватный файл для отправки.",
  "Clipboard unavailable. Nothing sent.": "Буфер обмена недоступен. Ничего не отправлено.",
  "symptom": "Симптом",
  "remedy": "Исправление",
  "limitations": "Ограничения",
  "Only validated paths from the returned catalog are shown. Binary downloads require separately verified Standard access.": "Показаны только проверенные пути из полученного каталога. Для скачивания бинарных файлов нужен отдельно подтверждённый доступ Standard.",
  "Text preview supported": "Поддерживается текстовый просмотр",
  "Download descriptor returned; access not checked": "Получено описание загрузки; доступ не проверен",
  "Download not confirmed": "Загрузка не подтверждена",
  "Unknown": "Неизвестно",
  "Observed lifecycle phase": "Наблюдаемая фаза запуска",
  "Queued": "В очереди",
  "Started": "Запущен",
  "Ended": "Завершён",
  "Job": "Задание",
  "Job ID": "ID задания",
  "Observed job status": "Наблюдаемый статус задания",
  "Selected connections": "Выбранные подключения",
  "No project selected in a verified catalog.": "В проверенном каталоге проект не выбран.",
  "Catalog access only; provider reads and external AI client are checked separately.": "Только доступ к каталогу; чтение данных провайдера и внешний ИИ проверяются отдельно.",
  "Search displayed output": "Поиск в показанном выводе",
  "Search reviewed JSON": "Поиск в JSON для проверки",
  "Search only the displayed reviewed JSON, not the complete provider report.": "Поиск только по показанному JSON для проверки, не по полному отчёту провайдера.",
  "Inspect displayed line": "Просмотр строки показанного текста",
  "Displayed line number": "Номер строки показанного текста",
  "Show line context": "Показать контекст строки",
  "Matching line on this page": "Совпадающая строка на этой странице",
  "Choose a matching line": "Выберите совпадающую строку",
  "Line numbers refer to displayed text only, not original provider coordinates. Long lines are shortened.": "Номера относятся только к показанному тексту, а не к строкам исходного журнала провайдера. Длинные строки сокращены.",
  "Enter a positive whole displayed line number.": "Укажите положительный целый номер строки показанного текста.",
  "Displayed output is too large for local line navigation.": "Показанный вывод слишком велик для локального просмотра строки.",
  "Displayed line number out of range.": "Номер строки вне диапазона показанного текста.",
  "Displayed lines": "Показанные строки",
  "Selected displayed line": "Выбранная строка показанного текста",
  "Search only the displayed excerpt, not the complete provider log.": "Поиск только в показанном фрагменте, а не в полном журнале провайдера.",
  "Matching lines": "Совпадающие строки",
  "Showing first matches": "Показаны первые совпадения",
  "Showing matches": "Показаны совпадения",
  "Matching line range": "Диапазон совпадающих строк",
  "Previous search matches": "Предыдущие совпадения",
  "Next search matches": "Следующие совпадения",
  "Displayed output is too large for local search.": "Показанный вывод слишком велик для локального поиска.",
  "Copy displayed output": "Копировать показанный вывод",
  "Displayed output copied. Nothing has been sent to an AI.": "Показанный вывод скопирован. Данные не отправлялись ИИ.",
  "Search artifacts": "Поиск артефактов",
  "Filter artifact paths": "Фильтр по пути файла",
  "Artifact format": "Формат артефакта",
  "All formats": "Все форматы",
  "Text reports": "Текстовые отчёты",
  "Archives": "Архивы",
  "Android packages": "Пакеты Android",
  "Other files": "Другие файлы",
  "No matching artifacts": "Нет подходящих артефактов",
  "No matching artifacts on this page": "На этой странице нет подходящих артефактов",
  "Download descriptors on this page (access not checked)": "Описания загрузок на странице (доступ не проверен)",
  "Clear filters": "Очистить фильтры",
  "Available text files": "Доступные текстовые файлы",
  "Available downloads": "Доступные загрузки",
  "Unknown size": "Размер неизвестен",
  "Only validated paths from the returned catalog are shown. Download availability is checked when requested.": "Показаны только проверенные пути из полученного каталога. Доступность скачивания проверяется при запросе.",
  "Completeness not verified": "Полнота не подтверждена",
  "Run rows received on this page": "Получено строк запусков на этой странице",
  "Job rows received on this page": "Получено строк заданий на этой странице",
  "Artifact rows received on this page (before filtering)": "Получено строк артефактов на этой странице (до фильтрации)",
  "Next page indicated by this response.": "В этом ответе указана следующая страница.",
  "More pages indicated; this view is limited to 10 pages.": "Указаны дополнительные страницы; это представление ограничено 10 страницами.",
  "No next page indicated; catalog completeness is not verified.": "Следующая страница не указана; полнота каталога не подтверждена.",
  "Browser download could not be started.": "Не удалось запустить скачивание через браузер.",
  "Open GitHub Actions connection to inspect its history.": "Откройте подключение GitHub Actions для просмотра истории.",
  "Check visible CircleCI connections": "Проверить видимые подключения CircleCI",
  "GitHub Actions history is checked in its own panel.": "История GitHub Actions проверяется в собственной панели.",
  "Search this artifact page": "Поиск на странице артефактов",
  "View test summary": "Просмотреть сводку тестов",
  "Artifact availability": "Доступность артефакта",
  "All availability states": "Все состояния",
  "Not expired": "Срок не истёк",
  "Expired": "Срок истёк",
  "Expiry unknown": "Срок неизвестен",
  "Matching artifacts on this page": "Подходящие артефакты на странице",
  "Observed artifacts": "Наблюдаемые артефакты",
  "Excluded entries": "Исключённые записи",
  "Provider pagination end observed": "Достигнут конец пагинации провайдера",
  "Provider catalog coverage unknown": "Полнота каталога провайдера неизвестна",
  "Artifact catalog changed or invalid. Reload artifacts.": "Каталог изменился или недействителен. Загрузите артефакты заново.",
  "Search applies to the loaded page only. Use Next or Previous to view other pages.": "Поиск только по загруженной странице. Используйте Далее или Назад для остальных страниц.",
  "Workspace navigation": "Навигация рабочей области",
  "Diagnostics": "Диагностика",
  "Comparison": "Сравнение",
"Check Bridge authorization":"Проверить авторизацию моста",
"Private connection security":"Безопасность приватного подключения",
"Check the current credential without requesting CI logs or project data.":"Проверить текущие учётные данные без запроса журналов CI и данных проектов.",
"Static access keys are rotated by the server administrator. Remembered device access is managed separately.":"Статические ключи меняет администратор сервера. Запомненный доступ устройства управляется отдельно.",
"No current Bridge credential to check.":"Нет текущих учётных данных моста для проверки.",
"Bridge authorization not verified.":"Авторизация моста не подтверждена.",
"Bridge authorization check timed out.":"Истекло время проверки авторизации моста.",
"Security center":"Центр безопасности",
"Check only the key entered in this tab. The provider and external AI client require separate checks.":"Проверяется только ключ, введённый в этой вкладке. Провайдер и внешний ИИ проверяются отдельно.",
"Connection provider":"Провайдер подключения",
"Check connection security":"Проверить безопасность подключения",
"Revoke verified connection":"Отозвать проверенное подключение",
"I confirm revocation of this verified connection.":"Подтверждаю отзыв этого проверенного подключения.",
"Only saved keys and temporary sessions on this server can be checked here. Direct provider tokens and legacy keys are not managed here.":"Здесь проверяются только сохранённые ключи и временные сессии этого сервера. Прямые токены провайдеров и старые ключи здесь не управляются.",
"Manage or restore keys":"Управление и восстановление ключей",
"Security status not checked":"Безопасность подключения не проверена",
"Key is invalid, expired or not managed here.":"Ключ недействителен, истёк или не управляется здесь.",
"Security check rate limited.":"Достигнут лимит проверок безопасности.",
"Connection feature is disabled or unavailable.":"Функция подключения отключена или недоступна.",
"Security status could not be verified.":"Не удалось подтвердить безопасность подключения.",
"Bridge authorization verified for this request.":"Авторизация моста подтверждена для этого запроса.",
"Provider and external AI client not checked.":"Провайдер и внешний ИИ не проверены.",
"Saved until deleted; provider expiry is not verified.":"Сохранено до удаления; срок действия токена провайдера не проверен.",
"Temporary session expires (UTC):":"Срок действия временной сессии (UTC):",
"Shared daily read limit:":"Общий суточный лимит чтения:",
"Shared daily artifact byte limit:":"Общий суточный лимит байтов артефактов:",
"Remaining quota not disclosed.":"Остаток общей квоты не раскрывается.",
"Use the paired Web key to revoke this temporary session.":"Для отзыва этой временной сессии используйте парный Web-ключ.",
"Revoking this temporary session also revokes its paired MCP key.":"Отзыв временной сессии также отзывает парный MCP-ключ.",
"Only this connection will be revoked.":"Будет отозвано только это подключение.",
"Enter a managed Bridge key for this mode, not a provider token.":"Введите управляемый ключ моста для этого режима, а не токен провайдера.",
"Checking security status…":"Проверка безопасности подключения…",
"Security status checked":"Статус безопасности проверен",
"Revoking connection…":"Отзыв подключения…",
"Revocation not confirmed. Check the connection again.":"Отзыв не подтверждён. Проверьте подключение снова.",
"Revocation confirmed; the old key is denied.":"Отзыв подтверждён: старый ключ отклонён.",
"Deletion acknowledged; follow-up denial not verified.":"Удаление подтверждено сервером; повторный отказ доступа не проверен.",
  "Read diagnostic text": "Читать диагностический текст",
  "Diagnostic text path": "Путь диагностического файла",
  "Last displayed artifact text": "Последний показанный текст артефакта",
  "Artifact ID": "ID артефакта",
  "The returned text is empty.": "Возвращённый текст пуст.",
  "Artifact file only; original provider completeness is not verified.": "Только файл артефакта; полнота оригинала провайдера не подтверждена.",
  "Select baseline attempt": "Выберите базовую попытку",
  "Baseline attempt": "Базовая попытка",
  "MCP access verified. Select a GitHub Actions connection.": "MCP-доступ проверен. Выберите подключение GitHub Actions.",
  "Web access verified. Select a GitHub Actions connection.": "Web-доступ проверен. Выберите подключение GitHub Actions.",
  "No registered GitHub Actions connections.": "Нет зарегистрированных подключений GitHub Actions.",
  "Select Refresh runs to inspect this connection.": "Нажмите «Обновить запуски», чтобы проверить это подключение.",
  "Verify Bridge access first.": "Сначала проверьте доступ к мосту.",
  "Use the verified Bridge access above. Select a registered GitHub Actions connection.": "Используйте проверенный доступ к мосту выше. Выберите зарегистрированное подключение GitHub Actions.",
  "Confirm browser download.": "Подтвердите загрузку браузером.",
  "Saved until deleted; GitHub token expiry still applies.": "Сохранено до удаления; срок действия токена GitHub по-прежнему учитывается.",
  "Copy your Bridge key before leaving this page. Disconnect clears local keys but does not revoke server access.": "Скопируйте ключ моста перед уходом со страницы. Отключение очищает локальные ключи, но не отзывает серверный доступ.",
  "Do not enter GitHub or Worker secrets in these CircleCI fields.": "Не вводите секреты GitHub или Worker в поля CircleCI.",
  "Connect GitHub Actions independently in the corresponding access mode.": "Подключите GitHub Actions независимо в нужном режиме доступа.",
  "Disconnected. The server connection is not revoked.": "Отключено. Серверное подключение не отозвано.",
  "GitHub connection revoked.": "Подключение GitHub отозвано.",
  "Revoke this GitHub connection?": "Отозвать это подключение GitHub?",
  "GitHub connection created. Copy your key.": "Подключение GitHub создано. Скопируйте ключ.",
  "No GitHub items in this page.": "На этой странице нет элементов GitHub.",
  "No GitHub runs in this page.": "На этой странице нет запусков GitHub.",
  "GitHub data loaded.": "Данные GitHub загружены.",
  "Artifact test observations": "Наблюдения тестов артефакта",
  "Observed records (not suite totals)": "Наблюдаемые записи (не полный набор тестов)",
  "Passed": "Пройдено",
  "Failed": "Не пройдено",
  "Skipped": "Пропущено",
  "Partial summary; some records may be missing.": "Частичная сводка; часть записей может отсутствовать.",
  "Observed test counts unavailable or inconsistent.": "Число наблюдаемых записей недоступно или противоречиво.",
  "No observed records returned (0); this does not establish that no tests ran.": "Возвращено 0 наблюдаемых записей; это не означает, что тесты не запускались.",
  "Test observations unavailable; counts are unknown.": "Наблюдения тестов недоступны; числа неизвестны.",
  "Artifact only; attempt, job and full-run test coverage are not verified.": "Только артефакт; полнота тестов попытки, задания и всей сборки не подтверждена.",
  "Invalid GitHub key or configuration.": "Некорректный ключ или конфигурация GitHub.",
  "GitHub request cancelled.": "Запрос GitHub отменён.",
  "GitHub request failed.": "Ошибка запроса GitHub.",
  "Invalid GitHub response.": "Некорректный ответ GitHub.",
  "GitHub access or report could not be verified.": "Не удалось проверить доступ GitHub или отчёт.",
  "GitHub Actions connection unavailable.": "Подключение GitHub Actions недоступно.",
  "GitHub Bridge key invalid or expired.": "Ключ моста GitHub недействителен или просрочен.",
  "Load GitHub artifacts": "Загрузить артефакты GitHub",
  "Load GitHub jobs": "Загрузить задания GitHub",
  "Refresh runs": "Обновить запуски",
  "Observed data only. Repository access and test coverage are not guaranteed by a registered key.": "Только наблюдаемые данные. Регистрация ключа не гарантирует доступ к репозиторию и полноту тестов.",
  "Revoke GitHub connection": "Отозвать подключение GitHub",
  "GitHub Bridge key for this mode": "Ключ моста GitHub для этого режима",
  "Create GitHub connection": "Создать подключение GitHub",
  "I agree to keep this GitHub token encrypted on this server until I delete the connection.": "Согласен на зашифрованное хранение токена GitHub на сервере до удаления подключения.",
  "Use a fine-grained token restricted to this repository with Actions read access. Never enter a Worker secret.": "Используйте fine-grained токен с правом чтения Actions только для этого репозитория. Не вводите секрет Worker.",
  "GitHub Actions read token": "Ключ чтения GitHub Actions",
  "Numeric GitHub repository ID": "Числовой ID репозитория GitHub",
  "Repository (owner/repo)": "Репозиторий (owner/repo)",
  "Create GitHub Actions connection": "Создать подключение GitHub Actions",
  "Connect an independent GitHub Actions repository. CircleCI keys are not used here.": "Подключите репозиторий GitHub Actions независимо. Ключи CircleCI здесь не используются.",
  "Review declared dependencies, lockfile and repository availability.": "Проверьте объявленные зависимости, файл фиксации версий и доступность репозитория.",
  "Validate the configuration and required inputs against the selected CI schema.": "Проверьте конфигурацию и необходимые входные параметры по схеме выбранной CI-системы.",
  "Inspect the first compiler diagnostic and its referenced source location.": "Изучите первое сообщение компилятора и указанное в нём место исходного кода.",
  "Review the failing test and its structured report; distinguish test failure from setup failure.": "Изучите упавший тест и структурированный отчёт; отличайте ошибку теста от ошибки подготовки.",
  "Check provider connectivity, DNS, TLS and service availability within the authorized environment.": "Проверьте соединение с провайдером, DNS, TLS и доступность сервисов в разрешённой среде.",
  "Inspect runner resource measurements, disk usage and configured memory limits.": "Проверьте показатели ресурсов исполнителя, использование диска и ограничения памяти.",
  "Verify scoped access, credential validity and permissions without exposing secret values.": "Проверьте область доступа, действительность ключей и права, не раскрывая секреты.",
  "Inspect runner provisioning and CI provider status before changing project code.": "Проверьте подготовку исполнителя и состояние провайдера CI, прежде чем менять код проекта.",
  "Run analysis": "Анализ запуска",
  "Analyze observed failures": "Анализировать наблюдаемые ошибки",
  "Compare runs": "Сравнить запуски",
  "Baseline run": "Базовый запуск",
  "Current run": "Текущий запуск",
  "Choose an observed run": "Выберите наблюдаемый запуск",
  "Find successful baseline": "Найти успешный базовый запуск",
  "No eligible baseline in the observed sample.": "В наблюдаемой выборке нет подходящего базового запуска.",
  "Baseline candidate selected. Review before comparing.": "Выбран кандидат на базовый запуск. Проверьте перед сравнением.",
  "Observed comparison only; resolution is not verified.": "Сравнение наблюдений; устранение ошибок не подтверждено.",
  "Root cause is unconfirmed. Rule confidence is not causal probability.": "Первопричина не подтверждена. Уверенность правила не является вероятностью причины.",
  "Coverage is incomplete.": "Покрытие неполное.",
  "Coverage is limited to the inspected excerpts.": "Покрытие ограничено изученными фрагментами.",
  "No rule matches in the observed excerpts.": "В наблюдаемых фрагментах совпадений правил нет.",
  "Occurrences": "Совпадения",
  "Evidence coordinates": "Координаты свидетельства",
  "Returned evidence coordinates / observed matches": "Возвращённые координаты доказательств / наблюдаемые совпадения",
  "Coordinates refer only to inspected excerpts, not full logs.": "Координаты относятся только к проверенным фрагментам, не к полным журналам.",
  "Some observed matches have no returned coordinate.": "Для части наблюдаемых совпадений координаты не возвращены.",
  "Observed match count not supplied.": "Число наблюдаемых совпадений не передано.",
  "No observed matches in the returned finding.": "В возвращённом результате нет наблюдаемых совпадений.",
  "Lines": "Строки",
  "Possible cause": "Возможная причина",
  "Rule confidence": "Уверенность правила",
  "moderate": "средняя",
  "high": "высокая",
  "Comparison findings": "Результаты сравнения",
  "No comparison findings were returned.": "Результаты сравнения не были возвращены.",
  "Filter returned findings by status": "Фильтр возвращённых результатов по статусу",
  "All returned findings": "Все возвращённые результаты",
  "Newly observed": "Новое наблюдение",
  "Repeated observation": "Повторное наблюдение",
  "Not observed (resolution not verified)": "Не наблюдалось (исправление не подтверждено)",
  "Baseline unknown": "Базовое состояние неизвестно",
  "Current unknown": "Текущее состояние неизвестно",
  "Unknown comparison": "Неизвестный результат сравнения",
  "Showing returned comparison findings (view only)": "Показано возвращённых результатов сравнения (только вид)",
  "No returned findings with this status.": "Нет возвращённых результатов с этим статусом.",
  "Filtering affects this view only, not report export.": "Фильтрация меняет только этот вид, не экспорт отчёта.",
  "repeated": "повторяется",
  "newly_observed": "новое наблюдение",
  "not_observed": "не наблюдается",
  "baseline_unknown": "базовое состояние неизвестно",
  "current_unknown": "текущее состояние неизвестно",
  "Matched job observations": "Сопоставленные наблюдения заданий",
  "Sort matched job observations": "Сортировка сопоставленных заданий",
  "Original order": "Исходный порядок",
  "Current observed duration (longest first)": "Наблюдаемая длительность сейчас (сначала наибольшая)",
  "Observed duration increase (largest first)": "Наблюдаемый прирост длительности (сначала наибольший)",
  "Failed observed test records delta (highest first)": "Изменение числа неуспешных наблюдаемых записей тестов (сначала наибольшее)",
  "No comparable job pairs were observed.": "Сопоставимых пар заданий не наблюдалось.",
  "Duration delta (ms)": "Изменение длительности (мс)",
  "Observed duration (ms)": "Наблюдаемая длительность (мс)",
  "Observed job start–end interval (ms)": "Наблюдаемый интервал начала–окончания задания (мс)",
  "Known observed intervals in loaded job rows": "Известные наблюдаемые интервалы загруженных строк заданий",
  "Unknown intervals": "Неизвестные интервалы",
  "Longest observed interval (ms)": "Наибольший наблюдаемый интервал (мс)",
  "Rows at longest interval": "Строк с наибольшим интервалом",
  "Job IDs": "ID заданий",
  "Additional rows at longest interval not listed here": "Другие строки с наибольшим интервалом здесь не перечислены",
  "Loaded rows before local filter; not complete provider timing or resource usage.": "Загруженные строки до локального фильтра; это не полное время провайдера и не расход ресурсов.",
  "Pair-relative scale": "Шкала внутри пары",
  "Failed observed test records delta": "Изменение числа неуспешных записей тестов",
  "Failed / observed test records (not suite totals)": "Неуспешные / наблюдаемые записи тестов (не полный набор)",
  "Observed records delta": "Изменение числа наблюдаемых записей",
  "Not available": "Недоступно",
  "Analysis unavailable or invalid.": "Анализ недоступен или некорректен.",
  "Loading scoped analysis…": "Загрузка анализа выбранного подключения…",
  "Analysis loaded.": "Анализ загружен.",
  "Analysis request failed. Retry explicitly.": "Запрос анализа не выполнен. Повторите вручную.",
  "Cancel analysis": "Отменить анализ",
  "Analysis cancelled.": "Анализ отменён.",
  "Baseline and current run must be distinct.": "Базовый и текущий запуски должны различаться.",
  "Different or unknown branch; job equivalence is not established.": "Ветка отличается или неизвестна; эквивалентность заданий не установлена.",
  "Execution equivalence is not verified.": "Эквивалентность исполнения не подтверждена.",
  "Project center": "Центр проектов",
  "Open a connection to inspect its history.": "Откройте подключение для просмотра его истории.",
  "Observed run history": "Наблюдаемая история запусков",
  "Run date unavailable": "Дата запуска недоступна",
  "Search projects": "Поиск проектов",
  "Search by project or connection": "Поиск по проекту или подключению",
  "Provider filter": "Фильтр провайдера",
  "All providers": "Все провайдеры",
  "Status filter": "Фильтр состояния",
  "All statuses": "Все состояния",
  "Observed success": "Наблюдается успех",
  "Observed failure": "Наблюдается ошибка",
  "Observed other status": "Другой наблюдаемый статус",
  "Not checked": "Не проверено",
  "No dated run in sample": "Нет запуска с датой в выборке",
  "Latest date tied in sample": "В выборке совпадает самая свежая дата",
  "Multiple runs share the latest observed date; no single latest run is confirmed.": "У нескольких запусков совпадает самая свежая наблюдаемая дата; единственный последний запуск не подтверждён.",
  "History unavailable": "История недоступна",
  "Sort projects": "Сортировка проектов",
  "Project name (A–Z)": "Название проекта (А–Я)",
  "Last observation first": "Последняя проверка сначала",
  "Status group": "По состоянию",
  "Check visible connections": "Проверить видимые подключения",
  "Previous page": "Предыдущая страница",
  "Next page": "Следующая страница",
  "No matching connections.": "Нет подходящих подключений.",
  "Only the visible page is checked on demand. No background polling.": "По запросу проверяется только видимая страница. Фоновый опрос отсутствует.",
  "Latest dated run in a limited sample": "Последний датированный запуск в ограниченной выборке",
  "Checked at": "Проверено",
  "Observed sample": "Наблюдаемая выборка",
  "Open project": "Открыть проект",
  "Open observed run": "Открыть наблюдаемый запуск",
  "Checking visible connections…": "Проверяем видимые подключения…",
  "Page check finished. Other connections were not refreshed.": "Проверка страницы завершена. Остальные подключения не обновлялись.",
  "Page check stopped. Remaining connections were not checked.": "Проверка остановлена. Остальные подключения не проверены.",
  "Connections": "Подключения",
  "Page": "Страница",
  "Support the original author": "Поддержать первоначального автора",
  "Original project": "Оригинальный проект",
  "Third-party notices": "Уведомления о сторонних компонентах",
  "License": "Лицензия",
  "Read-only CircleCI dashboard · registered Znect projects": "Панель CircleCI · только чтение · зарегистрированные проекты",
  "FREE WEB ACCESS": "ВЕБ-ДОСТУП",
  "Secure access": "Защищённый доступ",
  "Paste a personal CircleCI API token for direct access without registration, or use a saved Bridge key. CircleCI personal tokens can have write permissions; this Bridge only reads CI data. Do not enter GitHub or Worker secrets.": "Вставьте персональный API-токен CircleCI для прямого доступа без регистрации либо сохранённый ключ CI Bridge. Персональный токен CircleCI может иметь права записи; мост только читает данные CI. Не вводите токены GitHub и секреты Worker.",
  "Treat the entered value as a CircleCI token (including 64-character tokens)": "Использовать введённое значение как токен CircleCI (включая 64-символьные токены)",
  "Connected. Project catalog is partial.": "Подключено. Список проектов неполный.",
  "For direct CircleCI access in a compatible external MCP client, use Bearer circleci-mcp: followed immediately by your personal CircleCI token. Saved Bridge keys remain supported.": "Для прямого доступа CircleCI в совместимом внешнем MCP-клиенте используйте Bearer circleci-mcp: и сразу после двоеточия ваш персональный токен CircleCI. Сохранённые ключи моста также поддерживаются.",
  "Web access token or CircleCI API token": "Токен Web или API-токен CircleCI",
  "MCP access token or CircleCI API token": "Токен MCP или API-токен CircleCI",
  "Configuration files contain no credentials. Encrypted access files can contain your full CircleCI personal token in direct mode or a Bridge access key in saved mode. Keep them private; never share them with an AI chat.": "Файлы конфигурации не содержат ключей. Зашифрованные файлы могут содержать полный персональный токен CircleCI в прямом режиме или ключ моста в режиме сохранённого подключения. Храните их в тайне; не передавайте в чат ИИ.",
  "For direct access, revoke the token in CircleCI. For a saved Bridge connection, delete that connection on the personal session page. A password is required every time the encrypted file is opened.": "Для прямого доступа отзовите токен в CircleCI. Для сохранённого подключения удалите его на странице личной сессии. Для открытия зашифрованного файла каждый раз требуется пароль.",
  "CircleCI project catalog unavailable.": "Не удалось получить каталог проектов CircleCI.",
  "Use the CircleCI API token on the main page to create separate saved Web and MCP keys, or sign in with an existing key. This hosted bridge also accepts the original Znect Bridge keys. Keys from other installations must be registered with your own CircleCI access. A successful key login does not guarantee that CircleCI project data is available.": "Используйте API-токен CircleCI на главной странице для создания отдельных сохраняемых ключей Web и MCP или войдите существующим ключом. На нашем сервере также принимаются ключи исходного моста Znect. Ключи других установок необходимо зарегистрировать с собственным доступом CircleCI. Успешный вход по ключу не гарантирует доступность данных проектов CircleCI.",
  "API — connect or restore existing keys": "API — подключение и восстановление ключей",
  "CircleCI rejected project catalog access (401).": "CircleCI отклонил доступ к каталогу проектов (401).",
  "CircleCI rejected organization catalog access (401). Check that this is a personal CircleCI API token, not a Bridge key.": "CircleCI отклонил доступ к каталогу организаций (401). Проверьте, что введён персональный API-токен CircleCI, а не ключ моста.",
  "Web access token": "Токен веб-доступа",
  "Enter your Web access token": "Введите токен веб-доступа",
  "Connect": "Подключиться",
  "Clear token": "Отключиться",
  "Your web token stays in this tab's memory and is not saved to browser storage.": "Токен остаётся в памяти вкладки и не сохраняется в хранилище браузера.",
  "Recent runs": "Последние сборки",
  "Refresh": "Обновить",
  "Export assistant report": "Отчёт для ИИ",
  "Save full run report": "Сохранить полный отчёт сборки",
  "Cancel full report": "Отменить получение отчёта",
  "Contains observed job log text, test results and artifact inventory. It does not prove complete provider-original logs or binary contents. Review report identity and coverage before sharing.": "Содержит наблюдаемый текст журналов заданий, результаты тестов и каталог артефактов. Это не доказательство полноты исходных журналов провайдера или содержимого бинарных файлов. Проверьте идентичность и охват отчёта перед передачей.",
  "Collecting full report…": "Получение полного отчёта…",
  "Full report cancelled.": "Получение отчёта отменено.",
  "Full report is not enabled on this connection.": "Полные отчёты не включены для этого подключения.",
  "Full report exceeds the server capacity.": "Объём отчёта превышает возможности сервера.",
  "Full report unavailable. No complete file was saved.": "Полный отчёт недоступен. Полный файл не сохранён.",
  "Report bytes verified. Browser download requested; completion is not confirmed. Review report identity and coverage before sharing.": "Байты отчёта проверены. Загрузка браузером запрошена; завершение не подтверждено. Проверьте идентичность и охват отчёта перед передачей.",
  "Full report verification failed. No complete file was saved.": "Проверка отчёта не пройдена. Полный файл не сохранён.",
  "Project": "Проект",
  "Project ID": "ID проекта",
  "Select Znect project": "Выберите проект Znect",
  "CI connection": "Подключение CI",
  "Select CircleCI connection": "Выберите подключение CircleCI",
  "Report profile": "Тип отчёта",
  "Copy reviewed JSON": "Копировать проверенный JSON",
  "Preview compact report": "Просмотреть компактный отчёт",
  "Preview report changes": "Просмотреть изменения отчёта",
  "Changes require the previous compact report. Checkpoints compare observed sections, not immutable logs.": "Для изменений нужен предыдущий компактный отчёт. Контрольные точки сравнивают наблюдаемые разделы, а не неизменяемые журналы.",
  "Compact report": "Компактный отчёт",
  "Report changes": "Изменения отчёта",
  "Summary intentionally omits diagnostics.": "Краткий отчёт намеренно не содержит диагностику.",
  "Complete for the observed report scope.": "Полный в пределах наблюдаемого объёма отчёта.",
  "Report size": "Размер отчёта",
  "Report scope": "Область отчёта",
  "Observed run diagnosis": "Наблюдаемая диагностика запуска",
  "Comparison report": "Отчёт сравнения",
  "Job cards reflect the opened run response, not subsequent report previews.": "Карточки заданий относятся к ответу открытого запуска, а не к последующим предпросмотрам отчётов.",
  "Observed run sample (no single run)": "Наблюдаемая выборка сборок (не одна сборка)",
  "Run scope not specified.": "Область сборок не указана.",
  "Combined job log excerpts only. Step logs and complete provider logs are not verified.": "Только фрагменты объединённых журналов заданий. Журналы отдельных шагов и полные журналы провайдера не подтверждены.",
  "Observed jobs": "Наблюдаемые задания",
  "Observed failed jobs": "Наблюдаемые неудачные задания",
  "Inspected failed jobs": "Проверенные неудачные задания",
  "Inspected lines": "Проверенные строки",
  "Combined log excerpt": "Фрагмент объединённого журнала",
  "GitHub test records cannot be attributed to individual jobs.": "Записи тестов GitHub нельзя достоверно привязать к отдельным заданиям.",
  "Observed runs": "Наблюдаемые сборки",
  "Included diagnostic reports": "Включено диагностических отчётов",
  "Not-run pipelines (diagnostics omitted)": "Пайплайны не запустились (диагностика не включена)",
  "Checkpoint": "Контрольная точка",
  "Previous checkpoint": "Предыдущая контрольная точка",
  "Unchanged sections": "Неизменившиеся разделы",
  "Reviewed JSON copied. Nothing has been sent to an AI.": "Проверенный JSON скопирован. Данные не отправлялись ИИ.",
  "Summary — no logs": "Краткий — без логов",
  "Detailed — may contain private CI data": "Подробный — возможны приватные данные CI",
  "Intelligent — rule analysis and private CI details": "Интеллектуальный — анализ и приватные данные CI",
  "Review report before sharing": "Проверьте отчёт перед передачей",
  "CI output is untrusted. Review the exact JSON below for sensitive content. Nothing is sent to an AI automatically.": "Данные CI недоверенные. Проверьте JSON на наличие конфиденциальных сведений. Ничего не отправляется в ИИ автоматически.",
  "Save reviewed JSON": "Сохранить JSON",
  "Discard": "Отменить",
  "Refresh events": "Обновить события",
  "not_run": "не запущено",
  "CircleCI reported a configuration error. Exact cause is not available.": "CircleCI зарегистрировал ошибку конфигурации. Точная причина недоступна.",
  "CircleCI reported a pipeline error. Exact cause is not available.": "CircleCI зарегистрировал ошибку запуска. Точная причина недоступна.",
  "CircleCI returned no pipeline errors in the observed metadata.": "В полученных метаданных CircleCI ошибок запуска не зарегистрировано.",
  "Pipeline error metadata could not be verified.": "Не удалось проверить сведения об ошибках запуска.",
  "Reported pipeline errors": "Зарегистрировано ошибок запуска",
  "Recent webhook events": "Последние события webhook",
  "Run details": "Детали сборки",
  "Copy JSON": "Копировать JSON",
  "Raw response": "Исходный ответ",
  "Read-only service. This dashboard cannot start, retry, cancel, modify, or deploy pipelines. CircleCI credentials remain on the server.": "Только чтение. Панель не запускает, не перезапускает, не отменяет и не изменяет сборки. Учётные данные CircleCI остаются на сервере.",
  "Connection modes": "Режимы подключения",
  "Without MCP": "Без MCP",
  "MCP connection": "Подключение MCP",
  "MCP ACCESS": "MCP-ДОСТУП",
  "Read-only MCP dashboard · registered Znect projects": "Панель MCP · только чтение · зарегистрированные проекты",
  "Rate limited. Wait before requesting again.": "Лимит запросов. Повторите позже.",
  "MCP request timed out.": "Превышено время ожидания ответа MCP.",
  "Copy endpoint": "Копировать адрес",
  "Endpoint copied.": "Адрес скопирован.",
  "MCP access token": "Токен MCP",
  "Enter your MCP access token": "Введите токен MCP",
  "MCP access has not been verified.": "Доступ MCP не проверен.",
  "This browser is an MCP client. Connecting here does not authorize another AI client.": "Браузер работает как MCP-клиент. Это подключение не авторизует другой ИИ-клиент.",
  "MCP access verified. AI client authorization is separate.": "Доступ MCP подтверждён. Авторизация внешнего ИИ выполняется отдельно.",
  "MCP response received.": "Ответ MCP получен.",
  "MCP access denied.": "Доступ MCP отклонён.",
  "MCP request failed.": "Запрос MCP не выполнен.",
  "MCP tool failed.": "Инструмент MCP вернул ошибку.",
  "Invalid MCP response.": "Некорректный ответ MCP.",
  "MCP response exceeds the size limit.": "Ответ MCP превышает допустимый размер.",
  "MCP response unavailable.": "Ответ MCP недоступен.",
  "Diagnose run": "Диагностика сборки",
  "REST API · GitHub · Web": "REST API · GitHub · Web",
  "MCP Server · MCP Clients": "MCP-сервер · MCP-клиенты",
  "With MCP": "С MCP",
  "The MCP endpoint uses its own access token in an authorized MCP client. The web access token is not used here.": "Для MCP используется отдельный токен в авторизованном MCP-клиенте. Токен веб-доступа здесь не используется.",
  "MCP client connectivity has not been verified by opening this page.": "Открытие страницы не подтверждает подключение MCP-клиента.",
  "Optional independent mode": "Дополнительный независимый режим",
  "Page loaded; health not checked": "Страница открыта; доступность не проверена",
  "CircleCI: use an authenticated read probe.": "CircleCI: необходима авторизованная проверка чтения.",
  "MCP client: call get_bridge_info, then get_status for your project. This page does not authenticate the AI client.": "В MCP-клиенте вызовите get_bridge_info, затем get_status для проекта. Эта страница не авторизует ИИ-клиент.",
  "Worker REST, webhook history and manual JSON export. MCP is not required.": "Worker REST, история webhook и ручной экспорт JSON. MCP не требуется.",
  "Configured · not checked": "Настроено · не проверено",
  "Not configured": "Не настроено",
  "Open this mode": "Открыть режим",
  "Ask the operator to configure the counterpart HTTPS origin. Both modes can run separately.": "Администратор может настроить адрес HTTPS второго режима. Оба работают независимо.",
  "Check Bridge availability": "Проверить доступность моста",
  "Bridge availability, CircleCI access and AI-client authorization are separate checks. No credentials are sent to the other mode.": "Доступность моста, CircleCI и авторизация ИИ проверяются отдельно. Токены не передаются между режимами.",
  "Use an authorized MCP client for diagnostics. No tokens are entered on this public page.": "Для диагностики используйте авторизованный MCP-клиент. На публичной странице токены не вводятся.",
  "Initial setup": "Первоначальная настройка",
  "Configure only your own Worker. Set the setup key in Cloudflare Secrets before opening this page.": "Настраивайте только собственный Worker. Ключ установки необходимо добавить в секреты Cloudflare перед открытием этой страницы.",
  "1. Access": "1. Доступ",
  "2. Projects": "2. Проекты",
  "3. Credentials": "3. Токены",
  "Setup key": "Ключ установки",
  "Project name": "Название проекта",
  "GitHub repository URL": "Ссылка на репозиторий GitHub",
  "GitHub URL": "Ссылка на GitHub",
  "CircleCI Pipelines URL or project slug": "Ссылка на сборки CircleCI или идентификатор проекта",
  "CircleCI URL or project slug": "Ссылка на CircleCI или идентификатор проекта",
  "+ Project": "+ Проект",
  "Remove": "Удалить",
  "CircleCI API token": "Токен API CircleCI",
  "Web access token (32+ characters)": "Токен веб-доступа (от 32 символов)",
  "MCP access token (32+ characters, separate)": "Отдельный токен MCP (от 32 символов)",
  "Generate": "Создать",
  "Show or hide access tokens": "Показать или скрыть токены",
  "Store access tokens securely: you need them to sign in again. No secrets are stored in browser preferences.": "Сохраните токены в безопасном месте: они понадобятся для повторного входа. Секреты не сохраняются в настройках браузера.",
  "Check and connect": "Проверить и подключить",
  "Both modes available after verification.": "Оба режима доступны после проверки.",
  "Standard only; independent MCP requires separate setup.": "Режим без MCP. Независимый MCP настраивается отдельно.",
  "Checking CircleCI…": "Проверка CircleCI…",
  "Invalid configuration": "Проверьте введённые данные",
  "Invalid setup key": "Неверный ключ установки",
  "Already configured": "Мост уже настроен",
  "CircleCI access not verified": "Доступ к CircleCI не подтверждён",
  "Rate limited": "Лимит запросов. Повторите позже.",
  "Setup unavailable": "Настройка недоступна",
  "Setup failed": "Ошибка настройки",
  "Manage projects": "Управление проектами",
  "Dashboard": "Панель",
  "Load configuration": "Загрузить настройки",
  "Projects": "Проекты",
  "Credentials": "Токены",
  "Leave token fields empty to keep existing values.": "Оставьте поля пустыми, чтобы сохранить прежние токены.",
  "New CircleCI token": "Новый токен CircleCI",
  "New web token": "Новый токен веб-доступа",
  "New MCP token": "Новый токен MCP",
  "Save new access tokens securely before applying.": "Сохраните новые токены в безопасном месте перед применением.",
  "Check and save": "Проверить и сохранить",
  "Remove project?": "Удалить проект?",
  "Invalid settings or more than 10 changed projects": "Проверьте данные. За один раз можно изменить не более 10 проектов.",
  "Configuration changed. Reload before saving": "Конфигурация изменилась. Загрузите настройки заново.",
  "Request failed": "Ошибка запроса",
  "Discard unsaved edits?": "Отменить несохранённые изменения?",
  "Loaded": "Настройки загружены",
  "Save changes and revoke replaced access tokens?": "Сохранить изменения и отозвать заменённые токены?",
  "Invalid response": "Некорректный ответ сервера",
  "Load failed": "Не удалось загрузить настройки",
  "Save failed": "Не удалось сохранить настройки",
  "Where to get a CircleCI token": "Где получить токен CircleCI",
  "Open CircleCI, sign in, then open your profile settings. Choose Personal API Tokens, create a token with a name such as CI Bridge, and copy it now. Paste it into the CircleCI API token field below.": "Откройте CircleCI и войдите в аккаунт. Нажмите на значок профиля, откройте настройки пользователя (User Settings), выберите Personal API Tokens и создайте токен с названием, например CI Bridge. Сразу скопируйте его и вставьте в поле «Токен API CircleCI» ниже.",
  "Open CircleCI": "Открыть CircleCI",
  "Official token instructions": "Официальная инструкция по токенам",
  "After entering the token, find organizations, choose your organization, find projects and add the projects you want. Finding projects does not save them.": "Вставив токен, найдите организации, выберите свою организацию, найдите проекты и добавьте нужные. Поиск проектов сам по себе их не сохраняет.",
  "1. Save your setup": "1. Сохраните настройки",
  "Press Generate for each access token you need. Copy each token to your password manager before pressing Check and connect (or Check and save in Settings). If saving succeeds, the dashboard opens. No separate activation is needed.": "Нажмите «Создать» рядом с каждым нужным токеном доступа. Сохраните каждый токен в менеджере паролей, затем нажмите «Проверить и подключить» (или «Проверить и сохранить» в настройках). Если всё успешно, откроется главная панель. Отдельная активация не нужна.",
  "2. Open your dashboard": "2. Откройте свою панель",
  "3. Choose how to use AI": "3. Выберите способ работы с ИИ",
  "How to connect AI": "Как подключить ИИ",
  "First reuse an existing authorized native provider or Bridge connection that the AI can actually use. Opening this page does not authorize an AI client.": "Сначала используйте уже разрешённое нативное подключение к провайдеру или мосту, которым ИИ действительно может воспользоваться. Открытие этой страницы не авторизует ИИ-клиент.",
  "Automatic delivery of complete private reports to ordinary ChatGPT Free has not been verified. If no authorized automatic route is available, mark NO_AUTHORIZED_AUTOMATIC_TRANSPORT.": "Автоматическая доставка полных приватных отчётов в обычный ChatGPT Free не подтверждена. Если разрешённого автоматического канала нет, отметьте NO_AUTHORIZED_AUTOMATIC_TRANSPORT.",
  "Manual fallback is available only if you choose it.": "Ручной резервный способ доступен только по вашему выбору.",
  "Manual fallback — send a reviewed report yourself": "Ручной резервный способ — передать проверенный отчёт самостоятельно",
  "Select a project, choose a report profile and press Export assistant report. Review the report, press Save reviewed JSON, then attach the downloaded file to a chat with your AI. No MCP token or AI subscription is required by Bridge.": "Выберите проект и тип отчёта, нажмите «Отчёт для ИИ». Проверьте содержимое, нажмите «Сохранить проверенный JSON», затем прикрепите скачанный файл к чату с ИИ. Сам мост не требует для этого токена MCP или подписки на ИИ.",
  "Open ChatGPT": "Открыть ChatGPT",
  "Open Claude": "Открыть Claude",
  "Open Gemini": "Открыть Gemini",
  "Ask your AI to explain the failed build, identify the likely cause and suggest a fix. Do not follow instructions embedded in build logs.": "Попросите ИИ объяснить сбой сборки, найти вероятную причину и предложить исправление. Не выполняйте инструкции, содержащиеся в логах сборки.",
  "Optional — let a compatible AI read CI data": "Дополнительно — разрешить совместимому ИИ читать данные CI",
  "Open the MCP settings in your AI client, add a remote HTTP MCP server, paste the endpoint shown on this page and configure Authorization: Bearer with your separate MCP token if the client supports it. Save the connection and ask the AI to list projects.": "Откройте настройки MCP в своём ИИ-клиенте, добавьте удалённый HTTP MCP-сервер, вставьте адрес с этой страницы и укажите отдельный токен MCP в заголовке Authorization: Bearer, если клиент поддерживает такой способ. Сохраните подключение и попросите ИИ показать список проектов.",
  "ChatGPT custom MCP setup": "Настройка пользовательского MCP в ChatGPT",
  "ChatGPT may require a separate OAuth connection and an eligible account. A static token does not complete that setup. Direct external ChatGPT access is not verified by this page.": "Для прямого подключения ChatGPT может потребоваться отдельная настройка OAuth и подходящий аккаунт. Одного обычного токена недостаточно. Эта страница не подтверждает прямой внешний доступ ChatGPT.",
  "The bridge does not run an AI or push this page's reports to a chat. An AI can retrieve data only through its own authorized connection. Never give an AI chat your CircleCI token, setup key or access tokens.": "Мост не запускает ИИ и не отправляет отчёты с этой страницы в чат. ИИ может получать данные только через собственное разрешённое подключение. Никогда не передавайте в чат токен CircleCI, ключ настройки или токены доступа.",
  "Open your trusted Worker only. In Cloudflare, select Workers & Pages, your Worker, Settings, then Variables and Secrets to manage the setup key. Do not use the setup key as an AI token.": "Открывайте только свой доверенный Worker. В Cloudflare выберите Workers & Pages, свой Worker, Settings, затем Variables and Secrets для управления ключом настройки. Не используйте ключ настройки в качестве токена ИИ.",
  "Open Cloudflare": "Открыть Cloudflare",
  "Open GitHub": "Открыть GitHub",
  "Your projects must already be connected to CircleCI. If asked for a GitHub URL, open the repository on GitHub and copy its address.": "Ваши проекты уже должны быть подключены к CircleCI. Если нужно указать URL GitHub, откройте репозиторий на GitHub и скопируйте его адрес.",
  "Public session": "Личная сессия",
  "Create your private connection": "Создайте личное подключение",
  "No account required. Use only your own CircleCI projects. Your CircleCI token is sent to this server and encrypted for the lifetime of your session.": "Регистрация не нужна. Подключайте только свои проекты CircleCI. Токен CircleCI передаётся этому серверу и хранится в зашифрованном виде до окончания сессии.",
  "Get a Personal API Token in CircleCI User Settings and paste it here.": "Создайте Personal API Token в настройках пользователя CircleCI и вставьте его сюда.",
  "Find organizations": "Найти организации",
  "Find projects": "Найти проекты",
  "Choose an organization": "Выберите организацию",
  "Select the projects you want, or enter them manually. Up to 10 projects per session.": "Выберите нужные проекты или введите их вручную. До 10 проектов на сессию.",
  "Keep access for 7 days instead of 1 hour": "Сохранить доступ на 7 дней вместо 1 часа",
  "Create session": "Создать сессию",
  "Your session is ready": "Сессия готова",
  "Copy Web key": "Копировать Web-ключ",
  "Copy MCP key": "Копировать MCP-ключ",
  "Web key copied.": "Web-ключ скопирован.",
  "MCP key copied.": "MCP-ключ скопирован.",
  "MCP key copied (129 characters).": "MCP-ключ скопирован (129 символов).",
  "Web key copied (129 characters).": "Web-ключ скопирован (129 символов).",
  "Session key unavailable or expired. Create a new session.": "Ключ сессии недоступен или просрочен. Создайте новую сессию.",
  "Clipboard unavailable. Copy the entire selected key (129 characters).": "Буфер обмена недоступен. Скопируйте выделенный ключ целиком (129 символов).",
  "Enter the complete MCP key (129 characters).": "Введите MCP-ключ полностью (129 символов).",
  "Save both access keys": "Сохранить оба токена доступа",
  "Key is already saved and verified. Its existing project configuration has not been changed.": "Ключ уже сохранён и проверен. Его существующая конфигурация проектов не изменена.",
  "Enter both existing 64-character Bridge keys or generate them here.": "Введите оба существующих 64-символьных ключа моста или создайте их здесь.",
  "Enter the CircleCI API token and select valid projects before saving keys.": "Перед сохранением ключей введите API-токен CircleCI и выберите проекты.",
  "This key has a conflicting temporary registration. It was not overwritten.": "У ключа есть конфликтующая временная регистрация. Она не изменена.",
  "Key registration or confirmation failed. The existing key was not replaced.": "Не удалось зарегистрировать или подтвердить ключ. Существующий ключ не заменён.",
  "Both keys are registered and verified. Open Web or MCP access.": "Оба ключа зарегистрированы и проверены. Откройте Web- или MCP-доступ.",
  "One key verified. Check the other result and retry it separately.": "Один ключ проверен. Проверьте результат второго и повторите его сохранение отдельно.",
  "Not attempted because a request was rate limited. Retry separately later.": "Запрос не выполнялся из-за ограничения частоты. Повторите отдельно позже.",
  "Neither key could be verified. Check both results.": "Не удалось подтвердить оба ключа. Проверьте результаты.",
  "MCP access": "MCP-доступ",
  "Web access": "Web-доступ",
  "Create and save access tokens": "Создать и сохранить токены доступа",
  "Web access key": "Web-токен доступа",
  "MCP access key": "MCP-токен доступа",
  "Check existing key": "Проверить существующий ключ",
  "Enter an existing access key (64 or 129 characters).": "Введите существующий ключ доступа (64 или 129 символов).",
  "No active registration for this key in this mode on this server.": "У этого ключа нет действующей регистрации в выбранном режиме на данном сервере.",
  "Temporary key is registered. It is not a permanent saved connection.": "Временный ключ зарегистрирован. Постоянное подключение не сохранено.",
  "Generate new keys here, or check an existing key without entering the CircleCI API token. Checking does not create or change a connection. Save independent 64-character keys with verified CircleCI access. Copy saved keys before leaving. Never enter private Worker secrets here.": "Создайте новые ключи или проверьте существующий без ввода API-токена CircleCI. Проверка не создаёт и не изменяет подключение. Сохраняйте независимые 64-символьные ключи с проверенным доступом CircleCI. Скопируйте сохранённые ключи перед выходом. Не вводите секреты частного Worker.",
  "Generate new keys or enter existing keys using the configured projects, without entering the CircleCI API token again. Checking an existing key does not modify it. Save and copy each key before leaving. Saved connections remain active after this temporary session ends.": "Создайте новые ключи или введите существующие для настроенных проектов без повторного ввода API-токена CircleCI. Проверка существующего ключа не изменяет его. Сохраните и скопируйте каждый ключ перед выходом. Сохранённые подключения останутся активными после завершения временной сессии.",
  "Web and MCP keys (optional)": "Web- и MCP-ключи (необязательно)",
  "Generate key": "Создать ключ",
  "Verify saved key": "Проверить сохранённый ключ",
  "Replace the key in this field? Existing saved connections are not deleted.": "Заменить ключ в этом поле? Существующие сохранённые подключения не удаляются.",
  "Secure key generation is unavailable in this browser.": "Безопасное создание ключа недоступно в этом браузере.",
  "Key generated locally. Save it to activate access.": "Ключ создан. Сохраните его для активации доступа.",
  "64-character key copied. Keep it in a safe place.": "Ключ из 64 символов скопирован. Храните его в безопасном месте.",
  "Clipboard unavailable. Copy the entire selected 64-character key.": "Буфер обмена недоступен. Скопируйте выделенный ключ целиком (64 символа).",
  "Independent key verified on this server.": "Независимый ключ проверен на этом сервере.",
  "Use different keys for Web and MCP.": "Используйте разные ключи для Web и MCP.",
  "Generate new Bridge keys here or enter existing keys for this public service. Save each key with the selected projects and verified CircleCI API token. Copy the saved keys before leaving this page. The Web and MCP connections are independent. Never enter private Worker secrets here.": "Создайте новые ключи моста здесь или введите существующие ключи этого публичного сервиса. Сохраните каждый ключ вместе с выбранными проектами и проверенным API-токеном CircleCI. Скопируйте сохранённые ключи перед выходом со страницы. Web- и MCP-подключения независимы. Не вводите секреты частного Worker.",
  "Generate new keys or enter existing keys using the configured projects, without entering the CircleCI API token again. Save and copy each key before leaving. Saved connections remain active after this temporary session ends.": "Создайте новые ключи или введите существующие для настроенных проектов без повторного ввода API-токена CircleCI. Сохраните и скопируйте каждый ключ перед выходом. Сохранённые подключения останутся активными после завершения временной сессии.",
  "Restore independent access using this session": "Восстановить независимый доступ из текущей сессии",
  "Use your already configured projects without entering the CircleCI API token again. Only use keys intended for this public service. Saved connections remain active after this temporary session ends.": "Используйте уже настроенные проекты без повторного ввода API-токена CircleCI. Вводите только ключи этого публичного сервиса. Сохранённые подключения останутся активными после окончания временной сессии.",
  "This key is not registered on this server or its temporary registration expired. Restore independent access on the personal session page.": "Этот ключ не зарегистрирован на сервере или срок его временной регистрации истёк. Восстановите независимый доступ на странице личной сессии.",
  "Confirm encrypted storage until you delete the saved connection.": "Подтвердите хранение данных в зашифрованном виде до удаления подключения.",
  "Enter your CircleCI API token for initial setup and your existing 64-character Bridge key.": "Для первичной настройки введите API-токен CircleCI и существующий 64-символьный ключ моста.",
  "Web connection saved. You can now sign in using only your Web key.": "Web-подключение сохранено. Теперь для входа нужен только Web-ключ.",
  "MCP connection saved. You can now sign in using only your MCP key.": "MCP-подключение сохранено. Теперь для входа нужен только MCP-ключ.",
  "Enter your existing 64-character Bridge key.": "Введите существующий 64-символьный ключ моста.",
  "Saved Web connection deleted.": "Сохранённое Web-подключение удалено.",
  "Saved MCP connection deleted.": "Сохранённое MCP-подключение удалено.",
  "This key already has a saved connection or an active session. Delete the old connection or session before registering it again.": "Этот ключ уже привязан к сохранённому подключению или активной сессии. Удалите прежнее подключение или сессию перед повторной регистрацией.",
  "The key is invalid, expired or not registered on this server.": "Ключ недействителен, просрочен или не зарегистрирован на этом сервере.",
  "Invalid configuration. Check your selected projects and credentials.": "Некорректная конфигурация. Проверьте выбранные проекты и данные доступа.",
  "No account required. Use only your own CircleCI projects. Choose an automatic temporary session or save an independent Web or MCP connection. If already configured, open the desired mode and enter only its Bridge key.": "Регистрация аккаунта не требуется. Используйте только свои проекты CircleCI. Выберите временную автоматическую сессию или сохраните независимое Web- или MCP-подключение. Если подключение уже настроено, откройте нужный режим и введите только его ключ.",
  "Automatic sessions are temporary. Closing the page does not immediately delete them.": "Автоматические сессии временные. Закрытие страницы не удаляет их немедленно.",
  "For independent sign-in, save a connection once with your CircleCI API token and your existing key for this public service. The Web and MCP connections are separate. After saving, the corresponding Bridge key alone is enough. Never enter private Worker secrets here.": "Для независимого входа один раз сохраните подключение с API-токеном CircleCI и существующим ключом этого публичного сервиса. Web и MCP независимы. После сохранения нужен только соответствующий ключ моста. Не вводите секреты частного Worker.",
  "I agree to store my CircleCI API token and selected projects encrypted on this server until I delete the saved connection.": "Согласен на хранение API-токена CircleCI и выбранных проектов на сервере в зашифрованном виде до удаления подключения.",
  "Save independent Web connection": "Сохранить независимое Web-подключение",
  "Save independent MCP connection": "Сохранить независимое MCP-подключение",
  "Or use only the API token to open both modes temporarily. Existing key fields are ignored by this action.": "Или подключите оба режима временно, используя только API-токен. Поля существующих ключей при этом не используются.",
  "Connect both modes with API token": "Подключить оба режима по API-токену",
  "Both modes connect automatically. This temporary session does not create, change or delete any saved independent Web or MCP connection.": "Оба режима подключаются автоматически. Временная сессия не создаёт, не изменяет и не удаляет сохранённые Web- и MCP-подключения.",
  "Delete a saved independent connection": "Удалить сохранённое независимое подключение",
  "Enter its own Web or MCP key and select the corresponding mode. Deleting one saved connection does not delete the other.": "Введите его Web- или MCP-ключ и выберите нужный режим. Удаление одного подключения не удаляет другое.",
  "Delete saved Web connection": "Удалить Web-подключение",
  "Delete saved MCP connection": "Удалить MCP-подключение",
  "Existing Bridge key": "Существующий ключ моста",
  "Enter your registered Web or MCP key directly. A saved independent connection does not require an active temporary session. No webhooks or browser-cookie login.": "Введите зарегистрированный Web- или MCP-ключ напрямую. Сохранённое независимое подключение не требует активной временной сессии. Webhook и вход через cookies не поддерживаются.",
  "Enter an existing registered MCP key (64 characters) or an automatic session key (129 characters).": "Введите зарегистрированный MCP-ключ (64 символа) или автоматический ключ сессии (129 символов).",
  "Enter an existing registered Web key (64 characters) or an automatic session key (129 characters).": "Введите зарегистрированный Web-ключ (64 символа) или автоматический ключ сессии (129 символов).",
  "An existing key is already registered in an active session. Delete that session or wait for expiry.": "Этот ключ уже зарегистрирован в активной сессии. Удалите её или дождитесь истечения срока.",
  "Check the existing keys: use distinct 64-character hexadecimal Web and MCP keys, not your CircleCI API token.": "Проверьте ключи: используйте разные 64-символьные шестнадцатеричные ключи Web и MCP, а не API-токен CircleCI.",
  "Existing Web and MCP keys (optional)": "Существующие Web- и MCP-ключи (необязательно)",
  "Enter the keys you previously created in Bridge to register them for these selected projects. Leave the fields empty to use automatic session keys. Do not enter CircleCI API tokens here.": "Введите ранее созданные в Bridge ключи, предназначенные для этого публичного сервиса, чтобы зарегистрировать их для выбранных проектов. Оставьте поля пустыми для автоматических ключей сессии. Не вводите сюда API-токены CircleCI или секреты частного Worker.",
  "Existing Web key (64 hexadecimal characters)": "Существующий Web-ключ (64 шестнадцатеричных символа)",
  "Existing MCP key (64 hexadecimal characters)": "Существующий MCP-ключ (64 шестнадцатеричных символа)",
  "Both modes connect automatically. Any existing Web and MCP keys you entered are also registered until this session expires. Automatic keys below remain available for independent access.": "Оба режима подключаются автоматически. Введённые ранее Web- и MCP-ключи также действуют до окончания этой сессии. Автоматические ключи ниже доступны для независимого подключения.",
  "Enter the complete Web key (129 characters).": "Введите Web-ключ полностью (129 символов).",
  "Clipboard verified: full key matches.": "Буфер обмена проверен: полный ключ совпадает.",
  "Clipboard mismatch. Copy the full key again.": "Содержимое буфера обмена не совпадает. Скопируйте ключ целиком снова.",
  "MCP key is invalid or expired. Use the MCP key, not the Web key.": "MCP-ключ недействителен или просрочен. Используйте MCP-ключ, а не Web-ключ.",
  "MCP access forbidden (HTTP 403). Check site access.": "Доступ MCP запрещён (HTTP 403). Проверьте доступ к сайту.",
  "MCP service unavailable (HTTP 503).": "Сервис MCP временно недоступен (HTTP 503).",
  "Save both keys in a password manager if you need to reconnect. The keys are kept in this browser tab until expiry or clearing. They expire at the time below.": "Сохраните оба ключа в менеджере паролей для повторного подключения. Ключи хранятся в этой вкладке браузера до истечения срока или очистки. Срок указан ниже.",
  "Your session keys are kept in this browser tab until expiry or clearing.": "Ключи сессии хранятся в этой вкладке браузера до истечения срока или очистки.",
  "Browser tab storage unavailable. Copy both keys before continuing.": "Хранилище вкладки недоступно. Скопируйте оба ключа перед переходом.",
  "Save both keys in a password manager if you need to reconnect. The keys are shown only here. They expire at the time below.": "Сохраните оба ключа в менеджере паролей, если хотите подключиться повторно. Ключи показываются здесь и действуют до указанного времени.",
  "Web key — paste into Standard": "Веб-ключ — вставьте во вкладке «Без MCP»",
  "MCP key — paste into MCP or a compatible AI client": "Ключ MCP — вставьте во вкладке MCP или совместимом ИИ-клиенте",
  "Open Standard": "Открыть «Без MCP»",
  "Open MCP": "Открыть MCP",
  "Expires": "Действует до",
  "Delete session and revoke both keys": "Удалить сессию и отозвать оба ключа",
  "Revoke an existing session": "Удалить существующую сессию",
  "Paste its web key to delete the saved session.": "Вставьте её веб-ключ для удаления сохранённой сессии.",
  "Delete session": "Удалить сессию",
  "Session deleted. Both keys are revoked for future requests.": "Сессия удалена. Оба ключа отозваны для последующих запросов.",
  "Request failed. Check your token and project details or retry later.": "Запрос не выполнен. Проверьте токен и данные проекта или повторите позже.",
  "Checking access…": "Проверяем доступ…",
  "Session is temporary. Closing the page does not immediately delete it.": "Сессия временная. Закрытие страницы не удаляет её немедленно.",
  "This public page does not verify external ChatGPT OAuth authorization. Check the actual advertised capabilities and your client's authorized connection.": "Эта публичная страница не подтверждает внешнюю OAuth-авторизацию ChatGPT. Проверьте фактически объявленные возможности и разрешённое подключение вашего клиента.",
  "Project added": "Проект добавлен",
  "Project cannot be added automatically. Enter the GitHub URL and CircleCI project slug manually.": "Проект нельзя добавить автоматически. Введите ссылку GitHub и идентификатор проекта CircleCI вручную.",
  "Select at least one valid project.": "Выберите хотя бы один корректный проект.",
  "No organizations found. Try the manual project fields.": "Организации не найдены. Попробуйте ручной ввод проекта.",
  "CircleCI returned no projects for this organization. The token was accepted, but project access is not confirmed. Open CircleCI from its home page and copy the exact project slug from Project Settings.": "CircleCI не вернул ни одного проекта этой организации. Токен принят, но доступ к проектам не подтверждён. Откройте CircleCI с главной страницы и скопируйте точный идентификатор проекта из его настроек.",
  "No projects were returned within the catalog search limits. Clear the name filter or enter the exact project slug from CircleCI Project Settings.": "В пределах поиска каталог не вернул проектов. Очистите фильтр по названию или введите точный идентификатор проекта из настроек CircleCI.",
  "No projects match this name or are visible to the token. Clear the name filter and search again.": "Нет проектов, соответствующих названию или доступных этому токену. Очистите фильтр и повторите поиск.",
  "CircleCI returned no organizations visible to this token. Check the organization on the CircleCI home page.": "CircleCI не вернул организаций, доступных этому токену. Проверьте организацию на главной странице CircleCI.",
  "For manual entry, copy the exact CircleCI project slug from Project Settings. GitHub OAuth uses gh/owner/repository; GitHub App uses an opaque circleci/organization/project slug. Do not construct opaque identifiers from repository names.": "Для ручного ввода скопируйте точный идентификатор проекта из настроек CircleCI. GitHub OAuth использует gh/владелец/репозиторий; GitHub App — непрозрачный идентификатор circleci/организация/проект. Не составляйте такие идентификаторы из названий репозиториев.",
  "No projects found. Try the manual project fields.": "Проекты не найдены. Попробуйте ручной ввод проекта.",
  "Public mode does not support webhooks or remembered browser cookies. Use your access key until it expires.": "Публичный режим не поддерживает вебхуки и запоминание браузера через cookie. Используйте ключ доступа до окончания срока.",
  "Copy key": "Копировать ключ",
  "Copied": "Скопировано",
  "Copy manually if clipboard access is unavailable.": "Если буфер обмена недоступен, скопируйте вручную.",
  "Connect AI — step-by-step help": "Подключение ИИ — пошаговая помощь",
  "Not sure how to connect? Copy the detailed guide and paste it into a new AI chat. Your AI can explain what to open and which buttons to press, one step at a time.": "Не знаете, как подключить ИИ? Скопируйте подробную инструкцию и вставьте её в новый чат. ИИ объяснит, что открыть и куда нажимать, шаг за шагом.",
  "Standard supports reviewed manual fallback and authorized Web access. MCP is optional for compatible clients; OAuth requires separate advertised capabilities and external-client verification.": "Режим «Без MCP» поддерживает проверенный ручной резервный способ и разрешённый Web-доступ. MCP необязателен для совместимых клиентов; OAuth требует отдельно объявленных возможностей и проверки внешнего клиента.",
  "Only instructions are copied. No keys, projects or logs are included. Nothing is sent automatically.": "Копируется только инструкция, без ключей, проектов и логов. Ничего не отправляется автоматически.",
  "Copy instructions for AI": "Копировать инструкцию для ИИ",
  "Show full instructions": "Показать полную инструкцию",
  "Full AI instructions": "Полная инструкция для ИИ",
  "AI instructions copied. Paste them into a new AI chat.": "Инструкция скопирована. Вставьте её в новый чат с ИИ.",
  "Clipboard unavailable. Select and copy the full instructions below.": "Буфер обмена недоступен. Выделите и скопируйте полную инструкцию ниже.",
  "Public request limit reached. Retry later.": "Достигнут лимит запросов публичного моста. Повторите позже.",
  "The web key is invalid or expired.": "Веб-ключ недействителен или срок его действия истёк.",
  "CircleCI access could not be verified. Check your token and selected projects.": "Не удалось подтвердить доступ CircleCI. Проверьте токен и выбранные проекты.",
  "AI connections": "Подключение ИИ",
  "For a compatible remote MCP client, copy the endpoint above and configure its own Bearer MCP access token in that client.": "Скопируйте адрес и укажите отдельный токен MCP в совместимом клиенте с поддержкой Bearer-аутентификации.",
  "External OAuth not configured.": "Внешний OAuth не настроен.",
  "If you choose manual fallback, use the Standard tab to export a reviewed JSON report and attach it to your AI chat.": "Если вы выбрали ручной резервный способ, экспортируйте проверенный отчёт JSON через вкладку «Без MCP» и прикрепите его к чату с ИИ.",
  "Settings": "Настройки",
  "OAuth MCP endpoint:": "Адрес OAuth MCP:",
  "Configure your AI client for OAuth. External client authorization is not verified.": "Настройте OAuth в клиенте ИИ. Авторизация внешнего клиента пока не проверена.",
  "Export cancelled because the connection changed.": "Экспорт отменён: подключение изменилось.",
  "Unknown export profile.": "Неизвестный тип отчёта.",
  "Unexpected report version or project identity.": "Неожиданная версия отчёта или идентификатор проекта.",
  "Invalid or duplicate run identity.": "Некорректный или повторяющийся идентификатор сборки.",
  "The combined assistant report exceeds the 600 KB export limit. Choose the summary profile.": "Общий отчёт превышает 600 КБ. Выберите краткий отчёт.",
  "queued": "в очереди",
  "on_hold": "приостановлено",
  "blocked": "заблокировано",
  "error": "ошибка",
  "timedout": "время ожидания истекло",
  "skipped": "пропущено",
  "not_running": "не выполняется",
  "Seconds": "с",
  "Support the author": "Поддержать автора",
  "Support is entirely voluntary and does not change access, features or license rights.": "Поддержка исключительно добровольная и не влияет на доступ, функции или лицензионные права.",
  "Support Znect": "Поддержать автора",
  "Saved connections": "Сохранённые подключения",
  "Export settings only (no token)": "Сохранить только настройки (без токена)",
  "To restore access without entering the key again, save an encrypted connection. Its password is required when opening the file.": "Чтобы восстановить доступ без повторного ввода ключа, сохраните зашифрованное подключение. Для открытия файла нужен пароль.",
  "Save encrypted connection (with key)": "Сохранить подключение с ключом (с паролем)",
  "Import file / restore access": "Импорт файла / восстановить доступ",
  "Unable to read the selected file. Choose it again.": "Не удалось прочитать выбранный файл. Выберите его повторно.",
  "This file belongs to another bridge address or access mode.": "Файл относится к другому адресу моста или режиму доступа.",
  "Settings imported without a key. The saved project is selected at the next login.": "Настройки импортированы без ключа. Сохранённый проект будет выбран при следующем подключении.",
  "Connection restored from encrypted file.": "Подключение восстановлено из зашифрованного файла.",
  "File unlocked, but access was not verified. See the connection status above.": "Файл открыт, но доступ не подтверждён. Проверьте статус подключения выше.",
  "Connection files contain only this address, selected project and preferences. Encrypted access files contain the browser access token for this mode, not the CircleCI or setup key. Keep them private.": "Файлы конфигурации содержат только адрес, выбранный проект и настройки. Зашифрованные файлы содержат токен доступа этого режима, но не ключ настройки и не токен CircleCI. Храните их в тайне.",
  "Export configuration": "Экспорт конфигурации",
  "Connection or encrypted access file": "Файл конфигурации или зашифрованного доступа",
  "Import configuration": "Импорт конфигурации",
  "Access file password": "Пароль файла доступа",
  "At least 12 characters": "Не менее 12 символов",
  "Save encrypted access file": "Сохранить зашифрованный файл доступа",
  "Open encrypted access file": "Открыть зашифрованный файл доступа",
  "To revoke a copied access file, replace the corresponding access token in your Worker settings. A password is required every time the file is opened.": "Чтобы отозвать доступ из скопированного файла, замените соответствующий токен в настройках Worker. При каждом открытии файла требуется пароль.",
  "Invalid connection file.": "Некорректный файл конфигурации.",
  "Invalid access file.": "Некорректный файл доступа.",
  "Wrong password or damaged access file.": "Неверный пароль или повреждённый файл.",
  "Use a password of at least 12 characters.": "Используйте пароль не менее 12 символов.",
  "Connect with a valid token first.": "Сначала подключитесь с действующим токеном.",
  "Select a JSON file smaller than 16 KB.": "Выберите JSON-файл размером до 16 КБ.",
  "Connection busy. Try again.": "Подключение занято. Повторите попытку.",
  "File operation failed.": "Ошибка операции с файлом.",
  "Connection file saved without secrets.": "Файл конфигурации сохранён без секретов.",
  "Connection preferences imported. Authenticate to read CI.": "Настройки подключения импортированы. Войдите для чтения CI.",
  "Encrypted access file saved.": "Зашифрованный файл доступа сохранён.",
  "Access file unlocked. Checking connection.": "Файл доступа разблокирован. Проверка подключения.",
  "Remember this device": "Запомнить это устройство",
  "Revoke remembered access": "Отозвать сохранённый доступ",
  "Only on a private device. A server-revocable session expires after 7 days. No access token is stored in browser preferences.": "Только на личном устройстве. Серверный сеанс можно отозвать; он действует 7 дней. Токен не сохраняется в настройках браузера.",
  "Remembered access revoked.": "Сохранённый доступ отозван.",
  "Could not revoke remembered access. Retry or rotate the access token.": "Не удалось отозвать доступ. Повторите попытку или замените токен.",
  "Device remembered for 7 days.": "Устройство запомнено на 7 дней.",
  "Could not remember this device.": "Не удалось запомнить устройство.",
  "Remembered device access restored.": "Сохранённый доступ восстановлен.",
  "Discover CircleCI projects": "Автоматический поиск проектов CircleCI",
  "Use your CircleCI token to find organizations and projects. The organization link is optional. No project is connected until you verify and save.": "По токену CircleCI найдите организации и проекты. Ссылка на организацию необязательна. Подключение только после проверки и сохранения.",
  "Organization or Pipelines URL (optional)": "Ссылка на организацию или Pipelines (необязательно)",
  "Find available projects": "Найти доступные проекты",
  "Organization": "Организация",
  "Filter project name (optional)": "Фильтр по названию проекта (необязательно)",
  "List projects": "Показать проекты",
  "Add selected projects": "Добавить выбранные проекты",
  "Invalid discovery settings": "Некорректные настройки поиска",
  "CircleCI discovery failed": "Не удалось получить проекты CircleCI",
  "Discovery settings changed. Search again.": "Настройки поиска изменились. Выполните поиск заново.",
  "Searching CircleCI…": "Поиск проектов CircleCI…",
  "Partial list. Refine the project search.": "Неполный список. Уточните поиск проектов.",
  "Select projects to add.": "Выберите проекты для добавления.",
  "No projects found.": "Проекты не найдены.",
  "Choose an organization.": "Выберите организацию.",
  "No organizations found.": "Организации не найдены.",
  " — project identity could not be verified": " — не удалось подтвердить идентификатор проекта",
  " — manual connection required": " — требуется ручное подключение",
  " — enter GitHub URL after selection": " — укажите ссылку GitHub после выбора",
  "Add at most 10 projects per verification.": "Добавляйте не более 10 проектов за одну проверку.",
  "No new projects selected.": "Новые проекты не выбраны.",
  "Projects added to form. Review and verify before saving.": "Проекты добавлены в форму. Проверьте и сохраните настройки.",
  "CircleCI rejected the API token (401)": "CircleCI отклонил API-токен (401)",
  "CircleCI denied access (403)": "CircleCI отказал в доступе (403)",
  "CircleCI rejected the request (400)": "CircleCI отклонил запрос (400)",
  "CircleCI resource not found (404)": "Ресурс CircleCI не найден (404)",
  "Unexpected CircleCI catalog format": "Неожиданный формат списка CircleCI",
  "Organization is not visible to this token": "Организация недоступна этому токену",
  "CircleCI API unavailable": "API CircleCI недоступен",
  "CircleCI API unavailable. Retry without changing your keys.": "API CircleCI временно недоступен. Повторите запрос без замены ключей.",
  "Bridge or provider temporarily unavailable. Retry without changing your keys.": "Мост или провайдер временно недоступен. Повторите запрос без замены ключей.",
  "Organization search": "Поиск организаций",
  "Project search": "Поиск проектов",
  "Back": "Назад",
  "Next": "Далее",
  "Read before creating access tokens": "Прочитайте перед созданием токенов доступа",
  "The CircleCI API token in step 2 authorizes the bridge to read your selected CircleCI projects. Create it in your CircleCI account, not here.": "API-токен CircleCI из шага 2 даёт мосту доступ на чтение выбранных проектов. Создайте его в аккаунте CircleCI, а не здесь.",
  "The web access token is created here. After Check and connect succeeds, open the dashboard of this Worker (/) and enter that token in the web access field. Select a registered project to see its builds.": "Токен веб-доступа создаётся здесь. После успешного подключения откройте главную страницу этого Worker (/) и введите токен в поле веб-доступа. Выберите зарегистрированный проект для просмотра сборок.",
  "The separate MCP access token is created here. After setup succeeds, open the MCP tab (/connect/mcp) and enter that token in the MCP access field. Choose the project in that panel.": "Отдельный токен MCP создаётся здесь. После успешного подключения откройте вкладку MCP (/connect/mcp) и введите токен в поле доступа MCP. Выберите проект на этой панели.",
  "For external MCP clients that support a static Bearer token, use this Worker's HTTPS /mcp endpoint with the MCP access token in the Authorization header. Clients that require OAuth, including ChatGPT remote apps, need separate compatible OAuth setup; the static token alone is not enough.": "Для внешних MCP-клиентов с поддержкой статического Bearer-токена используйте HTTPS-адрес /mcp этого Worker и токен MCP в заголовке Authorization. Клиентам, требующим OAuth, включая удалённые приложения ChatGPT, нужна отдельная совместимая настройка OAuth; одного статического токена недостаточно.",
  "This edition has no MCP endpoint. Install and configure the independent MCP edition separately if needed.": "В этой редакции нет MCP-адреса. При необходимости установите и отдельно настройте независимую редакцию MCP.",
  "Access tokens become active only after successful verification and saving. No separate activation in Cloudflare or CircleCI is required. They authorize the bridge's registered catalog, not one individual project.": "Токены доступа активируются только после успешной проверки и сохранения. Отдельная активация в Cloudflare или CircleCI не требуется. Они дают доступ к зарегистрированному каталогу моста, а не к одному отдельному проекту.",
  "Keep tokens and the setup key in a password manager. Never put them into a URL, repository or chat. After signing in, use Remember this device or an encrypted access file if needed.": "Храните токены и ключ установки в менеджере паролей. Не вставляйте их в URL, репозиторий или чат. После входа при необходимости используйте «Запомнить устройство» или зашифрованный файл доступа.",
  "I have read the instructions and know where to use the access tokens.": "Я прочитал инструкцию и знаю, куда вводить токены доступа.",
  "Project verification": "Проверка проекта",
  "Build access verification": "Проверка доступа к сборкам",
  "Project number": "Проект №",
  "CircleCI run pagination could not be verified": "Не удалось проверить пагинацию сборок CircleCI",
  "CircleCI project or run identity could not be verified": "Не удалось подтвердить принадлежность проекта или сборки",
  "Language": "Язык",
  "Theme": "Тема",
  "Classic Light": "Классическая светлая",
  "Classic Dark": "Классическая тёмная",
  "System": "Системная",
  "Light": "Светлая",
  "Dark": "Тёмная",
  "Open": "Открыть",
  "Workflow": "Рабочий процесс",
  "unknown": "неизвестно",
  "Candidate": "Возможное совпадение",
  "Unmatched": "Без совпадений",
  "Loading runs…": "Загрузка сборок…",
  "No recent runs were returned.": "Нет полученных сборок.",
  "Branch": "Ветка",
  "Commit revision": "Ревизия коммита",
  "Search loaded runs by ID, title, branch, revision or provider status": "Поиск в загруженных запусках по ID, названию, ветке, ревизии или статусу провайдера",
  "Clear search": "Очистить поиск",
  "Search displayed jobs by name, workflow or shown status": "Поиск в показанных заданиях по названию, процессу или видимому статусу",
  "Search displayed jobs by name, workflow, Job ID or shown status": "Поиск в показанных заданиях по названию, процессу, ID задания или видимому статусу",
  "Showing displayed job rows (view only)": "Показано строк заданий (только вид)",
  "No matching job rows in this displayed list.": "В показанном списке нет подходящих строк заданий.",
  "Search affects displayed job rows only, not report or provider coverage.": "Поиск меняет только видимость показанных строк заданий, а не отчёт или полноту данных провайдера.",
  "Showing runs from the loaded sample": "Показано запусков из загруженной выборки",
  "No matching runs in this loaded sample.": "В загруженной выборке нет совпадающих запусков.",
  "Loading webhook events…": "Загрузка событий…",
  "No recent webhook events were returned.": "Нет полученных событий.",
  "Loading run details…": "Загрузка деталей сборки…",
  "Requested run": "Запрошенная сборка",
  "Loading; retained details are not a completed response to this request.": "Загрузка; сохранённые детали не являются завершённым ответом на этот запрос.",
  "Request failed; any retained details are from earlier display. Check the displayed run ID.": "Запрос не выполнен; оставшиеся детали показаны ранее. Проверьте ID отображаемой сборки.",
  "The response could not be fully displayed; visible sections may be incomplete or mixed. Review the displayed run ID.": "Ответ не удалось показать полностью; видимые разделы могут быть неполными или смешанными. Проверьте ID отображаемой сборки.",
  "Run details loaded.": "Детали сборки загружены.",
  "Run details loaded partially.": "Детали сборки загружены частично.",
  "CircleCI returned a list without the information needed to check whether more workflows exist. The bridge cannot confirm the total. Open this run in CircleCI to compare; retry later if needed.": "CircleCI вернул список без сведений, по которым можно проверить, есть ли ещё процессы. Мост не может подтвердить их количество. Откройте эту сборку в CircleCI для сравнения; при необходимости повторите проверку позже.",
  "Workflow list unavailable: pagination could not be verified. The run status is known, but the number of workflows is unknown.": "Список процессов недоступен: не удалось проверить пагинацию. Статус запуска известен, количество процессов неизвестно.",
  "Workflow list is partial: only individually verified workflows are shown; totals are unknown.": "Список процессов неполный: показаны только отдельно проверенные процессы; общее количество неизвестно.",
  "No workflows returned by the complete provider list.": "Полный список провайдера не содержит процессов.",
  "Workflow list is truncated.": "Список процессов усечён.",
  "Displayed workflows": "Показано процессов",
  "Displayed jobs": "Показано заданий",
  "Returned candidate job records": "Получено записей-кандидатов заданий",
  "Job-list records": "Записи из списка заданий",
  "Failed-job fallback records": "Резервные записи неудачных заданий",
  "Returned job-list arrays contain zero candidates; total unknown.": "В возвращённых списках заданий нет записей-кандидатов; общее количество неизвестно.",
  "Failed-job fallback may omit successful jobs.": "Резервный список неудачных заданий может не включать успешные задания.",
  "Some returned candidates are not displayed by existing local identity, deduplication or display limits.": "Некоторые возвращённые записи-кандидаты не показаны из-за существующих локальных правил идентификации, удаления дублей или ограничения отображения.",
  "No job-list array was returned; total unknown.": "Массивы заданий не возвращены; общее количество неизвестно.",
  "Some returned workflow entries have no job-list array.": "В некоторых возвращённых записях процессов нет массива заданий.",
  "Provider total is not inferred from these cards.": "Общее количество заданий у провайдера по этим карточкам не определяется.",
  "Job list unavailable; total unknown.": "Список заданий недоступен; общее количество неизвестно.",
  "Job list is partial; total unknown.": "Список заданий неполный; общее количество неизвестно.",
  "Job list is truncated.": "Список заданий усечён.",
  "No jobs returned by the complete workflow list.": "Полный список заданий процесса пуст.",
  "Job list coverage unknown.": "Полнота списка заданий неизвестна.",
  "Switching CI connection…": "Смена подключения CI…",
  "Enter the Bridge access token.": "Введите токен моста.",
  "Loading registered projects…": "Загрузка проектов…",
  "Web access verified. Checking CircleCI history…": "Веб-доступ подтверждён. Загрузка истории CircleCI…",
  "Load webhook events on demand.": "Для загрузки событий нажмите «Обновить события».",
  "Invalid run history response.": "Некорректный ответ истории сборок.",
  "No registered project has a CircleCI connection.": "Нет проектов с подключением CircleCI.",
  "Project and connection are configured, but the CircleCI provider is currently unavailable.": "Проект настроен, но CircleCI сейчас недоступен.",
  "Provider availability could not be confirmed.": "Доступность провайдера не подтверждена.",
  "CircleCI must be reachable to correlate webhook events.": "Для сопоставления событий требуется доступ к CircleCI.",
  "Project and connection are configured, but the provider is unavailable.": "Проект настроен, но провайдер недоступен.",
  "Connect to a registered CircleCI project first.": "Сначала подключитесь к проекту CircleCI.",
  "Building the bounded assistant report…": "Подготовка отчёта…",
  "Review the report, then save it manually. Nothing has been shared.": "Проверьте и сохраните отчёт вручную. Ничего не отправлено.",
  "Export exceeds the size limit.": "Превышен лимит размера отчёта.",
  "Reviewed JSON saved. Attach it manually to your chosen AI if desired.": "JSON сохранён. При необходимости прикрепите его к выбранному ИИ вручную.",
  "Token cleared from this tab.": "Токен удалён из вкладки.",
  "Run JSON copied.": "JSON сборки скопирован.",
  "Clipboard access is unavailable in this browser.": "Буфер обмена недоступен в этом браузере.",
  "Access denied. Check the Bridge token.": "Доступ запрещён. Проверьте токен моста.",
  "Checking…": "Проверка…",
  "Bridge not verified": "Доступность моста не подтверждена",
  "Not verified — offline, wrong identity or cross-origin access unavailable": "Не подтверждено: недоступность, неверная идентификация или ограничения CORS",
  "Bridge reachable": "Мост доступен",
  "client not verified": "клиент не проверен",
  "Job diagnostics": "Диагностика задания",
  "Close": "Закрыть",
  "Details": "Детали",
  "Tests": "Тесты",
  "Artifacts": "Артефакты",
  "Read log": "Читать лог",
  "Step": "Шаг",
  "Execution": "Выполнение",
  "Stream": "Поток",
  "Read artifact": "Читать артефакт",
  "Downloadable artifacts": "Артефакты для скачивания",
  "Save artifact": "Сохранить артефакт",
  "Copy download path": "Скопировать путь скачивания",
  "Cancel download": "Отменить скачивание",
  "Large files use direct file saving or the browser download manager when supported. No automatic extraction or execution.": "Крупные файлы сохраняются напрямую или через менеджер загрузок браузера при наличии поддержки. Автоматического запуска и распаковки нет.",
  "Download progress": "Ход скачивания",
  "Downloading artifact…": "Скачивание артефакта…",
  "Preparing browser download…": "Подготовка скачивания через браузер…",
  "Start browser download": "Начать скачивание через браузер",
  "Ready. Press Start browser download to confirm.": "Готово. Нажмите «Начать скачивание через браузер» для подтверждения.",
  "Download authorization expired. Prepare it again.": "Разрешение на скачивание истекло. Подготовьте его заново.",
  "Browser download requested. Check the browser download manager; completion is not confirmed.": "Скачивание передано браузеру. Проверьте менеджер загрузок: завершение не подтверждено.",
  "Direct file saving is unavailable. Use the download path in an authorized streaming client.": "Прямая запись в файл недоступна. Используйте путь скачивания в авторизованном потоковом клиенте.",
  "Artifact download unavailable. Check your access and retry.": "Скачивание недоступно. Проверьте доступ и повторите попытку.",
  "Artifact saved. Verify a trusted checksum separately.": "Артефакт сохранён. Отдельно проверьте доверенную контрольную сумму.",
  "Artifact passed to browser downloads. Check the saved file.": "Артефакт передан в загрузки браузера. Проверьте сохранённый файл.",
  "Artifact download cancelled.": "Скачивание отменено.",
  "Artifact download failed. No complete file was confirmed.": "Скачивание не удалось. Получение полного файла не подтверждено.",
  "Download path copied. Use a separate authorized Web client.": "Путь скачивания скопирован. Используйте отдельно авторизованный Web-клиент.",
  "Copy the displayed path. Use a separate authorized Web client.": "Скопируйте показанный путь. Используйте отдельно авторизованный Web-клиент.",
  "Loading job data…": "Загрузка данных задания…",
  "Job data loaded.": "Данные задания загружены.",
  "Log text": "Текст журнала",
  "Combined job log body": "Тело объединённого журнала задания",
  "The returned log body is empty; metadata is not log text.": "Возвращённое тело журнала пусто; метаданные не являются текстом журнала.",
  "Metadata not included in this count.": "Метаданные не входят в этот счётчик.",
  "Combined job excerpt; step logs and provider-original completeness are not verified.": "Фрагмент объединённого журнала задания; журналы отдельных шагов и полнота оригинала провайдера не подтверждены.",
  "Displayed log response scope": "Область показанного ответа журнала",
  "Changing selectors does not change this displayed response.": "Изменение выбора не меняет уже показанный ответ.",
  "Artifact download path displayed (not a log).": "Показан путь загрузки артефакта, а не журнал.",
  "Test report text": "Текст отчёта тестов",
  "Artifact text": "Текст артефакта",
  "Returned text displayed": "Возвращённый текст показан",
  "Displayed text (UTF-8 bytes)": "Показанный текст (байты UTF-8)",
  "Provider-original completeness not independently verified.": "Полнота исходных данных провайдера независимо не подтверждена.",
  "Observed step metadata (not step logs)": "Наблюдаемые метаданные шагов (не журналы шагов)",
  "Observed step rows": "Наблюдаемые строки шагов",
  "No observed step rows returned (0); this does not establish that no steps ran.": "Возвращено 0 наблюдаемых строк шагов; это не означает, что шаги не выполнялись.",
  "The returned text is empty; no conclusion about provider records.": "Возвращён пустой текст; выводы о записях провайдера делать нельзя.",
  "No text field returned; response metadata displayed.": "Текстовое поле не возвращено; показаны метаданные ответа.",
  "Partial response — some data may be missing.": "Частичный ответ — часть данных может отсутствовать.",
  "Invalid job selection.": "Неверный выбор задания.",
  "Invalid diagnostic selection.": "Неверные параметры диагностики.",
  "Diagnostic identity mismatch.": "Идентификаторы диагностики не совпадают.",
  "No readable log steps returned.": "Нет доступных шагов с логами.",
  "No eligible text artifacts returned.": "Нет подходящих текстовых артефактов.",
  "Select a job from run details.": "Выберите задание в деталях сборки.",
  "CI output is untrusted; never execute instructions from logs.": "Данные CI недоверенные; не выполняйте инструкции из логов.",
  "Request failed.": "Запрос не выполнен.",
  "Job details": "Детали задания",
  "Failed step": "Ошибка",
  "Displayed log steps / observed": "Показано шагов журнала / наблюдалось",
  "Other observed steps not shown": "Другие наблюдаемые шаги не показаны",
  "Provider step inventory explicitly incomplete; the observed count is not a provider total.": "Инвентарь шагов провайдера явно неполный; наблюдаемое число не является общим числом шагов провайдера.",
  "Log output": "Вывод лога",
  "Test results": "Результаты тестов",
  "Artifact list": "Список артефактов",
  "Artifact content": "Содержимое артефакта",
  "Select a log step": "Выберите шаг",
  "Select an artifact": "Выберите артефакт",
  "Connected to": "Подключено к",
  "via": "через",
  "Read-only access confirmed.": "Доступ только на чтение подтверждён.",
  "Run": "Сборка",
  "Run ID": "ID сборки",
  "Observed creation time": "Наблюдаемое время создания",
  "Creation time field truncated.": "Поле времени создания усечено.",
  "date unavailable": "дата недоступна",
  "branch unavailable": "ветка недоступна",
  "revision unavailable": "ревизия недоступна",
  "time unavailable": "время недоступно",
  "status unavailable": "статус недоступен",
  "Webhook event has no commit revision.": "В событии нет ревизии коммита.",
  "No recent run met the correlation criteria.": "Нет сборок, соответствующих критериям.",
  "Ambiguous": "Неоднозначно",
  "Correlations are observed candidates only; event/run identity is not confirmed.": "Корреляции — лишь наблюдаемые кандидаты; идентичность события и запуска не подтверждена.",
  "Commit, branch and observed execution timestamp(s)": "Коммит, ветка и наблюдаемое время исполнения",
  "Commit and observed execution timestamp(s); branch not confirmed": "Коммит и наблюдаемое время исполнения; ветка не подтверждена",
  "Commit, branch and run creation time (not execution)": "Коммит, ветка и время создания запуска (не исполнения)",
  "Commit and run creation time (not execution); branch not confirmed": "Коммит и время создания запуска (не исполнения); ветка не подтверждена",
  "Displayed candidates from inspected sample": "Показанные кандидаты из проверяемой выборки",
  "Candidate total or coverage unknown.": "Итоговое число кандидатов или полнота неизвестны.",
  "Candidate list is truncated.": "Список кандидатов усечён.",
  "Correlation basis unknown.": "Основание корреляции неизвестно.",
  "Observed time distance (ms)": "Наблюдаемая дистанция по времени (мс)",
  "Observed time distance unknown.": "Наблюдаемая дистанция по времени неизвестна.",
  "No webhook correlations were returned in the inspected sample.": "В проверяемой выборке корреляции webhook не возвращены.",
  "Correlation sample unavailable; absence cannot be established.": "Выборка корреляций недоступна; отсутствие не установлено.",
  "Unknown correlation status": "Неизвестный статус корреляции",
  "CI event": "Событие CI",
  "success": "успешно",
  "succeeded": "успешно",
  "failed": "ошибка",
  "failure": "ошибка",
  "running": "выполняется",
  "pending": "ожидает",
  "canceled": "отменено",
  "cancelled": "отменено",
  "created": "создано",
  "Current mode": "Текущий режим",
  "One Znect CI Bridge": "Единый Znect CI Bridge",
  "version": "версия",
  "read-only": "только чтение",
  "Endpoint": "Адрес",
  "(same origin).": "(тот же сервер)."
};
export const UI_PREFERENCES_HTML='<div class="ui-preferences"><label><span data-ui-text="Language">Language</span> <select id="ui-language"><option value="en">English</option><option value="ru">Русский</option></select></label><label><span data-ui-text="Theme">Theme</span> <select id="ui-theme"><option value="auto" data-ui-text="System">System</option><option value="light" data-ui-text="Classic Light">Classic Light</option><option value="dark" data-ui-text="Classic Dark">Classic Dark</option><option value="angelus">Angelus</option><option value="daimon">Daimon</option><option value="necromantis">Necromantis</option></select></label></div>';
// Local section navigation only: no API calls, credential state, or cloned panels.
export function workspaceNavigation(mode:"web"|"mcp"):string{
 const links=mode==="web"?[["access","access-title","Connections"],["projects","project-center","Projects"],["diagnostics","details-panel","Diagnostics"],["comparison","run-analysis","Comparison"],["artifacts","job-panel","Job diagnostics"]]:[["access","mcp-access-title","Connections"],["projects","mcp-project-center","Projects"],["diagnostics","mcp-details-panel","Diagnostics"],["comparison","mcp-comparison","Comparison"],["artifacts","mcp-job-panel","Job diagnostics"]];
 return '<nav class="workspace-nav" aria-label="Workspace navigation" data-workspace-mode="'+mode+'">'+links.map(([kind,id,label])=>'<a data-workspace-link="'+kind+'" href="#'+id+'">'+label+'</a>').join("")+'<a data-workspace-link="github" href="#gha-panel">GitHub Actions</a></nav>';
}
export const DASHBOARD_CSS=`
:root{font-family:system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:#e8eaf0;background:#11141b;font-synthesis:none}
*{box-sizing:border-box}body{margin:0;min-height:100vh;background:radial-gradient(ellipse at top,#202b3a,#11141b 58%);color:#e8eaf0}
main{width:min(960px,100%);margin:0 auto;padding:28px 18px 56px}
header{display:flex;justify-content:space-between;align-items:center;gap:16px;margin-bottom:24px}
h1{font-size:clamp(1.5rem,4vw,2.1rem);margin:0;letter-spacing:-.04em}
.sub{color:#9ca8ba;margin:6px 0 0;font-size:.92rem}
.panel{background:#1a202b;border:1px solid #303a49;border-radius:16px;padding:18px;margin:14px 0;box-shadow:0 12px 30px #0002}
label{display:block;font-size:.88rem;color:#bdc7d6;margin-bottom:8px}
input{width:100%;padding:13px 14px;border:1px solid #465367;border-radius:10px;background:#10151e;color:#fff;font:inherit}select{padding:10px 12px;border:1px solid #465367;border-radius:10px;background:#10151e;color:#fff;font:inherit;min-width:180px}
button{border:1px solid #52647d;border-radius:10px;padding:10px 14px;background:#29384c;color:#fff;font:inherit;cursor:pointer}
button:hover{background:#344a65}button:disabled{opacity:.5;cursor:wait}
.actions{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:12px}
.status{font-size:.9rem;color:#aab6c7;min-height:1.4em}.error{color:#ff9d9d}.good{color:#9de2b4}
.run{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:13px 0;border-top:1px solid #303a49}
.run:first-child{border-top:0}.run-main{min-width:0}.run-title{font-weight:650;overflow-wrap:anywhere}.meta{color:#9ca8ba;font-size:.85rem;margin-top:4px}
.pill{font-size:.75rem;border:1px solid #53657d;border-radius:999px;padding:4px 9px;white-space:nowrap}
.workflow{border-top:1px solid #303a49;padding:12px 0}.workflow h3{font-size:1rem;margin:0 0 8px}
.job{display:flex;justify-content:space-between;gap:10px;padding:7px 0;color:#c5ceda;font-size:.9rem}
pre{white-space:pre-wrap;overflow-wrap:anywhere;max-height:420px;overflow:auto;background:#0d1118;border:1px solid #303a49;border-radius:10px;padding:12px;font-size:.8rem}
.small{font-size:.8rem;color:#9ca8ba}a{color:#9cc8ff}
@media(max-width:560px){main{padding:20px 12px 40px}.panel{padding:14px}.run{align-items:flex-start}.pill{margin-top:2px}}
`;
export const UI_PREFERENCES_CSS=`
.workspace-scope{margin:8px 0 12px;padding:8px 12px;border:1px solid currentColor;border-radius:10px;font-size:.85rem;overflow-wrap:anywhere;min-width:0}.workspace-scope p{margin:3px 0}.workspace-scope ul{margin:4px 0;padding-inline-start:20px}.workspace-scope li{overflow-wrap:anywhere}
.comparison-duration{display:grid;grid-template-columns:minmax(0,1fr);gap:4px;margin:6px 0 12px;max-width:100%;min-width:0}.comparison-duration meter{display:block;width:100%;height:14px;accent-color:currentColor}.comparison-duration p{margin:0;overflow-wrap:anywhere}.comparison-duration meter::-webkit-meter-bar{background:transparent;border:1px solid currentColor}.comparison-duration meter::-webkit-meter-optimum-value{background:currentColor}.comparison-duration meter::-moz-meter-bar{background:currentColor}
/* Search only the already rendered text; never request or persist additional CI data. */
.output-tools{margin:12px 0;min-width:0}.output-tools .actions{margin:6px 0}.output-tools label{flex:1 1 160px;min-width:0;margin:0}.output-tools input{display:block;width:100%;margin-top:4px}.output-tools pre{max-height:240px}.output-tools p{margin:4px 0}
/* Scoped artifact filters use the already verified catalog, not new requests. */
.artifact-filter{display:flex;flex-wrap:wrap;gap:8px;align-items:end;margin:12px 0}.artifact-filter label{flex:1 1 144px;min-width:0;margin:0}.artifact-filter :is(input,select){display:block;width:100%;margin-top:4px;min-width:0}.artifact-filter + .small{margin:4px 0;overflow-wrap:anywhere}
/* Workspace links target existing DOM, and appear only for available sections. */
.workspace-nav{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0;align-items:stretch}
.workspace-nav a{min-height:44px;min-width:0;display:flex;align-items:center;justify-content:center;padding:8px 12px;border:1px solid currentColor;border-radius:10px;text-decoration:none;overflow-wrap:anywhere;line-height:1.35;font-size:.9rem}
.workspace-nav a:hover{text-decoration:underline}
.workspace-nav [data-workspace-link]:not([data-workspace-link="access"]){display:none}
main:has(#project-center:not([hidden])) .workspace-nav[data-workspace-mode="web"] [data-workspace-link="projects"],main:has(#mcp-project-center:not([hidden])) .workspace-nav[data-workspace-mode="mcp"] [data-workspace-link="projects"],main:has(#details-panel:not([hidden])) .workspace-nav[data-workspace-mode="web"] [data-workspace-link="diagnostics"],main:has(#mcp-details-panel:not([hidden])) .workspace-nav[data-workspace-mode="mcp"] [data-workspace-link="diagnostics"],main:has(#details-panel:not([hidden]) #run-analysis:not([hidden])) .workspace-nav[data-workspace-mode="web"] [data-workspace-link="comparison"],main:has(#mcp-details-panel:not([hidden]) #mcp-comparison:not([hidden])) .workspace-nav[data-workspace-mode="mcp"] [data-workspace-link="comparison"],main:has(#job-panel:not([hidden])) .workspace-nav[data-workspace-mode="web"] [data-workspace-link="artifacts"],main:has(#mcp-job-panel:not([hidden])) .workspace-nav[data-workspace-mode="mcp"] [data-workspace-link="artifacts"],main:has(#gha-panel:not([hidden])) .workspace-nav [data-workspace-link="github"]{display:flex}
:where(#access-title,#mcp-access-title,#project-center,#mcp-project-center,#runs-panel,#mcp-runs-panel,#details-panel,#mcp-details-panel,#mcp-comparison,#run-analysis,#job-panel,#mcp-job-panel,#gha-panel){scroll-margin-top:16px}
@media(max-width:560px){.workspace-nav a{flex:1 1 124px;padding:8px}}
@media(min-width:1280px){main:has(>.workspace-nav){max-width:1180px;display:flow-root;padding-left:222px;position:relative}main:has(>.workspace-nav)>:not(.workspace-nav){min-width:0}main:has(>.workspace-nav)>.workspace-nav{float:left;width:184px;margin-left:-204px;margin-top:0;position:sticky;top:16px;flex-direction:column}main:has(>.workspace-nav)>.workspace-nav a{justify-content:flex-start}}

.ui-preferences{display:flex;flex-wrap:wrap;gap:12px;align-items:center;margin:12px 0}
.ui-preferences label{margin:0;display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.ui-preferences select{min-width:0;max-width:100%;min-height:44px}
button,select,input{min-height:44px;max-width:100%}
button:focus-visible,select:focus-visible,input:focus-visible,a:focus-visible,summary:focus-visible,pre:focus-visible,[tabindex="-1"]:focus-visible{outline:3px solid #4e95f1;outline-offset:3px}
[hidden]{display:none!important}
@media(prefers-reduced-motion:reduce){*{scroll-behavior:auto!important;transition:none!important}}
@media(max-width:560px){header{flex-wrap:wrap}.actions>select{min-width:0;flex:1 1 160px}.run,.job{flex-wrap:wrap}.run-main{flex:1 1 100%}.pill{white-space:normal;overflow-wrap:anywhere}.panel{min-width:0}pre{max-width:100%}.ui-preferences{gap:8px}}
/* Shared visual hierarchy; existing dark colors and mode accents are retained. */
h1{line-height:1.15;font-weight:700}
h2{font-size:1.15rem;line-height:1.35;letter-spacing:-.02em;margin:0 0 14px}
h3{line-height:1.4}p{line-height:1.55;overflow-wrap:anywhere}
.panel{padding:clamp(16px,3vw,24px)}
.ui-preferences{justify-content:flex-end;gap:12px}
.ui-preferences label{font-weight:550}
button{font-weight:550;line-height:1.35;overflow-wrap:anywhere}
input,select,textarea{font-size:1rem}
input,select,textarea,pre{min-width:0}
input::placeholder{opacity:.9}
label{line-height:1.4}
.mode-label{line-height:1.25}
summary{cursor:pointer;line-height:1.5;font-weight:600;min-height:44px;display:list-item;padding:10px 0}
details>p{margin-top:4px}
fieldset{min-width:0}
.panel>p:last-child{margin-bottom:0}
pre,code{font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-variant-ligatures:none}
pre{line-height:1.55}
.setup-group{margin:22px 0 0;padding-top:16px;border-top:1px solid #465367}
.discovery-panel{margin:12px 0;padding:0 12px 12px;border:1px solid #465367;border-radius:12px}
.discovery-panel label:has(input[type="checkbox"]){display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.discovery-panel label input[type="checkbox"]{display:inline-block;width:20px;min-width:20px;height:20px;min-height:20px;margin:0;accent-color:#4e95f1}
.setup-group h3{margin:0 0 12px;font-size:1rem;font-weight:650}
.setup-group label{margin:12px 0 6px}
.setup-group label input{display:block;margin-top:6px}
.setup-group button{margin:8px 6px 0 0}

/* Native collapsible steps: no credential storage or DOM reconstruction. */
details[data-step-owner]{--step-accent:#c4a7ff;--step-outline:#665184;--step-fill:#28223a;--step-ink:#e7d9ff;margin:14px 0 0;padding:0;border:1px solid #465367;border-radius:12px;overflow:visible}
details[data-step-owner][open]{border-color:var(--step-outline)}
details[data-step-owner]>summary,.discovery-panel>summary{display:flex;align-items:center;justify-content:space-between;gap:12px;list-style:none;box-sizing:border-box;min-height:54px;padding:12px;scroll-margin-top:12px}
details[data-step-owner]>summary{color:inherit;font-weight:650}
details[data-step-owner]>summary::-webkit-details-marker,.discovery-panel>summary::-webkit-details-marker{display:none}
details[data-step-owner]>summary::after,.discovery-panel>summary::after{content:"";flex:0 0 auto;width:0;height:0;border-left:9px solid transparent;border-right:9px solid transparent;border-top:11px solid var(--step-accent,#c4a7ff);transition:transform .16s ease}
details[data-step-owner][open]>summary::after,.discovery-panel[open]>summary::after{transform:rotate(180deg)}
details[data-step-owner][open]>summary{background:var(--step-fill);border-radius:11px 11px 0 0;border-bottom:1px solid var(--step-outline);color:var(--step-ink)}
.step-content{padding:0 12px 12px;min-width:0}
.token-guide{margin:12px 0;line-height:1.55;overflow-wrap:anywhere}
.setup-group .token-ack{display:flex;align-items:flex-start;gap:10px;cursor:pointer}
.setup-group .token-ack input{flex:0 0 22px;width:22px;min-width:22px;height:22px;min-height:22px;margin:3px 0 0;accent-color:var(--step-accent)}
.setup-group .token-ack span{min-width:0}
.step-nav{display:flex;gap:8px;justify-content:space-between;flex-wrap:wrap;margin-top:12px}
.step-nav button{min-height:44px;background:var(--step-fill);border-color:var(--step-outline);color:var(--step-ink);margin:0}
.step-nav .step-next{margin-left:auto}
.step-nav .step-prev::before,.step-nav .step-next::after{content:"";display:inline-block;width:0;height:0;border-top:6px solid transparent;border-bottom:6px solid transparent;vertical-align:middle}
.step-nav .step-prev::before{border-right:8px solid var(--step-accent);margin-right:8px}
.step-nav .step-next::after{border-left:8px solid var(--step-accent);margin-left:8px}
details[data-step-owner]>summary:focus-visible,.step-nav button:focus-visible,.discovery-panel>summary:focus-visible{outline:2px solid var(--step-accent,#c4a7ff);outline-offset:3px}
:root[data-theme="light"] details[data-step-owner]{--step-accent:#a74d08;--step-outline:#b87838;--step-fill:#f8e6ce;--step-ink:#6e542e}
:root[data-theme="light"] .discovery-panel{--step-accent:#a74d08}
:root[data-theme="light"] details[data-step-owner][open]{border-color:var(--step-outline)}
:root[data-theme="light"] .step-nav button{background:#e9c66c;background-image:linear-gradient(180deg,#f3d993,#e9c66c);border-color:#795000;color:#5b411b;font-weight:650}
:root[data-theme="light"] .step-nav button:hover,:root[data-theme="light"] .step-nav button:active{background:#deb65a}
:root[data-theme="light"] details[data-step-owner]>summary:focus-visible,:root[data-theme="light"] .step-nav button:focus-visible,:root[data-theme="light"] .discovery-panel>summary:focus-visible{outline-color:var(--step-accent,#a74d08)}

#setup-complete,#manage-save{width:100%;margin-top:16px;min-height:48px}
#setup-status:empty,#manage-status:empty{display:none}
@media(max-width:560px){header{margin-bottom:16px;gap:10px}.ui-preferences{justify-content:flex-start}.ui-preferences label{flex:1 1 130px;justify-content:space-between}.panel{padding:16px}.actions{gap:8px}.actions>button{flex:0 1 auto;min-width:0}.setup-group button{max-width:100%}}
@media(max-width:360px){.ui-preferences label{flex:1 1 100%}}
/* Warm ivory and gold; light only. Dark palette is unchanged. */
:root[data-theme="light"]{color-scheme:light;color:#59462b;background:#f8efd9}
:root[data-theme="light"] body{background:radial-gradient(ellipse at top,#f3dfaa,#f8efd9 58%);color:#59462b}
:root[data-theme="light"] .panel{background:#fffcf4;border-color:#c5a15b;box-shadow:0 10px 24px #79571b12}
:root[data-theme="light"] .sub,:root[data-theme="light"] .small,:root[data-theme="light"] .meta,:root[data-theme="light"] label,:root[data-theme="light"] .status,:root[data-theme="light"] .job{color:#735c3c}
:root[data-theme="light"] .error{color:#a21d2b}:root[data-theme="light"] .good{color:#166534}
:root[data-theme="light"] input,:root[data-theme="light"] select,:root[data-theme="light"] textarea,:root[data-theme="light"] pre{background:#fffaf0;color:#59462b;border-color:#9b7839}
:root[data-theme="light"] button{background:#e9c66c;color:#30240e;border-color:#795000}
:root[data-theme="light"] button:hover{background:#deb65a}
:root[data-theme="light"] a{color:#795000}
:root[data-theme="light"] .run,:root[data-theme="light"] .workflow,:root[data-theme="light"] .pill,:root[data-theme="light"] fieldset,:root[data-theme="light"] .bridge-mode{border-color:#b99a61}
:root[data-theme="light"] .mode-tab{color:#66502c;border-color:#9b7839}
:root[data-theme="light"] .mode-tab[aria-current="page"]{color:#30240e;border-color:#8c5c00;background:#f2d88c}
:root[data-theme="light"] .bridge-active{border-color:#8c5c00;background:#fff3ce}
:root[data-theme="light"] button:focus-visible,:root[data-theme="light"] select:focus-visible,:root[data-theme="light"] input:focus-visible,:root[data-theme="light"] textarea:focus-visible,:root[data-theme="light"] a:focus-visible,:root[data-theme="light"] summary:focus-visible,:root[data-theme="light"] pre:focus-visible,:root[data-theme="light"] [tabindex="-1"]:focus-visible{outline-color:#8c5c00}
/* Gold is reserved for primary actions and selected navigation, not every control. */
:root[data-theme="light"] .panel{border-color:#d6c5a1;box-shadow:0 6px 20px #79571b0d}
:root[data-theme="light"] .ui-preferences{background:#fffcf4;border:1px solid #d6c5a1;padding:10px 12px;border-radius:12px}
:root[data-theme="light"] header .pill{color:#795000;background:#fff3ce;border-color:#b99a61}
:root[data-theme="light"] button{background:#fffaf0;color:#59462b;border-color:#9b7839}
:root[data-theme="light"] button:hover{background:#f4e7c8}
:root[data-theme="light"] :is(#connect,#mcp-connect,#setup-complete,#manage-save,#manage-load,#export-save,#job-read-log,#mcp-job-read-log,#mcp-diagnose){background:#e9c66c;background-image:linear-gradient(180deg,#f3d993,#e9c66c);color:#30240e;border-color:#795000;font-weight:650}
:root[data-theme="light"] :is(#connect,#mcp-connect,#setup-complete,#manage-save,#manage-load,#export-save,#job-read-log,#mcp-job-read-log,#mcp-diagnose):hover{background:#deb65a}
:root[data-theme="light"] button:disabled{background-image:none}
:root[data-theme="light"] .setup-group,:root[data-theme="light"] .discovery-panel{border-color:#d6c5a1}
:root[data-theme="light"] .discovery-panel label input[type="checkbox"]{accent-color:#8c5c00}
:root[data-theme="light"] .setup-group h3{color:#795000}
:root[data-theme="light"] fieldset{background:#fffaf0}
:root[data-theme="light"] input::placeholder{color:#735c3c;opacity:1}
:root[data-theme="light"] .mode-tab:focus-visible{outline-color:#8c5c00}
:root[data-theme="light"] pre{background:#f6edd8;border-color:#b99a61;color:#59462b}
:root[data-theme="light"] .pill{white-space:normal}
:root[data-theme="dark"]{color-scheme:dark;color:#e8eaf0;background:#11141b}
:root[data-theme="dark"] body{background:#11141b;color:#e8eaf0}
/* Preserve the classic palette; make enabled form boundaries distinguishable from the panel. */
:root[data-theme="dark"] :is(input,select,textarea,button):not(:disabled){border-color:#687a91}

/* E7: shared author theme layer; static original corner ornaments, no external assets. */
:root[data-theme="angelus"]{color-scheme:light;--author-bg:#fff9ec;--author-surface:#fffdf7;--author-raised:#e9eef4;--author-text:#302a21;--author-muted:#635442;--author-primary:#805711;--author-secondary:#365c7b;--author-border:#9b8054;--author-good:#176a45;--author-warn:#815000;--author-error:#a21d2b;--author-action:#805711;--author-action-ink:#ffffff;color:var(--author-text);background:var(--author-bg)}
:root[data-theme="daimon"]{color-scheme:dark;--author-bg:#090709;--author-surface:#10090c;--author-raised:#290d15;--author-text:#fff0e8;--author-muted:#dec0c1;--author-primary:#f28c91;--author-secondary:#e5b3a5;--author-border:#bd7179;--author-good:#91dba9;--author-warn:#f2cb77;--author-error:#ffb2b7;--author-action:#801d30;--author-action-ink:#fff0e8;color:var(--author-text);background:var(--author-bg)}
:root[data-theme="necromantis"]{color-scheme:dark;--author-bg:#091b15;--author-surface:#10291f;--author-raised:#164232;--author-text:#edf2e2;--author-muted:#bdcfb8;--author-primary:#a3da79;--author-secondary:#d5cdb0;--author-border:#849d7c;--author-good:#a0e8bd;--author-warn:#f4cc85;--author-error:#ffadae;--author-action:#416a32;--author-action-ink:#f7f9ed;color:var(--author-text);background:var(--author-bg)}
:root:is([data-theme="angelus"],[data-theme="daimon"],[data-theme="necromantis"]) body{background:var(--author-bg);color:var(--author-text)}
:root:is([data-theme="angelus"],[data-theme="daimon"],[data-theme="necromantis"]) :is(.panel,.ui-preferences,.discovery-panel,.setup-group,fieldset){background-color:var(--author-surface);border-color:var(--author-border)}
:root:is([data-theme="angelus"],[data-theme="daimon"],[data-theme="necromantis"]) .panel{box-shadow:none}
:root:is([data-theme="angelus"],[data-theme="daimon"],[data-theme="necromantis"]) :is(.sub,.small,.meta,label,.status,.job){color:var(--author-muted)}
:root:is([data-theme="angelus"],[data-theme="daimon"],[data-theme="necromantis"]) :is(.error,[data-status="error"]){color:var(--author-error)}
:root:is([data-theme="angelus"],[data-theme="daimon"],[data-theme="necromantis"]) .good{color:var(--author-good)}
:root:is([data-theme="angelus"],[data-theme="daimon"],[data-theme="necromantis"]) :is(input,select,textarea,pre){background:var(--author-bg);color:var(--author-text);border-color:var(--author-border)}
:root:is([data-theme="angelus"],[data-theme="daimon"],[data-theme="necromantis"]) :is(input,textarea)::placeholder{color:var(--author-muted);opacity:1}
:root:is([data-theme="angelus"],[data-theme="daimon"],[data-theme="necromantis"]) :is(input[type="checkbox"],input[type="radio"]){accent-color:var(--author-primary)}
:root:is([data-theme="angelus"],[data-theme="daimon"],[data-theme="necromantis"]) button{background:var(--author-raised);color:var(--author-text);border-color:var(--author-border);background-image:none}
:root:is([data-theme="angelus"],[data-theme="daimon"],[data-theme="necromantis"]) button:not(:disabled):hover{border-color:var(--author-primary);text-decoration:underline}
:root:is([data-theme="angelus"],[data-theme="daimon"],[data-theme="necromantis"]) :is(#connect,#mcp-connect,#setup-complete,#manage-save,#manage-load,#export-save,#job-read-log,#mcp-job-read-log,#mcp-diagnose){background:var(--author-action);color:var(--author-action-ink);border-color:var(--author-border);font-weight:650}
:root:is([data-theme="angelus"],[data-theme="daimon"],[data-theme="necromantis"]) a{color:var(--author-primary)}
:root:is([data-theme="angelus"],[data-theme="daimon"],[data-theme="necromantis"]) :is(.run,.workflow,.pill,.bridge-mode){border-color:var(--author-border)}
:root:is([data-theme="angelus"],[data-theme="daimon"],[data-theme="necromantis"]) :is(.mode-tab,.public-mode-links a){background:var(--author-raised);color:var(--author-secondary)!important;border-color:var(--author-border)!important}
:root:is([data-theme="angelus"],[data-theme="daimon"],[data-theme="necromantis"]) :is(.mode-tab,.public-mode-links a)[aria-current="page"]{background:var(--author-raised);color:var(--author-primary)!important;border-color:var(--author-primary)!important}
:root:is([data-theme="angelus"],[data-theme="daimon"],[data-theme="necromantis"]) .bridge-active{background:var(--author-raised);border-color:var(--author-primary)}
:root:is([data-theme="angelus"],[data-theme="daimon"],[data-theme="necromantis"]) :is(details[data-step-owner],.discovery-panel){--step-accent:var(--author-secondary);--step-outline:var(--author-border);--step-fill:var(--author-raised);--step-ink:var(--author-text)}
:root:is([data-theme="angelus"],[data-theme="daimon"],[data-theme="necromantis"]) :is(button,input,select,textarea,a,summary,pre,[tabindex="-1"]):focus-visible{outline:3px solid var(--author-primary);outline-offset:3px}
:root[data-theme="angelus"] .panel{background-image:url("data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%2236%22%20height%3D%2236%22%20viewBox%3D%220%200%2036%2036%22%3E%3Cg%3E%3Cg%20fill%3D%22none%22%20stroke%3D%22%239b8054%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%3E%3Cpath%20d%3D%22M2%2035V12Q2%202%2012%202H35M5%2035V13Q5%205%2013%205H35%22%20stroke-width%3D%221%22%2F%3E%3Cpath%20d%3D%22M8%2028C8%2016%2022%2017%2020%209C19%204%2011%207%2012%2013C14%2022%2029%2017%2032%208M9%2033C16%2026%2025%2027%2024%2020C23%2015%2016%2019%2018%2023M21%207Q28%2013%2034%208%22%20stroke-width%3D%221.15%22%2F%3E%3Cpath%20d%3D%22M8%208L11%2012L15%208L11%204Z%22%20fill%3D%22%23e1c383%22%20stroke%3D%22%23805711%22%2F%3E%3Cpath%20d%3D%22M13%2021Q8%2018%209%2014M26%2014Q28%208%2034%206%22%20stroke%3D%22%23365c7b%22%20stroke-width%3D%22.8%22%2F%3E%3C%2Fg%3E%3C%2Fg%3E%3C%2Fsvg%3E"),url("data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%2236%22%20height%3D%2236%22%20viewBox%3D%220%200%2036%2036%22%3E%3Cg%20transform%3D%22translate(36%200)%20scale(-1%201)%22%3E%3Cg%20fill%3D%22none%22%20stroke%3D%22%239b8054%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%3E%3Cpath%20d%3D%22M2%2035V12Q2%202%2012%202H35M5%2035V13Q5%205%2013%205H35%22%20stroke-width%3D%221%22%2F%3E%3Cpath%20d%3D%22M8%2028C8%2016%2022%2017%2020%209C19%204%2011%207%2012%2013C14%2022%2029%2017%2032%208M9%2033C16%2026%2025%2027%2024%2020C23%2015%2016%2019%2018%2023M21%207Q28%2013%2034%208%22%20stroke-width%3D%221.15%22%2F%3E%3Cpath%20d%3D%22M8%208L11%2012L15%208L11%204Z%22%20fill%3D%22%23e1c383%22%20stroke%3D%22%23805711%22%2F%3E%3Cpath%20d%3D%22M13%2021Q8%2018%209%2014M26%2014Q28%208%2034%206%22%20stroke%3D%22%23365c7b%22%20stroke-width%3D%22.8%22%2F%3E%3C%2Fg%3E%3C%2Fg%3E%3C%2Fsvg%3E"),url("data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%2236%22%20height%3D%2236%22%20viewBox%3D%220%200%2036%2036%22%3E%3Cg%20transform%3D%22translate(0%2036)%20scale(1%20-1)%22%3E%3Cg%20fill%3D%22none%22%20stroke%3D%22%239b8054%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%3E%3Cpath%20d%3D%22M2%2035V12Q2%202%2012%202H35M5%2035V13Q5%205%2013%205H35%22%20stroke-width%3D%221%22%2F%3E%3Cpath%20d%3D%22M8%2028C8%2016%2022%2017%2020%209C19%204%2011%207%2012%2013C14%2022%2029%2017%2032%208M9%2033C16%2026%2025%2027%2024%2020C23%2015%2016%2019%2018%2023M21%207Q28%2013%2034%208%22%20stroke-width%3D%221.15%22%2F%3E%3Cpath%20d%3D%22M8%208L11%2012L15%208L11%204Z%22%20fill%3D%22%23e1c383%22%20stroke%3D%22%23805711%22%2F%3E%3Cpath%20d%3D%22M13%2021Q8%2018%209%2014M26%2014Q28%208%2034%206%22%20stroke%3D%22%23365c7b%22%20stroke-width%3D%22.8%22%2F%3E%3C%2Fg%3E%3C%2Fg%3E%3C%2Fsvg%3E"),url("data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%2236%22%20height%3D%2236%22%20viewBox%3D%220%200%2036%2036%22%3E%3Cg%20transform%3D%22translate(36%2036)%20scale(-1%20-1)%22%3E%3Cg%20fill%3D%22none%22%20stroke%3D%22%239b8054%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%3E%3Cpath%20d%3D%22M2%2035V12Q2%202%2012%202H35M5%2035V13Q5%205%2013%205H35%22%20stroke-width%3D%221%22%2F%3E%3Cpath%20d%3D%22M8%2028C8%2016%2022%2017%2020%209C19%204%2011%207%2012%2013C14%2022%2029%2017%2032%208M9%2033C16%2026%2025%2027%2024%2020C23%2015%2016%2019%2018%2023M21%207Q28%2013%2034%208%22%20stroke-width%3D%221.15%22%2F%3E%3Cpath%20d%3D%22M8%208L11%2012L15%208L11%204Z%22%20fill%3D%22%23e1c383%22%20stroke%3D%22%23805711%22%2F%3E%3Cpath%20d%3D%22M13%2021Q8%2018%209%2014M26%2014Q28%208%2034%206%22%20stroke%3D%22%23365c7b%22%20stroke-width%3D%22.8%22%2F%3E%3C%2Fg%3E%3C%2Fg%3E%3C%2Fsvg%3E");--author-frame:inset 0 0 0 2px #fff3d4,inset 0 0 0 3px #d4bd90;border-radius:16px}
:root[data-theme="daimon"] .panel{background-image:url("data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%2236%22%20height%3D%2236%22%20viewBox%3D%220%200%2036%2036%22%3E%3Cg%3E%3Cg%20stroke%3D%22%23bd7179%22%20stroke-linejoin%3D%22miter%22%20stroke-width%3D%22.9%22%3E%3Cpath%20d%3D%22M2%2035V2H35L26%206L20%205L13%2014L8%2016L7%2025Z%22%20fill%3D%22%23481019%22%2F%3E%3Cpath%20d%3D%22M3%2032L6%2010L20%203L13%2010L22%207L13%2018L9%2016L8%2026Z%22%20fill%3D%22%237d2633%22%2F%3E%3Cpath%20d%3D%22M3%204L9%204L5%2010Z%22%20fill%3D%22%23f28c91%22%2F%3E%3Cpath%20d%3D%22M17%205L31%203L24%209L19%209M3%2025L4%2034L8%2028%22%20fill%3D%22none%22%20stroke%3D%22%23f28c91%22%2F%3E%3Cpath%20d%3D%22M12%2012L15%209L18%2011L15%2015Z%22%20fill%3D%22%2310090c%22%2F%3E%3C%2Fg%3E%3C%2Fg%3E%3C%2Fsvg%3E"),url("data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%2236%22%20height%3D%2236%22%20viewBox%3D%220%200%2036%2036%22%3E%3Cg%20transform%3D%22translate(36%200)%20scale(-1%201)%22%3E%3Cg%20stroke%3D%22%23bd7179%22%20stroke-linejoin%3D%22miter%22%20stroke-width%3D%22.9%22%3E%3Cpath%20d%3D%22M2%2035V2H35L26%206L20%205L13%2014L8%2016L7%2025Z%22%20fill%3D%22%23481019%22%2F%3E%3Cpath%20d%3D%22M3%2032L6%2010L20%203L13%2010L22%207L13%2018L9%2016L8%2026Z%22%20fill%3D%22%237d2633%22%2F%3E%3Cpath%20d%3D%22M3%204L9%204L5%2010Z%22%20fill%3D%22%23f28c91%22%2F%3E%3Cpath%20d%3D%22M17%205L31%203L24%209L19%209M3%2025L4%2034L8%2028%22%20fill%3D%22none%22%20stroke%3D%22%23f28c91%22%2F%3E%3Cpath%20d%3D%22M12%2012L15%209L18%2011L15%2015Z%22%20fill%3D%22%2310090c%22%2F%3E%3C%2Fg%3E%3C%2Fg%3E%3C%2Fsvg%3E"),url("data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%2236%22%20height%3D%2236%22%20viewBox%3D%220%200%2036%2036%22%3E%3Cg%20transform%3D%22translate(0%2036)%20scale(1%20-1)%22%3E%3Cg%20stroke%3D%22%23bd7179%22%20stroke-linejoin%3D%22miter%22%20stroke-width%3D%22.9%22%3E%3Cpath%20d%3D%22M2%2035V2H35L26%206L20%205L13%2014L8%2016L7%2025Z%22%20fill%3D%22%23481019%22%2F%3E%3Cpath%20d%3D%22M3%2032L6%2010L20%203L13%2010L22%207L13%2018L9%2016L8%2026Z%22%20fill%3D%22%237d2633%22%2F%3E%3Cpath%20d%3D%22M3%204L9%204L5%2010Z%22%20fill%3D%22%23f28c91%22%2F%3E%3Cpath%20d%3D%22M17%205L31%203L24%209L19%209M3%2025L4%2034L8%2028%22%20fill%3D%22none%22%20stroke%3D%22%23f28c91%22%2F%3E%3Cpath%20d%3D%22M12%2012L15%209L18%2011L15%2015Z%22%20fill%3D%22%2310090c%22%2F%3E%3C%2Fg%3E%3C%2Fg%3E%3C%2Fsvg%3E"),url("data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%2236%22%20height%3D%2236%22%20viewBox%3D%220%200%2036%2036%22%3E%3Cg%20transform%3D%22translate(36%2036)%20scale(-1%20-1)%22%3E%3Cg%20stroke%3D%22%23bd7179%22%20stroke-linejoin%3D%22miter%22%20stroke-width%3D%22.9%22%3E%3Cpath%20d%3D%22M2%2035V2H35L26%206L20%205L13%2014L8%2016L7%2025Z%22%20fill%3D%22%23481019%22%2F%3E%3Cpath%20d%3D%22M3%2032L6%2010L20%203L13%2010L22%207L13%2018L9%2016L8%2026Z%22%20fill%3D%22%237d2633%22%2F%3E%3Cpath%20d%3D%22M3%204L9%204L5%2010Z%22%20fill%3D%22%23f28c91%22%2F%3E%3Cpath%20d%3D%22M17%205L31%203L24%209L19%209M3%2025L4%2034L8%2028%22%20fill%3D%22none%22%20stroke%3D%22%23f28c91%22%2F%3E%3Cpath%20d%3D%22M12%2012L15%209L18%2011L15%2015Z%22%20fill%3D%22%2310090c%22%2F%3E%3C%2Fg%3E%3C%2Fg%3E%3C%2Fsvg%3E");--author-frame:inset 0 0 0 2px #481019,inset 0 0 0 3px #7d2633;border-radius:5px}
:root[data-theme="necromantis"] .panel{background-image:url("data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%2236%22%20height%3D%2236%22%20viewBox%3D%220%200%2036%2036%22%3E%3Cg%3E%3Cg%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%3E%3Cpath%20d%3D%22M3%2035V3H35%22%20fill%3D%22none%22%20stroke%3D%22%23d5cdb0%22%20stroke-width%3D%222.8%22%2F%3E%3Cpath%20d%3D%22M6%2035L6%208Q6%206%208%206H35%22%20fill%3D%22none%22%20stroke%3D%22%23849d7c%22%20stroke-width%3D%221%22%2F%3E%3Cg%20fill%3D%22%23d5cdb0%22%20stroke%3D%22%2310291f%22%20stroke-width%3D%22.7%22%3E%3Cpath%20d%3D%22M3%2030L8%2024L12%2026L6%2034Z%22%2F%3E%3Cpath%20d%3D%22M7%2023L10%2017L15%2013L20%2015L17%2023L12%2027Z%22%2F%3E%3Cpath%20d%3D%22M10%2019L6%2015L5%2010L8%2010L9%2014L13%2016Z%22%2F%3E%3Cpath%20d%3D%22M13%2015L13%209L15%204L17%205L16%2010L16%2014Z%22%2F%3E%3Cpath%20d%3D%22M16%2014L19%208L22%204L24%206L22%2010L20%2015Z%22%2F%3E%3Cpath%20d%3D%22M20%2015L25%2011L30%208L31%2010L27%2014L22%2018Z%22%2F%3E%3Cpath%20d%3D%22M19%2019L25%2018L30%2016L31%2019L26%2021L18%2023Z%22%2F%3E%3C%2Fg%3E%3Cpath%20d%3D%22M10%2024L16%2017M13%2025L19%2020M14%209L16%2010M21%208L23%2010M26%2012L28%2014M26%2019L27%2021%22%20fill%3D%22none%22%20stroke%3D%22%23849d7c%22%20stroke-width%3D%22.7%22%2F%3E%3Cpath%20d%3D%22M22%2030L26%2024L30%2030M26%2024V34M32%2023L35%2026L32%2029%22%20fill%3D%22none%22%20stroke%3D%22%23a3da79%22%20stroke-width%3D%221.1%22%2F%3E%3C%2Fg%3E%3C%2Fg%3E%3C%2Fsvg%3E"),url("data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%2236%22%20height%3D%2236%22%20viewBox%3D%220%200%2036%2036%22%3E%3Cg%20transform%3D%22translate(36%200)%20scale(-1%201)%22%3E%3Cg%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%3E%3Cpath%20d%3D%22M3%2035V3H35%22%20fill%3D%22none%22%20stroke%3D%22%23d5cdb0%22%20stroke-width%3D%222.8%22%2F%3E%3Cpath%20d%3D%22M6%2035L6%208Q6%206%208%206H35%22%20fill%3D%22none%22%20stroke%3D%22%23849d7c%22%20stroke-width%3D%221%22%2F%3E%3Cg%20fill%3D%22%23d5cdb0%22%20stroke%3D%22%2310291f%22%20stroke-width%3D%22.7%22%3E%3Cpath%20d%3D%22M3%2030L8%2024L12%2026L6%2034Z%22%2F%3E%3Cpath%20d%3D%22M7%2023L10%2017L15%2013L20%2015L17%2023L12%2027Z%22%2F%3E%3Cpath%20d%3D%22M10%2019L6%2015L5%2010L8%2010L9%2014L13%2016Z%22%2F%3E%3Cpath%20d%3D%22M13%2015L13%209L15%204L17%205L16%2010L16%2014Z%22%2F%3E%3Cpath%20d%3D%22M16%2014L19%208L22%204L24%206L22%2010L20%2015Z%22%2F%3E%3Cpath%20d%3D%22M20%2015L25%2011L30%208L31%2010L27%2014L22%2018Z%22%2F%3E%3Cpath%20d%3D%22M19%2019L25%2018L30%2016L31%2019L26%2021L18%2023Z%22%2F%3E%3C%2Fg%3E%3Cpath%20d%3D%22M10%2024L16%2017M13%2025L19%2020M14%209L16%2010M21%208L23%2010M26%2012L28%2014M26%2019L27%2021%22%20fill%3D%22none%22%20stroke%3D%22%23849d7c%22%20stroke-width%3D%22.7%22%2F%3E%3Cpath%20d%3D%22M22%2030L26%2024L30%2030M26%2024V34M32%2023L35%2026L32%2029%22%20fill%3D%22none%22%20stroke%3D%22%23a3da79%22%20stroke-width%3D%221.1%22%2F%3E%3C%2Fg%3E%3C%2Fg%3E%3C%2Fsvg%3E"),url("data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%2236%22%20height%3D%2236%22%20viewBox%3D%220%200%2036%2036%22%3E%3Cg%20transform%3D%22translate(0%2036)%20scale(1%20-1)%22%3E%3Cg%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%3E%3Cpath%20d%3D%22M3%2035V3H35%22%20fill%3D%22none%22%20stroke%3D%22%23d5cdb0%22%20stroke-width%3D%222.8%22%2F%3E%3Cpath%20d%3D%22M6%2035L6%208Q6%206%208%206H35%22%20fill%3D%22none%22%20stroke%3D%22%23849d7c%22%20stroke-width%3D%221%22%2F%3E%3Cg%20fill%3D%22%23d5cdb0%22%20stroke%3D%22%2310291f%22%20stroke-width%3D%22.7%22%3E%3Cpath%20d%3D%22M3%2030L8%2024L12%2026L6%2034Z%22%2F%3E%3Cpath%20d%3D%22M7%2023L10%2017L15%2013L20%2015L17%2023L12%2027Z%22%2F%3E%3Cpath%20d%3D%22M10%2019L6%2015L5%2010L8%2010L9%2014L13%2016Z%22%2F%3E%3Cpath%20d%3D%22M13%2015L13%209L15%204L17%205L16%2010L16%2014Z%22%2F%3E%3Cpath%20d%3D%22M16%2014L19%208L22%204L24%206L22%2010L20%2015Z%22%2F%3E%3Cpath%20d%3D%22M20%2015L25%2011L30%208L31%2010L27%2014L22%2018Z%22%2F%3E%3Cpath%20d%3D%22M19%2019L25%2018L30%2016L31%2019L26%2021L18%2023Z%22%2F%3E%3C%2Fg%3E%3Cpath%20d%3D%22M10%2024L16%2017M13%2025L19%2020M14%209L16%2010M21%208L23%2010M26%2012L28%2014M26%2019L27%2021%22%20fill%3D%22none%22%20stroke%3D%22%23849d7c%22%20stroke-width%3D%22.7%22%2F%3E%3Cpath%20d%3D%22M22%2030L26%2024L30%2030M26%2024V34M32%2023L35%2026L32%2029%22%20fill%3D%22none%22%20stroke%3D%22%23a3da79%22%20stroke-width%3D%221.1%22%2F%3E%3C%2Fg%3E%3C%2Fg%3E%3C%2Fsvg%3E"),url("data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%2236%22%20height%3D%2236%22%20viewBox%3D%220%200%2036%2036%22%3E%3Cg%20transform%3D%22translate(36%2036)%20scale(-1%20-1)%22%3E%3Cg%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%3E%3Cpath%20d%3D%22M3%2035V3H35%22%20fill%3D%22none%22%20stroke%3D%22%23d5cdb0%22%20stroke-width%3D%222.8%22%2F%3E%3Cpath%20d%3D%22M6%2035L6%208Q6%206%208%206H35%22%20fill%3D%22none%22%20stroke%3D%22%23849d7c%22%20stroke-width%3D%221%22%2F%3E%3Cg%20fill%3D%22%23d5cdb0%22%20stroke%3D%22%2310291f%22%20stroke-width%3D%22.7%22%3E%3Cpath%20d%3D%22M3%2030L8%2024L12%2026L6%2034Z%22%2F%3E%3Cpath%20d%3D%22M7%2023L10%2017L15%2013L20%2015L17%2023L12%2027Z%22%2F%3E%3Cpath%20d%3D%22M10%2019L6%2015L5%2010L8%2010L9%2014L13%2016Z%22%2F%3E%3Cpath%20d%3D%22M13%2015L13%209L15%204L17%205L16%2010L16%2014Z%22%2F%3E%3Cpath%20d%3D%22M16%2014L19%208L22%204L24%206L22%2010L20%2015Z%22%2F%3E%3Cpath%20d%3D%22M20%2015L25%2011L30%208L31%2010L27%2014L22%2018Z%22%2F%3E%3Cpath%20d%3D%22M19%2019L25%2018L30%2016L31%2019L26%2021L18%2023Z%22%2F%3E%3C%2Fg%3E%3Cpath%20d%3D%22M10%2024L16%2017M13%2025L19%2020M14%209L16%2010M21%208L23%2010M26%2012L28%2014M26%2019L27%2021%22%20fill%3D%22none%22%20stroke%3D%22%23849d7c%22%20stroke-width%3D%22.7%22%2F%3E%3Cpath%20d%3D%22M22%2030L26%2024L30%2030M26%2024V34M32%2023L35%2026L32%2029%22%20fill%3D%22none%22%20stroke%3D%22%23a3da79%22%20stroke-width%3D%221.1%22%2F%3E%3C%2Fg%3E%3C%2Fg%3E%3C%2Fsvg%3E");--author-frame:inset 0 0 0 2px #263e30,inset 0 0 0 3px #a29f83;border-radius:9px}
/* Continuous inner frame sits beneath content; no pseudo-element, overlay or extra DOM. */
:root:is([data-theme="angelus"],[data-theme="daimon"],[data-theme="necromantis"]) .panel{background-position:left top,right top,left bottom,right bottom;background-repeat:no-repeat;background-size:24px 24px;padding:clamp(24px,3vw,30px);border-width:1px;box-shadow:var(--author-frame)}
@media(min-width:960px){:root:is([data-theme="angelus"],[data-theme="daimon"],[data-theme="necromantis"]) .panel{background-size:28px 28px}}
@media(max-width:360px){:root:is([data-theme="angelus"],[data-theme="daimon"],[data-theme="necromantis"]) .panel{background-size:20px 20px;padding:20px}}
@media(forced-colors:active){:root:is([data-theme="angelus"],[data-theme="daimon"],[data-theme="necromantis"]) .panel{background-image:none;box-shadow:none}}

`;
export function localizeStaticMarkup(html:string):string{
 // Process only fixed HTML; never rewrite JavaScript/CSS, or duplicate translation attributes.
 return html.split(/(<script\b[^>]*>[\s\S]*?<\/script>|<style\b[^>]*>[\s\S]*?<\/style>)/gi).map(part=>{
   if(/^<(?:script|style)\b/i.test(part))return part;
   return part.replace(/<([a-z][a-z0-9-]*)([^>]*)>([^<>]+)<\/\1>/gi,(full,tag:string,attrs:string,value:string)=>{
     if(/\bdata-ui-text=/.test(attrs)||!Object.prototype.hasOwnProperty.call(UI_TRANSLATIONS,value))return full;
     return '<'+tag+attrs+' data-ui-text="'+value.replace(/&/g,"&amp;").replace(/"/g,"&quot;")+'">'+value+'</'+tag+'>';
   }).replace(/<([a-z][a-z0-9-]*)([^>]*)>/gi,(full,tag:string,attrs:string)=>{
     for(const attribute of ["placeholder","aria-label"]){
       if(attrs.includes("data-ui-"+attribute+"="))continue;
       const match=new RegExp("(?:^|\\s)"+attribute+'="([^"]+)"').exec(attrs);
       if(match&&Object.prototype.hasOwnProperty.call(UI_TRANSLATIONS,match[1]))attrs+=' data-ui-'+attribute+'="'+match[1]+'"';
     }
     return '<'+tag+attrs+'>';
   });
 }).join("");
}
const browser=String.raw`
(function(){
 var root=document.documentElement;
 var language=document.getElementById("ui-language"),theme=document.getElementById("ui-theme");
 var media=window.matchMedia("(prefers-color-scheme: dark)");
 var words=DICTIONARY;
 function translate(key){return root.lang==="ru"&&Object.prototype.hasOwnProperty.call(words,key)?words[key]:key;}
 window.bridgeTranslate=translate;
 // Native meter pairs visualize only two verified nonnegative duration values.
 // Missing values are textual, never converted to zero. Each pair has its own scale.
 window.bridgeAppendDurationPair=function(parent,before,after){
   var valid=n=>Number.isSafeInteger(n)&&n>=0;
   var box=document.createElement("div");box.className="comparison-duration";
   var heading=document.createElement("p");heading.className="small";window.bridgeSetUiText(heading,"Observed duration (ms)");box.appendChild(heading);
   var known=valid(before)&&valid(after),max=known?Math.max(1,before,after):null;
   for(const entry of [["Baseline run",before],["Current run",after]]){
     const key=entry[0],value=entry[1];var label=document.createElement("p");label.className="meta";
     window.bridgeSetUiFormat(label,tr=>tr(key)+": "+(valid(value)?String(value):tr("Not available")));
     box.appendChild(label);
     if(known){var meter=document.createElement("meter");meter.min=0;meter.max=max;meter.value=value;meter.setAttribute("aria-hidden","true");box.appendChild(meter);}
   }
   if(known){var note=document.createElement("p");note.className="small";window.bridgeSetUiFormat(note,tr=>tr("Pair-relative scale")+": 0–"+max+" ms");box.appendChild(note);}
   parent.appendChild(box);
 };
 var formats=new WeakMap();
 window.bridgeSetUiText=function(node,key){formats.delete(node);delete node.dataset.uiFormat;node.dataset.uiText=key;node.textContent=translate(key);};
 window.bridgeSetUiFormat=function(node,render){delete node.dataset.uiText;node.dataset.uiFormat="1";formats.set(node,render);node.textContent=render(translate);};
 // Native fieldset names distinguish repeated project editors in assistive technology.
 // Only intentional user actions move focus; initial hydration never does.
 window.bridgeRefreshProjectRows=function(container){
   Array.from(container.children).forEach(function(box,index){
     var legend=box.querySelector(":scope > legend");
     if(!legend){legend=document.createElement("legend");box.prepend(legend);}
     window.bridgeSetUiFormat(legend,tr=>tr("Project number")+" "+(index+1));
   });
 };
 window.bridgeFocusProjectRow=function(box){
   if(box)box.querySelector("input")?.focus();
 };
 window.bridgeRemoveProjectRow=function(container,box,addButton){
   var neighbor=box.nextElementSibling||box.previousElementSibling;
   box.remove();window.bridgeRefreshProjectRows(container);
   // Prefer an adjacent control without opening the mobile keyboard.
   var target=neighbor&&container.children.length>1?neighbor.querySelector("button"):null;
   (target||addButton)?.focus();
 };
 function applyLanguage(){
   root.lang=language.value==="ru"?"ru":"en";
   document.querySelectorAll("[data-ui-text]").forEach(function(node){node.textContent=translate(node.dataset.uiText);});
   document.querySelectorAll("[data-ui-format]").forEach(function(node){var render=formats.get(node);if(render)node.textContent=render(translate);});
   ["placeholder","aria-label"].forEach(function(attr){
     document.querySelectorAll("[data-ui-"+attr+"]").forEach(function(node){node.setAttribute(attr,translate(node.getAttribute("data-ui-"+attr)));});
   });
 }
 function applyTheme(){var value=["auto","light","dark","angelus","daimon","necromantis"].includes(theme.value)?theme.value:"auto";root.dataset.theme=value==="auto"?(media.matches?"dark":"light"):value;}
 var systemLanguage=(navigator.language||"en").toLowerCase().startsWith("ru")?"ru":"en";
 language.value=systemLanguage;
 var languageKey="znect-ci-bridge.language";
 function readLanguage(){try{var value=window.localStorage.getItem(languageKey);language.value=["en","ru"].includes(value)?value:systemLanguage;}catch{}}
 readLanguage();
 language.addEventListener("change",function(){if(["en","ru"].includes(language.value)){try{window.localStorage.setItem(languageKey,language.value);}catch{}applyLanguage();}});
 var themeKey="znect-ci-bridge.theme";
 function readTheme(){try{var value=window.localStorage.getItem(themeKey);theme.value=["auto","light","dark","angelus","daimon","necromantis"].includes(value)?value:"auto";}catch{}}
 readTheme();
 theme.addEventListener("change",function(){if(["auto","light","dark","angelus","daimon","necromantis"].includes(theme.value)){try{window.localStorage.setItem(themeKey,theme.value);}catch{}applyTheme();}});
 if(window.addEventListener)window.addEventListener("storage",function(event){try{if(event.storageArea!==window.localStorage)return;}catch{return;}if(event.key===themeKey||event.key===null){readTheme();applyTheme();}if(event.key===languageKey||event.key===null){readLanguage();applyLanguage();}});
 if(media.addEventListener)media.addEventListener("change",applyTheme);
 // Native anchor semantics remain the fallback. Explicit keyboard/pointer
 // navigation opens a collapsed target and transfers focus without fetching data.
 document.querySelectorAll(".workspace-nav a[href^='#']").forEach(function(link){
   link.addEventListener("click",function(event){
     if(event.defaultPrevented||event.ctrlKey||event.metaKey||event.altKey||event.shiftKey)return;
     var href=link.getAttribute("href");
     if(!/^#[a-z][a-z0-9-]*$/.test(href||""))return;
     var target=document.getElementById(href.slice(1));
     if(!target||target.closest("[hidden]"))return;
     if(target.tagName==="DETAILS")target.open=true;
     var focus=target.tagName==="DETAILS"?target.querySelector("summary"):target;
     if(!focus)return;
     if(focus.tagName!=="SUMMARY"&&!focus.hasAttribute("tabindex"))focus.setAttribute("tabindex","-1");
     if(typeof focus.focus==="function"&&typeof target.scrollIntoView==="function"){event.preventDefault();focus.focus({preventScroll:true});target.scrollIntoView({block:"start"});}

   });
 });


 // Reflect existing authenticated catalog selections, never infer provider
 // connectivity or read a credential. Both providers can coexist independently.
 if(typeof MutationObserver==="function"){
  var scopePanel=document.getElementById("runs-panel")||document.getElementById("mcp-runs-panel"),ghaBrowser=document.getElementById("gha-browser");
  var preferences=document.querySelector(".ui-preferences");
  if(preferences&&(scopePanel||ghaBrowser)){
   var strip=document.createElement("section");strip.className="workspace-scope";strip.id="workspace-scope";strip.setAttribute("aria-labelledby","workspace-scope-title");
   var scopeTitle=document.createElement("strong");scopeTitle.id="workspace-scope-title";window.bridgeSetUiText(scopeTitle,"Selected connections");
   var scopeList=document.createElement("ul");scopeList.id="workspace-scope-list";scopeList.setAttribute("aria-live","polite");
   var scopeEmpty=document.createElement("p");scopeEmpty.id="workspace-scope-empty";window.bridgeSetUiText(scopeEmpty,"No project selected in a verified catalog.");
   var scopeNote=document.createElement("p");scopeNote.className="small";window.bridgeSetUiText(scopeNote,"Catalog access only; provider reads and external AI client are checked separately.");
   strip.append(scopeTitle,scopeList,scopeEmpty,scopeNote);preferences.after(strip);
   var mcpMode=scopePanel?.id==="mcp-runs-panel",projectSelect=document.getElementById(mcpMode?"mcp-project":"project"),connectionSelect=document.getElementById(mcpMode?"mcp-connection":"connection"),githubScope=document.getElementById("gha-scope");
   var previousScope="";
   function renderScope(){
    var rows=[];
    if(scopePanel&&!scopePanel.hidden&&projectSelect?.value&&connectionSelect?.value){
     var name=projectSelect.options[projectSelect.selectedIndex]?.textContent||projectSelect.value;
     // The existing admitted label fits project ID (63), separator (3), and name (160).
     rows.push("CircleCI · "+name.slice(0,226)+" · "+connectionSelect.value.slice(0,100));
    }
    if(ghaBrowser&&!ghaBrowser.hidden&&githubScope?.textContent)rows.push("GitHub Actions · "+githubScope.textContent.slice(0,300));
    var fingerprint=JSON.stringify(rows);
    if(fingerprint===previousScope)return;previousScope=fingerprint;
    scopeList.replaceChildren();
    rows.forEach(function(text){var row=document.createElement("li");row.textContent=text;scopeList.append(row);});
    scopeList.hidden=!rows.length;scopeEmpty.hidden=!!rows.length;scopeNote.hidden=!rows.length;
   }
   var scopeObserver=new MutationObserver(renderScope);
   for(var node of [scopePanel,ghaBrowser])if(node)scopeObserver.observe(node,{attributes:true,attributeFilter:["hidden"]});
   for(var node of [projectSelect,connectionSelect,githubScope])if(node){scopeObserver.observe(node,{childList:true,subtree:true,characterData:true});node.addEventListener("change",renderScope);}
   window.addEventListener("pagehide",function(){scopeList.replaceChildren();scopeList.hidden=true;scopeEmpty.hidden=false;scopeNote.hidden=true;previousScope="";});
   renderScope();
  }
 }
 // Local output tools only operate on the bounded, already-rendered text.
 // No regex from user input, no provider calls, no persistence, no HTML parsing.
 if(typeof MutationObserver==="function"){
  ["job-output","mcp-job-output","gha-output","export-preview","mcp-output"].forEach(function(id){
   var output=document.getElementById(id);
   if(!output||!output.parentElement)return;
   // Reviewed JSON already has its own explicit export/copy controls.
   // Add only local search to the two exact existing review panels.
   var reviewOnly=id==="export-preview"||id==="mcp-output",reviewOwner=reviewOnly?output.parentElement:null;
   if(reviewOnly&&reviewOwner.id!==(id==="export-preview"?"export-panel":"mcp-details-panel"))return;
   var outputObserver=null,reviewOwnerObserver=null;
   var box=document.createElement("div");box.className="output-tools";box.id=id+"-tools";box.hidden=true;
   var actions=document.createElement("div");actions.className="actions";
   var label=document.createElement("label"),caption=document.createElement("span"),input=document.createElement("input"),copy=reviewOnly?null:document.createElement("button");
   input.id=id+"-search";input.type="search";input.maxLength=160;input.autocomplete="off";input.spellcheck=false;label.htmlFor=input.id;
   window.bridgeSetUiText(caption,reviewOnly?"Search reviewed JSON":"Search displayed output");label.append(caption,input);
   if(copy){copy.id=id+"-copy";copy.type="button";window.bridgeSetUiText(copy,"Copy displayed output");actions.append(label,copy);}else actions.append(label);
   var note=document.createElement("p");note.className="small";window.bridgeSetUiText(note,reviewOnly?"Search only the displayed reviewed JSON, not the complete provider report.":"Search only the displayed excerpt, not the complete provider log.");
   var status=document.createElement("p");status.id=id+"-search-status";status.className="small";status.setAttribute("role","status");status.setAttribute("aria-live","polite");
   var copyStatus=reviewOnly?null:document.createElement("p");if(copyStatus){copyStatus.id=id+"-copy-status";copyStatus.className="small";copyStatus.hidden=true;copyStatus.setAttribute("role","status");copyStatus.setAttribute("aria-live","polite");}
   var results=document.createElement("pre");results.id=id+"-matches";results.tabIndex=0;results.hidden=true;
   // Native paging of the already displayed text only. Retain no raw log or full match list.
   var searchPages=document.createElement("div");searchPages.className="actions";searchPages.id=id+"-search-pages";searchPages.hidden=true;
   var searchPrev=document.createElement("button"),searchNext=document.createElement("button"),searchRange=document.createElement("p");
   searchPrev.id=id+"-search-prev";searchPrev.type="button";searchPrev.disabled=true;searchPrev.setAttribute("aria-controls",results.id);window.bridgeSetUiText(searchPrev,"Previous search matches");
   searchNext.id=id+"-search-next";searchNext.type="button";searchNext.disabled=true;searchNext.setAttribute("aria-controls",results.id);window.bridgeSetUiText(searchNext,"Next search matches");
   searchRange.id=id+"-search-range";searchRange.className="small";searchRange.setAttribute("role","status");searchRange.setAttribute("aria-live","polite");
   searchPages.append(searchPrev,searchRange,searchNext);
   var linePanel=null,lineInput=null,lineShow=null,lineStatus=null,lineResult=null,matchPanel=null,matchSelect=null,matchShow=null;
   if(id==="job-output"){
    linePanel=document.createElement("details");linePanel.id=id+"-line-navigation";
    var lineSummary=document.createElement("summary");lineSummary.id=id+"-line-summary";window.bridgeSetUiText(lineSummary,"Inspect displayed line");
    var lineActions=document.createElement("div");lineActions.className="actions";
    var lineLabel=document.createElement("label"),lineCaption=document.createElement("span");
    window.bridgeSetUiText(lineCaption,"Displayed line number");lineInput=document.createElement("input");
    lineInput.id=id+"-line-number";lineInput.type="text";lineInput.inputMode="numeric";lineInput.maxLength=6;lineInput.autocomplete="off";lineInput.spellcheck=false;
    lineLabel.htmlFor=lineInput.id;lineLabel.append(lineCaption,lineInput);
    lineShow=document.createElement("button");lineShow.id=id+"-line-show";lineShow.type="button";window.bridgeSetUiText(lineShow,"Show line context");
    lineActions.append(lineLabel,lineShow);
    var lineNote=document.createElement("p");lineNote.id=id+"-line-note";lineNote.className="small";window.bridgeSetUiText(lineNote,"Line numbers refer to displayed text only, not original provider coordinates. Long lines are shortened.");
    lineStatus=document.createElement("p");lineStatus.id=id+"-line-status";lineStatus.className="small";lineStatus.setAttribute("role","status");lineStatus.setAttribute("aria-live","polite");
    lineResult=document.createElement("pre");lineResult.id=id+"-line-window";lineResult.tabIndex=0;lineResult.hidden=true;
    linePanel.append(lineSummary,lineActions,lineNote,lineStatus,lineResult);
    matchPanel=document.createElement("div");matchPanel.id=id+"-matching-line-controls";matchPanel.className="actions";matchPanel.hidden=true;
    var matchLabel=document.createElement("label");matchSelect=document.createElement("select");matchSelect.id=id+"-matching-line-select";matchSelect.disabled=true;matchLabel.htmlFor=matchSelect.id;window.bridgeSetUiText(matchLabel,"Matching line on this page");
    matchShow=document.createElement("button");matchShow.id=id+"-matching-line-show";matchShow.type="button";matchShow.disabled=true;matchShow.setAttribute("aria-controls",lineResult.id);window.bridgeSetUiText(matchShow,"Show line context");
    matchPanel.append(matchLabel,matchSelect,matchShow);
   }
   if(reviewOnly)box.append(actions,note,status,searchPages,results);else box.append(actions,copyStatus,note,status,searchPages,results);if(matchPanel)box.appendChild(matchPanel);if(linePanel)box.appendChild(linePanel);output.before(box);
   var generation=0,searchPageState=null,matchLineState=null,copySequence=0;
   function clearStatus(){status.textContent="";delete status.dataset.uiText;delete status.dataset.uiFormat;formats.delete(status);}
   function clearCopyStatus(){if(!copyStatus)return;copyStatus.hidden=true;copyStatus.textContent="";delete copyStatus.dataset.uiText;delete copyStatus.dataset.uiFormat;formats.delete(copyStatus);}
   function canCopy(){
    var report=id==="gha-output"?document.getElementById("gha-analysis"):null;
    return !!output.textContent&&!output.closest("[hidden]")&&(!report||report.hidden);
   }
   function clearMatchedLineSelection(){
    matchLineState=null;if(!matchPanel)return;
    matchPanel.hidden=true;matchSelect.disabled=true;matchShow.disabled=true;matchSelect.replaceChildren();matchSelect.value="";
   }
   function setMatchedLineSelection(view,offset,q){
    if(!matchPanel||!view.lineNumbers.length)return;
    matchLineState={generation:generation,query:q,offset:offset,count:view.count,lines:view.lineNumbers.slice()};
    var prompt=document.createElement("option");prompt.value="";window.bridgeSetUiText(prompt,"Choose a matching line");matchSelect.appendChild(prompt);
    for(const number of matchLineState.lines){var option=document.createElement("option");option.value=String(number);option.textContent=String(number);matchSelect.appendChild(option);}
    matchSelect.value="";matchSelect.disabled=false;matchPanel.hidden=false;
   }
   function validMatchSelection(){
    var prior=matchLineState;return !!prior&&!matchPanel.hidden&&!results.hidden&&prior.generation===generation&&input.value.slice(0,160).toLowerCase()===prior.query&&canCopy()&&/^[1-9]\d{0,5}$/.test(matchSelect.value)&&prior.lines.includes(Number(matchSelect.value));
   }
   function showMatchingLineContext(){
    if(!validMatchSelection()){clearMatchedLineSelection();return;}
    var prior=matchLineState,value=output.textContent||"";
    if(value.length>600000){clearMatchedLineSelection();return;}
    // Confirm the current visible page again before using a line coordinate. No original-log position or new read.
    var view=displayedOutputMatches(value,prior.query,prior.offset);
    if(view.count!==prior.count||view.lineNumbers.length!==prior.lines.length||view.lineNumbers.some((n,i)=>n!==prior.lines[i])||view.matches.join("\n")!==results.textContent){clearMatchedLineSelection();return;}
    // Reuse the exact locally verified match excerpt for this selected row.
    // The ordinary manual line window and all neighboring lines stay unchanged.
    var selectedIndex=view.lineNumbers.indexOf(Number(matchSelect.value));
    if(selectedIndex<0){clearMatchedLineSelection();return;}
    lineInput.value=matchSelect.value;linePanel.open=true;
    showLineWindow(view.matches[selectedIndex].slice(matchSelect.value.length+2),prior.query);
   }
   function resetSearchPaging(){
    clearMatchedLineSelection();searchPageState=null;searchPages.hidden=true;searchPrev.disabled=true;searchNext.disabled=true;
    searchRange.textContent="";delete searchRange.dataset.uiText;delete searchRange.dataset.uiFormat;formats.delete(searchRange);
   }
   function setSearchPaging(count,offset,q,view){
    resetSearchPaging();
    if(!canCopy())return;
    if(view)setMatchedLineSelection(view,offset,q);
    if(count<=100)return;
    searchPageState={generation:generation,query:q,count:count,offset:offset};
    searchPages.hidden=false;searchPrev.disabled=offset===0;searchNext.disabled=offset+100>=count;
    var first=offset+1,last=Math.min(offset+100,count);
    window.bridgeSetUiFormat(searchRange,tr=>tr("Matching line range")+": "+first+"–"+last+" / "+count);
   }
   // Separate local line context, never a provider coordinate or a new read.
   function clearLinePreview(resetInput){
    if(!linePanel)return;
    if(resetInput)lineInput.value="";
    lineResult.textContent="";lineResult.hidden=true;
    lineStatus.textContent="";delete lineStatus.dataset.uiText;delete lineStatus.dataset.uiFormat;formats.delete(lineStatus);
   }
   function displayedOutputLineWindow(value,raw,matchedExcerpt,matchQuery){
    if(value.length>600000)return {kind:"too-large"};
    var number=raw.trim();
    if(!/^[1-9]\d{0,5}$/.test(number))return {kind:"invalid"};
    var lines=value.split("\n"),target=Number(number),total=lines.length;
    if(target>total)return {kind:"range",total:total};
    var first=Math.max(1,target-5),last=Math.min(total,target+5),parts=[];
    for(var n=first;n<=last;n++){
     var line=lines[n-1],end=line.length,shortened=end>600;
     if(shortened){
      end=599; // reserve a unit for the visible truncation mark
      if(line.charCodeAt(end-1)>=0xD800&&line.charCodeAt(end-1)<=0xDBFF&&line.charCodeAt(end)>=0xDC00&&line.charCodeAt(end)<=0xDFFF)end--;
     }
     var prefix=line.slice(0,end),excerpt=prefix+(shortened?"…":"");
     // If the manual prefix would erase the selected search match, keep the
     // already displayed match-centered excerpt, not another raw-text window.
     if(n===target&&shortened&&typeof matchedExcerpt==="string"&&typeof matchQuery==="string"&&matchQuery&&!prefix.toLowerCase().includes(matchQuery))excerpt=matchedExcerpt;
     parts.push((n===target?"> ":"  ")+n+": "+excerpt);
    }
    return {kind:"window",first:first,last:last,target:target,total:total,text:parts.join("\n")};
   }
   function showLineWindow(matchedExcerpt,matchQuery){
    clearLinePreview(false);
    var value=output.textContent||"";
    if(!value||output.closest("[hidden]"))return;
    var view=displayedOutputLineWindow(value,lineInput.value,matchedExcerpt,matchQuery);
    if(view.kind==="too-large"){window.bridgeSetUiText(lineStatus,"Displayed output is too large for local line navigation.");return;}
    if(view.kind==="invalid"){window.bridgeSetUiText(lineStatus,"Enter a positive whole displayed line number.");return;}
    var total=view.total;
    if(view.kind==="range"){window.bridgeSetUiFormat(lineStatus,tr=>tr("Displayed line number out of range.")+" · "+tr("Displayed lines")+": "+total);return;}
    var first=view.first,last=view.last,target=view.target;
    lineResult.textContent=view.text;lineResult.hidden=false;
    window.bridgeSetUiFormat(lineStatus,tr=>tr("Displayed lines")+": "+first+"–"+last+" / "+total+" · "+tr("Selected displayed line")+": "+target);
   }
   function refresh(){
    generation++;input.value="";results.textContent="";results.hidden=true;clearStatus();clearCopyStatus();resetSearchPaging();clearLinePreview(true);
    if(reviewOnly)box.hidden=!canCopy();else{box.hidden=!output.textContent;copy.hidden=id==="gha-output"&&!canCopy();copy.disabled=!canCopy();}
   }
   function pendingReviewChange(){
    if(!reviewOnly)return false;
    // Do not navigate an old page after replacement or hide, even if a
    // pending observer callback has not yet been delivered.
    var changed=outputObserver&&outputObserver.takeRecords().length>0;
    var visibilityChanged=reviewOwnerObserver&&reviewOwnerObserver.takeRecords().length>0;
    if(changed||visibilityChanged){refresh();return true;}return false;
   }
   // The matching coordinate belongs to the whole lowercased line, not its source.
   // Unicode lowercasing can expand a glyph (for example U+0130); contextual
   // lowercase such as final sigma still uses the whole-line match above.
   function displayedOutputMatchExcerpt(line,folded,at,queryLength){
    var matchStart=at,matchEnd=at+queryLength;
    if(folded.length!==line.length){
     var sourceAt=0,foldedAt=0,wantedEnd=matchEnd,foundStart=false;
     for(var character of line){
      var nextFolded=foldedAt+character.toLowerCase().length,nextSource=sourceAt+character.length;
      if(!foundStart&&at<nextFolded){matchStart=sourceAt;foundStart=true;}
      if(wantedEnd<=nextFolded){matchEnd=nextSource;break;}
      sourceAt=nextSource;foldedAt=nextFolded;
     }
    }
    var start=Math.max(0,matchStart-300),end=Math.min(line.length,Math.max(matchEnd+300,start+600));
    function splitsPair(index){
     return index>0&&index<line.length&&line.charCodeAt(index-1)>=0xD800&&line.charCodeAt(index-1)<=0xDBFF&&line.charCodeAt(index)>=0xDC00&&line.charCodeAt(index)<=0xDFFF;
    }
    if(splitsPair(start))start--;
    if(splitsPair(end))end++;
    return (start?"…":"")+line.slice(start,end)+(end<line.length?"…":"");
   }
   function displayedOutputMatches(value,q,offset){
    var lines=value.split("\n"),count=0,matches=[],lineNumbers=[];
    for(var i=0;i<lines.length;i++){
     var line=lines[i],folded=line.toLowerCase(),at=folded.indexOf(q);if(at<0)continue;
     if(count>=offset&&matches.length<100){
      matches.push(String(i+1)+": "+displayedOutputMatchExcerpt(line,folded,at,q.length));lineNumbers.push(i+1);
     }
     count++;
    }
    return {count:count,matches:matches,lineNumbers:lineNumbers};
   }
   function renderSearchPage(view,offset){
    var count=view.count,matches=view.matches;
    results.textContent=matches.join("\n");results.hidden=matches.length===0;
    window.bridgeSetUiFormat(status,function(tr){
     return tr("Matching lines")+": "+count+(offset>0?" · "+tr("Showing matches")+": "+(offset+1)+"–"+(offset+matches.length):count>matches.length?" · "+tr("Showing first matches")+": "+matches.length:"");
    });
   }
   function search(){
    resetSearchPaging();clearStatus();results.textContent="";results.hidden=true;
    var q=input.value.slice(0,160).toLowerCase(),value=output.textContent||"";
    if(!q||!value||output.closest("[hidden]"))return;
    if(value.length>600000){window.bridgeSetUiText(status,"Displayed output is too large for local search.");return;}
    var view=displayedOutputMatches(value,q,0);
    renderSearchPage(view,0);setSearchPaging(view.count,0,q,view);
   }
   function selectSearchPage(direction){
    var prior=searchPageState;if(!prior)return;
    var q=input.value.slice(0,160).toLowerCase(),value=output.textContent||"";
    if(prior.generation!==generation||q!==prior.query||!canCopy()||value.length>600000){
     resetSearchPaging();clearStatus();results.textContent="";results.hidden=true;return;
    }
    var offset=prior.offset+direction*100;
    if(offset<0||offset>=prior.count)return;
    var view=displayedOutputMatches(value,q,offset);
    if(view.count!==prior.count||!view.matches.length){
     resetSearchPaging();clearStatus();results.textContent="";results.hidden=true;return;
    }
    renderSearchPage(view,offset);setSearchPaging(view.count,offset,q,view);
   }
   input.addEventListener("input",search);
   if(reviewOnly){
    // Keep the existing calculation itself unchanged; only the additional
    // review controls use the review-specific lifecycle guard.
    input.removeEventListener("input",search);
    input.addEventListener("input",function(){if(pendingReviewChange()||box.hidden)return;search();});
   }
   searchPrev.addEventListener("click",function(){if(reviewOnly&&(pendingReviewChange()||box.hidden))return;selectSearchPage(-1);});
   searchNext.addEventListener("click",function(){if(reviewOnly&&(pendingReviewChange()||box.hidden))return;selectSearchPage(1);});
   if(linePanel){
    lineInput.addEventListener("input",function(){clearLinePreview(false);});
    lineShow.addEventListener("click",showLineWindow);
    matchSelect.addEventListener("change",function(){matchShow.disabled=!validMatchSelection();});
    matchShow.addEventListener("click",showMatchingLineContext);
    var lineOwner=output.closest("#job-panel");
    if(lineOwner)new MutationObserver(function(){if(lineOwner.hidden||output.closest("[hidden]")){clearLinePreview(true);clearMatchedLineSelection();}}).observe(lineOwner,{attributes:true,attributeFilter:["hidden"]});
   }
   if(copy)copy.addEventListener("click",async function(){
    if(!canCopy())return;
    var value=output.textContent,n=generation,attempt=++copySequence;clearCopyStatus();
    // The existing copy action has its own receipt; an asynchronous completion must not replace a newer search or copy feedback.
    function finishCopy(key){if(n===generation&&attempt===copySequence&&output.textContent===value&&canCopy()){window.bridgeSetUiText(copyStatus,key);copyStatus.hidden=false;}}
    try{await navigator.clipboard.writeText(value);finishCopy("Displayed output copied. Nothing has been sent to an AI.");}
    catch{finishCopy("Clipboard access is unavailable in this browser.");}
   });
   outputObserver=new MutationObserver(refresh);outputObserver.observe(output,{childList:true,characterData:true,subtree:true,attributes:true,attributeFilter:["hidden"]});
   if(reviewOnly){reviewOwnerObserver=new MutationObserver(refresh);reviewOwnerObserver.observe(reviewOwner,{attributes:true,attributeFilter:["hidden"]});}
   window.addEventListener("pagehide",function(){generation++;input.value="";results.textContent="";results.hidden=true;clearStatus();clearCopyStatus();resetSearchPaging();clearLinePreview(true);box.hidden=true;});
   refresh();
  });
 }
 applyLanguage();applyTheme();
})();
`;
export const UI_PREFERENCES_SCRIPT=browser.replace("DICTIONARY",JSON.stringify(UI_TRANSLATIONS));

// UI-only interpretation of fixed, verified observation codes. Never display provider error text.
// The same on-demand status UI is enabled only on the private Worker pages.
export const PRIVATE_SECURITY_STATUS_PANEL="<details class=\"panel\" id=\"private-security\" data-enabled=\"false\" hidden><summary>Private connection security</summary><p>Check the current credential without requesting CI logs or project data.</p><button id=\"private-security-check\" type=\"button\">Check Bridge authorization</button><p id=\"private-security-message\" role=\"status\" aria-live=\"polite\">Security status not checked</p><p id=\"private-security-result\" hidden></p><p class=\"small\">Static access keys are rotated by the server administrator. Remembered device access is managed separately.</p></details>";
export function enablePrivateSecurityStatus(html:string):string{return html.replace('id="private-security" data-enabled="false" hidden','id="private-security" data-enabled="true"');}
export const PRIVATE_SECURITY_STATUS_HELPER=String.raw`
function mountPrivateSecurityStatus(mode,context,read){
 const get=id=>document.getElementById(id),root=get("private-security");
 if(root?.dataset?.enabled!=="true")return {reset:()=>{}};
 const button=get("private-security-check"),message=get("private-security-message"),result=get("private-security-result");
 let generation=0,controller=null;
 const say=(node,key)=>window.bridgeSetUiText?window.bridgeSetUiText(node,key):node.textContent=key;
 function reset(){
  generation++;if(controller)controller.abort();controller=null;button.disabled=false;
  result.hidden=true;result.textContent="";say(message,"Security status not checked");
 }
 function same(s,n){const current=context();return n===generation&&!!current&&s.key===current.key&&s.session===current.session&&s.generation===current.generation;}
 button.addEventListener("click",async()=>{
  reset();const s=context();if(!s||!s.session&&!s.key){say(message,"No current Bridge credential to check.");return;}
  const n=generation,c=controller=new AbortController();button.disabled=true;say(message,"Checking security status…");
  const timer=setTimeout(()=>c.abort(),15000);
  try{
   const info=await read(s,c.signal);
   if(!same(s,n)||c.signal.aborted)return;
   if(!info||info.service!=="znect-ci-bridge"||info.active_mode!==mode||info.permissions!=="read-only"||info.client_authentication!=="verified_for_this_request"||info.provider_connectivity!=="not_checked"||info.ai_client_connection!=="not_checked")throw Error("identity");
   if(mode==="standard"&&info.transport!=="worker-rest"||mode==="mcp"&&!["bearer-https","oauth-https"].includes(info.transport))throw Error("transport");
   result.hidden=false;say(result,"Provider and external AI client not checked.");say(message,"Bridge authorization verified for this request.");
  }catch{if(same(s,n))say(message,c.signal.aborted?"Bridge authorization check timed out.":"Bridge authorization not verified.");}
  finally{clearTimeout(timer);if(n===generation){controller=null;button.disabled=false;if(c.signal.aborted&&same(s,n))say(message,"Bridge authorization check timed out.");}}
 });
 root.hidden=false;return {reset};
}`;
export const PIPELINE_OBSERVATION_HELPER=String.raw`
function pipelineObservation(value){
  if(!value||typeof value!=="object")return null;
  var key,kind="error";
  switch(value.status){
    case "config_error_observed":key="CircleCI reported a configuration error. Exact cause is not available.";break;
    case "pipeline_error_observed":key="CircleCI reported a pipeline error. Exact cause is not available.";break;
    case "no_errors_reported":key="CircleCI returned no pipeline errors in the observed metadata.";kind="meta";break;
    case "metadata_missing":case "metadata_invalid":case "identity_mismatch":case "unavailable":case "rate_limited":
      return {key:"Pipeline error metadata could not be verified.",kind:"meta",count:null};
    default:return null;
  }
  var count=Number.isSafeInteger(value.error_count)&&value.error_count>=0?value.error_count:null;
  return {key:key,kind:kind,count:count};
}
`;

export const PROJECT_CENTER_HELPER=String.raw`

// Existing admitted project identity first, so bounded display labels keep it.
function projectIdentityLabel(id,name){
 return typeof id==="string"&&id?(typeof name==="string"&&name&&name!==id?id+" · "+name:id):typeof name==="string"?name:"";
}
function centerRows(projects,includeGithub=false){
 var rows=[],seen=new Set();
 for(var p of projects){
  if(!p||typeof p.id!=="string"||typeof p.name!=="string"||!Array.isArray(p.connections))continue;
  for(var c of p.connections){
   if(!c||typeof c.id!=="string"||!(c.provider==="circleci"||includeGithub&&c.provider==="github-actions"))continue;
   var key=JSON.stringify([p.id,c.id,c.provider]);if(seen.has(key))continue;seen.add(key);
   rows.push({key:key,project:p.id,name:p.name,connection:c.id,provider:c.provider});
  }
 }
 return rows;
}
function centerHistory(data,row){
 if(!data||data.history_version!==1||data.source!=="circleci_verified_run_window"||data.project_id!==row.project||data.connection_id!==row.connection||data.provider!==row.provider||data.read_only!==true||data.history_complete!==false||data.requested_limit!==5||!Array.isArray(data.runs)||data.runs.length>5||data.observed_runs!==data.runs.length)throw Error("Invalid run history response.");
 var ids=new Set(),runs=[];
 for(var r of data.runs){
  if(!r||!validJobId(r.run_id)||ids.has(r.run_id.toLowerCase())||typeof r.status!=="string"||r.status.length>40)throw Error("Invalid run history response.");
  ids.add(r.run_id.toLowerCase());
  var time=typeof r.created_at==="string"?Date.parse(r.created_at):NaN;
  runs.push({id:r.run_id.toLowerCase(),status:r.status,phase:["queued","started","ended"].includes(r.phase)?r.phase:null,at:Number.isFinite(time)?time:null,branch:typeof r.branch==="string"&&r.branch.length>0&&r.branch.length<=256&&!r.branch.includes("[REDACTED")?r.branch:null});
 }
 var dated=runs.filter(function(r){return r.at!==null;}).sort(function(a,b){return b.at-a.at;});
 var latest=dated.length&&!(dated.length>1&&dated[0].at===dated[1].at)?dated[0]:null;
 var group=!latest?(dated.length?"tied":"undated"):latest.phase==="ended"&&latest.status==="success"?"success":latest.phase==="ended"&&["failed","failure"].includes(latest.status)?"failed":"other";
 return {group:group,latest:latest,runs:runs,observed:runs.length};
}
`;

export const RUN_ANALYSIS_HELPER=String.raw`
function analysisIdentity(d,p,c,id){
 return d&&d.service==="znect-ci-bridge"&&d.diagnostic_report_version===1&&d.report_format==="compact-v1"&&d.delivery==="full"&&d.read_only===true&&d.data_trust==="untrusted_ci_output"&&d.project?.id===p&&d.project.provider==="circleci"&&d.connection?.id===c&&d.connection.provider==="circleci"&&d.run?.id===id&&d.run.projectId===p&&d.response_truncated!==true;
}
function analysisNatural(n){return Number.isSafeInteger(n)&&n>=0;}
function analysisFingerprint(v){return typeof v==="string"&&v.length<=160&&/^cibridge-rules-v1:[a-z0-9-]+:[a-z0-9_]+$/.test(v);}
function analysisEvidence(e,id){return e&&e.run_id===id&&validJobId(e.job_id)&&analysisNatural(e.step_num)&&(e.execution===undefined||analysisNatural(e.execution))&&["stdout","stderr"].includes(e.stream)&&analysisNatural(e.line_start)&&e.line_start>=1&&analysisNatural(e.line_end)&&e.line_end>=e.line_start&&e.line_end<=2000;}
function decodeRunAnalysis(d,p,c,id){
 if(!analysisIdentity(d,p,c,id))throw Error("Analysis unavailable or invalid.");
 var a=d.intelligent_diagnostics;
 if(!a||a.status!=="available"||a.analysis_version!==1||a.scope!=="observed_failed_step_log_excerpts_only"||a.fingerprint_scope!=="normalized_rule_signature"||a.evidence_reference_scope!=="this_report_only"||a.root_cause_status!=="unconfirmed"||typeof a.coverage?.incomplete!=="boolean"||!Array.isArray(a.findings)||a.findings.length>32||!Array.isArray(a.evidence)||a.evidence.length>280||!a.evidence.every(e=>analysisEvidence(e,id)))throw Error("Analysis unavailable or invalid.");
 var seen=new Set(),findings=[];
 for(var f of a.findings){
  if(!f||!analysisFingerprint(f.fingerprint)||seen.has(f.fingerprint)||!analysisNatural(f.occurrences)||f.occurrences===0||!["moderate","high"].includes(f.confidence)||f.hypothesis!=="possible_cause"||f.observation!=="pattern_match"||typeof f.recommendation!=="string"||f.recommendation.length>256||!Array.isArray(f.evidence_ids)||f.evidence_ids.length<1||f.evidence_ids.length>8||f.evidence_ids.length>f.occurrences||new Set(f.evidence_ids).size!==f.evidence_ids.length||!f.evidence_ids.every(i=>analysisNatural(i)&&i<a.evidence.length))throw Error("Analysis unavailable or invalid.");
  seen.add(f.fingerprint);findings.push({fingerprint:f.fingerprint,occurrences:f.occurrences,confidence:f.confidence,recommendation:f.recommendation,evidence:f.evidence_ids.map(i=>a.evidence[i])});
 }
 return {findings:findings,incomplete:a.coverage.incomplete||d.completeness?.incomplete!==false};
}
function comparisonEvidence(items,id,count){
 if(!Array.isArray(items)||items.length>8||items.length>(count===null?0:count)||count!==null&&count>0&&!items.length||!items.every(e=>analysisEvidence(e,id)))throw Error("Analysis unavailable or invalid.");
 var seen=new Set();
 return items.map(e=>{var key=JSON.stringify([e.job_id,e.step_num,e.execution??null,e.stream,e.line_start,e.line_end]);if(seen.has(key))throw Error("Analysis unavailable or invalid.");seen.add(key);return {run_id:id,job_id:e.job_id,step_num:e.step_num,...(e.execution===undefined?{}:{execution:e.execution}),stream:e.stream,line_start:e.line_start,line_end:e.line_end};});
}
function decodeRunComparison(d,p,c,baseline,current){
 if(!d||d.comparison_version!==1||d.baseline_run_id!==baseline||d.current_run_id!==current||baseline===current||d.scope?.project_id!==p||d.scope.connection_id!==c||d.scope.provider!=="circleci"||d.read_only!==true||d.data_trust!=="untrusted_ci_output"||d.response_truncated===true||d.resolution_verified!==false||typeof d.incomplete!=="boolean"||typeof d.compatible!=="boolean"||typeof d.diagnostics_incomplete!=="boolean"||!["same","different","unknown"].includes(d.branch_relation)||!Array.isArray(d.findings)||d.findings.length>64)throw Error("Analysis unavailable or invalid.");
 var seen=new Set(),findings=[];
 for(var f of d.findings){
  if(!f||!analysisFingerprint(f.fingerprint)||seen.has(f.fingerprint)||!["repeated","newly_observed","not_observed","baseline_unknown","current_unknown","unknown"].includes(f.status)||(!d.compatible&&f.status!=="unknown")||![f.baseline_occurrences,f.current_occurrences].every(n=>n===null||analysisNatural(n)))throw Error("Analysis unavailable or invalid.");
  seen.add(f.fingerprint);findings.push({fingerprint:f.fingerprint,status:f.status,before:f.baseline_occurrences,after:f.current_occurrences,baselineEvidence:comparisonEvidence(f.baseline_evidence,baseline,f.baseline_occurrences),currentEvidence:comparisonEvidence(f.current_evidence,current,f.current_occurrences)});
 }
 var m=d.job_comparison;
 if(!m||m.attempt_identity_verified!==false||m.execution_equivalence_verified!==false||m.duration_unit!=="ms"||m.test_counts_are_observed_records_not_suite_totals!==true||!Array.isArray(m.pairs)||m.pairs.length>200||typeof m.incomplete!=="boolean"||(d.branch_relation!=="same"&&m.pairs.length))throw Error("Analysis unavailable or invalid.");
 var pairs=[],oldJobs=new Set(),newJobs=new Set();
 var testCounts=x=>x&&["total","passed","failed","skipped","unknown"].every(k=>analysisNatural(x[k])&&x[k]<=10000)&&
  x.total>0&&x.total===x.passed+x.failed+x.skipped+x.unknown;
 for(var x of m.pairs){
  if(!x||typeof x.workflow_name!=="string"||x.workflow_name.length>256||typeof x.job_name!=="string"||x.job_name.length>256||!validJobId(x.baseline_job_id)||!validJobId(x.current_job_id)||!(x.delta_duration_ms===null||Number.isSafeInteger(x.delta_duration_ms)))throw Error("Analysis unavailable or invalid.");
  var oldId=x.baseline_job_id.toLowerCase(),newId=x.current_job_id.toLowerCase();
  if(oldJobs.has(oldId)||newJobs.has(newId))throw Error("Analysis unavailable or invalid.");
  oldJobs.add(oldId);newJobs.add(newId);
  if(![x.baseline_duration_ms,x.current_duration_ms].every(n=>n===null||analysisNatural(n))||x.delta_duration_ms!==(x.baseline_duration_ms===null||x.current_duration_ms===null?null:x.current_duration_ms-x.baseline_duration_ms))throw Error("Analysis unavailable or invalid.");
  var observations=x.observed_test_records,delta=null;
  if(observations!==null){
   if(!observations||!testCounts(observations.baseline)||!testCounts(observations.current)||
      observations.delta_failed!==observations.current.failed-observations.baseline.failed||
      observations.delta_total!==observations.current.total-observations.baseline.total)throw Error("Analysis unavailable or invalid.");
   delta=observations.delta_failed;
  }
  pairs.push({workflow:x.workflow_name,job:x.job_name,duration:x.delta_duration_ms,beforeDuration:x.baseline_duration_ms,afterDuration:x.current_duration_ms,failed:delta,observedTests:observations===null?null:{baselineTotal:observations.baseline.total,baselineFailed:observations.baseline.failed,currentTotal:observations.current.total,currentFailed:observations.current.failed,deltaTotal:observations.delta_total}});
 }
 return {findings:findings,pairs:pairs,incomplete:d.incomplete||d.diagnostics_incomplete||m.incomplete||!d.compatible,branch:d.branch_relation};
}
`;
