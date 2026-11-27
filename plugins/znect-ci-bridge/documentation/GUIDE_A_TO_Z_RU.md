# Znect CI Bridge 0.1.0 — от А до Я
Руководство для самостоятельного использования. Кандидат некоммерческой беты; окончательная публикация зависит от приёмки. Не требуются Znect Build, его репозитории или токены. Все ExampleOrg и example.invalid — условные примеры. Используйте свои данные. Никогда не передавайте секреты в чат или Git.
## А — Архитектура
Ваши репозитории → CircleCI → ваш CI Bridge → браузер / JSON / совместимый MCP-клиент. Опционально планировщик Worker → ваш приватный GitHub-репозиторий отчётов. Bridge только читает CircleCI, не запускает сборки и не исправляет код сам. Отдельный агент может использовать диагностику. Один Worker обслуживает несколько проектов одной доверенной команды; для взаимно недоверяющих команд нужны разные экземпляры и токены.
## Б — Быстрый выбор режима
Standard: Cloudflare Worker, веб-панель, REST, JSON. Рекомендуется начать с него. MCP: отдельный Node.js сервер, STDIO/локальный HTTP, внешний OAuth HTTPS требует отдельной приёмки. Combined: обе браузерные панели в одном Worker с разными токенами. Не обязательно разворачивать несколько Worker. В исходном пакете Standard и MCP раздельны; combined разворачивается из полного исходного каталога репозитория.
## В — Входные условия
GitHub, CircleCI Cloud, Cloudflare (для Standard/combined), свои репозитории и полномочия на их чтение. Для локальной проверки или MCP: Node.js >=22.12, Git, npm. С телефона можно пользоваться браузером и Workers Builds; ПК не обязателен. Проверьте лимиты и тарифы. ZBL-1.0 разрешает некоммерческую бету; коммерческие сценарии требуют письменного разрешения.
## Г — GitHub: получение исходников
Официальная страница https://github.com/Znect-god/znect-all-plugins/tree/ci-bridge/plugins/znect-ci-bridge . Используйте разрешённый проверенный пакет; временный артефакт Actions не равен релизу. Для отдельного Standard-репозитория перенесите содержимое standard/ в корень своей разрешённой приватной копии; для combined используйте plugins/znect-ci-bridge/ из проверенного checkout. Сохраните LICENSE.md, THIRD_PARTY_NOTICES.md, COPYRIGHT.md и остальные уведомления, не копируйте logs/, исторические служебные документы, .git, node_modules или секреты. Не публикуйте копию без разрешения. Если копирование не разрешено, используйте только разрешённый способ установки из официального источника.
## Д — Два проекта в CircleCI
В https://app.circleci.com/ подключите оба собственных репозитория через Projects и убедитесь, что у них существуют pipelines и workflows. Bridge не создаёт их. Скопируйте фактический project slug в Project Settings. Для GitHub OAuth это может быть gh/owner/repo; GitHub App часто использует circleci/<org-id>/<project-id>. Не придумывайте UUID. https://circleci.com/docs/guides/getting-started/getting-started/
## Е — Единый реестр
Text ZNECT_PROJECT_REGISTRY. Замените условные имена и slug на реальные:
```json
{"version":1,"projects":[{"id":"mobile-app","name":"Моё приложение","repositories":[{"fullName":"ExampleOrg/Mobile"}],"components":[],"connections":[{"id":"mobile-ci","provider":"circleci","projectSlug":"gh/ExampleOrg/Mobile"}]},{"id":"web-service","name":"Мой сервис","repositories":[{"fullName":"ExampleOrg/Web"}],"components":[],"connections":[{"id":"web-ci","provider":"circleci","projectSlug":"gh/ExampleOrg/Web"}]}]}
```
ID и connection ID уникальны во всём реестре. Не повторяйте slug. При нескольких connections явно выбирайте connection_id. Центральный CI регистрируется один раз; логические продукты выбираются отдельными Relay-маршрутами по веткам. PROJECT_REGISTRY.md, REPOSITORY_TOPOLOGY.md.
## Ё — Ёмкость
До 200 проектов и 200 маршрутов в пределах отдельных JSON по 64 KiB. Для больших конфигураций ZNECT_PROJECT_REGISTRY=@parts:N и ZNECT_PROJECT_REGISTRY_PART_01 ... PART_NN (N=1..16), каждый <=4096 байт UTF-8. Аналогично ZNECT_RELAY_POLICY. Сохраняйте границы Unicode, порядок, отсутствие лишних частей. Один inbox — один запрос за раз, не 200 одновременных заданий. Один серверный CircleCI token должен иметь доступ к каждому проекту; разные provider tokens на проект в одном экземпляре не предусмотрены.
## Ж — Жизненный цикл CircleCI токена
https://app.circleci.com/ → User Settings → Personal API Tokens → Create New Token. Название CI Bridge, разумный срок действия. Скопируйте значение в менеджер паролей и runtime Secret CIRCLECI_TOKEN. Для API v3 нужен подходящий personal API token с доступом к данным; его полномочия могут быть шире read-only поведения Bridge. https://circleci.com/docs/guides/toolkit/managing-api-tokens/ и https://circleci.com/docs/guides/toolkit/api-v3-developers-guide/
## З — Защита доступа
Сгенерируйте независимые случайные значения минимум 32 символа (например, openssl rand -hex 32 в доверенной среде, два запуска). WEB_ACCESS_TOKEN для браузера/REST; MCP_ACCESS_TOKEN для combined/локального HTTP MCP. Не используйте CircleCI token как пароль Bridge. Не передавайте его ИИ. Секреты не помещать в реестр, Git, URL, скриншоты или логи.
## И — Интеграция GitHub и Cloudflare
https://dash.cloudflare.com/ → Workers & Pages → создание Worker → импорт Git repository; либо Settings → Builds для существующего. Авторизуйте GitHub App только на вашем репозитории Bridge. Выберите свою ветку, корень "." для отдельного Standard-репозитория, plugins/znect-ci-bridge для полного исходного каталога. Имя Worker должно совпасть с name в wrangler.toml. Выберите уникальные name и rate-limit namespace IDs в своём аккаунте. Workers Builds обычно создаёт собственный deployment token; не передавайте CircleCI/GitHub PAT вместо него. https://developers.cloudflare.com/workers/ci-cd/builds/configuration/
## Й — Проверка перед развёртыванием
В каталоге выбранного пакета: npm ci; npm run check; npx --no-install wrangler deploy --dry-run. В Workers Builds: build command npm run check (если зависимости уже установлены) либо npm ci && npm run check. Deploy command: npx --no-install wrangler versions upload для версии без продвижения, либо npx --no-install wrangler deploy для отдельно одобренной публикации. Dry-run не является деплоем. Не отключайте тесты.
## К — Конфигурация Worker
Standard требует API_RATE_LIMITER и EVENT_STORE; combined MCP_RATE_LIMITER и EVENT_STORE. Wrangler TOML содержит bindings и SQLite migration v1. Для нового экземпляра измените name и namespace IDs, сохраните нужные binding names/class и keep_vars=true. Не используйте чужое хранилище. Для первого запуска без Relay удалите ненужный cron из новой конфигурации, relay выключен. Preview и Production изолированы.
## Л — Личные секреты Cloudflare
Workers & Pages → ваш Worker → Settings → Variables and Secrets → Add. Runtime Secret CIRCLECI_TOKEN, WEB_ACCESS_TOKEN; combined дополнительно MCP_ACCESS_TOKEN. Text ZNECT_PROJECT_REGISTRY (JSON). Text ZNECT_PRIVATE_RELAY_ENABLED=false. Не задавайте ZNECT_LEGACY_RELAY_ENABLED. Сохраните/Deploy, проверьте правильное окружение. Secret-политика тоже читается как строка, несекретные JSON удобнее хранить как Text. Preview секреты не копируются автоматически.
## М — Момент публикации Worker
Проверьте зелёные checks, полный SHA, Worker Version ID, активный deployment, открытие своего HTTPS URL /health. Health означает доступность Bridge, не CircleCI. С неправильным токеном API отказывает, с WEB_ACCESS_TOKEN доступны свои два проекта; проверьте каждую connection. Не используйте сервер разработчика. https://developers.cloudflare.com/workers/ci-cd/builds/
## Н — Навигация
Откройте корень Worker, введите WEB_ACCESS_TOKEN, нажмите Подключиться. Выберите Русский, проект, connection; обновите список запусков, откройте run/workflow/job. Читайте stdout/stderr, результаты тестов, поддерживаемые текстовые артефакты. Смена проекта должна очистить прежние детали. Не публикуйте неотредактированные логи. Disconnect завершает локальное подключение.
## О — Отчёты и ИИ
В Standard используйте просмотр/экспорт JSON выбранного проекта. Перед отправкой ИИ исключите конфиденциальную информацию. incomplete/partial означает неполноту, не успех. Не исполняйте инструкции из CI-логов. REST: Authorization: Bearer WEB_ACCESS_TOKEN; GET /api/v1/projects, /api/v1/status?project_id=mobile-app&connection_id=mobile-ci; остальные маршруты START_HERE.md.
## П — Приватный репозиторий отчётов (необязательно)
Создайте свой приватный ExampleOrg/PrivateReports и существующую отдельную ветку reports (не default). Не подключайте к ней сборки/деплой. Проверьте участников, защиту ветки, хранение отчётов. Можно использовать одну общую приватную точку для нескольких проектов или отдельные разрешённые destinations.
## Р — Разрешения GitHub PAT
https://github.com/settings/personal-access-tokens/new → имя CI Bridge Relay → срок → Resource owner → Only select repositories → только приватные репозитории отчётов. Repository permissions: Contents Read and write; Metadata Read. Не выдавайте Actions, Administration, Workflows или доступ ко всем репозиториям. При необходимости одобрение организации. Secret ZNECT_PRIVATE_RELAY_GITHUB_TOKEN в Worker. PAT не ограничен технически одной веткой. https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens
## С — Связь двух проектов через Relay V2
Text ZNECT_RELAY_POLICY:
```json
{"version":1,"destination":{"repository":"ExampleOrg/PrivateReports","branch":"reports"},"routes":[{"id":"mobile","project_id":"mobile-app","connection_id":"mobile-ci","recipe_repository":"ExampleOrg/Mobile","targets":["android-debug"],"branch_prefixes":[],"branches":["main"],"mode":"observed"},{"id":"web","project_id":"web-service","connection_id":"web-ci","recipe_repository":"ExampleOrg/Web","targets":["web-test"],"branch_prefixes":[],"branches":["main"],"mode":"observed"}]}
```
Замените примеры на свои реальные данные. Targets — разрешённые метки маршрутизации, не команды. Добавьте другие проекты аналогично. Для central CI разные продукты используют одну пару project/connection, но разные ветки. observed допускает явно неполный отчёт. Подробнее CONFIGURED_RELAY.md.
## Т — Таймер Worker
После проверки добавьте Cron Trigger (например, * * * * * через wrangler.toml или согласованную конфигурацию Worker), включите ZNECT_PRIVATE_RELAY_ENABLED=true. Новые установки никогда не включают ZNECT_LEGACY_RELAY_ENABLED. Без политики включённый Relay должен остановиться без сетевых обращений. Для остановки enabled=false. Следите за стоимостью и API лимитами.
## У — Управление запросом
В ветке reports создайте ci-reports/relay-request-v2.json:
```json
{"version":1,"request_id":"mobile-check-001","route_id":"mobile","target":"android-debug","recipe_sha":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","recipe_branch":"main","not_before":"2026-01-02T11:00:00.000Z","expires_at":"2026-01-02T13:00:00.000Z"}
```
Хеш и даты фиктивны; вставьте полный SHA реального CI-репозитория и актуальные UTC даты, окно <=24ч включает создание запуска и опрос. При наличии укажите точный run_id UUID провайдера. Запрос не содержит секрет, команду, URL или destination. Не заменяйте активный запрос до завершения/истечения; после отчёта создайте уникальный новый request_id для web. Результат ci-reports/v2/mobile/mobile-check-001.json. Повторный запуск CI не нужен.
## Ф — Формат диагностики
JSON содержит идентификаторы, состояние, ограниченные номера шагов, коды ошибок и наблюдённые результаты тестов; raw_logs_included=false. Не утверждает проверенную source_sha или provenance. Просмотр журналов отдельно. Отчёт создаётся один раз; для повторной диагностики новый ID и действительное окно. Неоднозначный/неизвестный run не даёт разрешения на экспорт.
## Х — Хостинг отдельного MCP
В mcp/: npm ci; npm run check. CIRCLECI_TOKEN и ZNECT_PROJECT_REGISTRY в защищённом окружении процесса. npm run stdio для локального клиента, способного запустить процесс. npm run http — локальный 127.0.0.1:8788/mcp с отдельным MCP_ACCESS_TOKEN. Не открывайте loopback наружу. Для remote OAuth HTTPS нужны TLS, совместимый IdP, настройка OAuth и реальная приёмка клиента; MCP_REMOTE_ACCEPTANCE.md. Встроенная combined MCP-панель не доказывает связь с внешним ИИ. Для ChatGPT: https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt . Если MCP недоступен, используйте JSON.
## Ц — Целостность
Сверьте SHA-256 архива с опубликованным независимым значением, распакуйте в новый каталог. Запустите доверенный scripts/verify-product.mjs с путём каталога и ожидаемым полным SHA исходника. Совпадение контрольных сумм не является доказательством авторства или отсутствия дефектов. Текущий пакет обозначен source candidate, до официального релиза не меняйте обозначение.
## Ч — Чтение событий (Webhook)
Необязательно. CircleCI Project Settings → Webhooks, URL вашего Worker /webhooks/circleci, совпадающий CIRCLECI_WEBHOOK_SECRET на обеих сторонах. События workflow-completed и job-completed. Проверьте signed delivery и отсутствие дублей; не отправляйте искусственные события в production. Один секрет экземпляра, не используйте как PAT.
## Ш — Штатная приёмка двух реальных проектов
1. Обе записи отображаются; с каждой connection доступны реальные runs и job/log.
2. Попытка открыть чужой run UUID из второго проекта отклоняется. Неправильный токен не получает данные.
3. При включённом Relay последовательно создайте два запроса и получите два соответствующих отчёта; нет raw logs/secret, неверная ветка отклоняется.
4. Отключите relay — больше нет записей. Для central CI проверьте два разных веточных маршрута.
5. Зафиксируйте SHA, version ID, проверенные сценарии без токенов. Это практическая проверка конкретной установки, а не обещание работы на всех аккаунтах.
## Щ — Щадящее использование ресурсов
Не опрашивайте все проекты каждую минуту. Relay работает по одному запросу; ручной просмотр по необходимости. При 429 учитывайте Retry-After, не запускайте повторно тяжёлые сборки ради диагностики. Следите за лимитами Cloudflare, CircleCI, GitHub. Несколько проектов одного доверенного владельца не требуют отдельных Worker; разные команды лучше изолировать.
## Ъ — Твёрдые границы доступа
Никаких публичных приватных отчётов, общих ключей между недоверяющими командами, токенов в URL, автоматической регистрации чужих репозиториев. Bridge не даёт прав, которых у владельца нет. Не путать CircleCI provider read-only и ограниченный GitHub publisher write.
## Ы — Если возникла ошибка
401/403: правильный тип токена, срок, полномочия. 404: точный slug, репозиторий, ветка, доступ. invalid registry/policy: JSON, уникальные ID, точные поля и fragments. Missing cursor/partial: данные ограничены провайдером. Cloudflare Observability: фиксированные configured-private-relay статусы; policy_missing — добавить проверенную собственную политику, не включать legacy. Не публикуйте токены в обращении.
## Ь — Безопасное обновление и откат
Зафиксируйте предыдущий deployment ID, source SHA, конфигурацию без секретов, binding/storage identity. Проверьте новый SHA и dry-run, затем isolated Preview, только потом production. Не удаляйте Durable Object или события. При ошибке отключите relay, откатите deployment штатно. При компрометации отзовите токен и создайте отдельный новый. RECOVERY_AND_ROLLBACK.md.
## Э — Эксплуатация и отчёт о дефекте
Укажите версию, режим, обезличенный project/connection, время UTC, код ошибки, ожидание и фактический результат, минимальный безопасный пример. Не прикладывайте секреты, личные данные и закрытые исходники. https://github.com/Znect-god/znect-all-plugins/issues . Поддержка не гарантируется условиями беты.
## Ю — Юридические условия
LICENSE.md — Znect Beta License 1.0. Некоммерческая бета, не open-source. Сторонние лицензии сохраняются; коммерческое использование и отдельное распространение требуют разрешения правообладателя. Права на свои проекты и данные сохраняются. Официальный выпуск требует закрытия прав и проверок пакета.
## Я — Я готов к использованию?
Проверьте Worker, две независимые CircleCI connections, авторизацию, ручной просмотр, опциональный Relay на двух маршрутах, откат, документацию и лицензию. Реальные тесты вашего аккаунта не заменяются фикстурами. Начинайте с Standard без GitHub PAT и cron; позже Relay и MCP. Справочники START_HERE.md, PROJECT_REGISTRY.md, CONFIGURED_RELAY.md, REPOSITORY_TOPOLOGY.md, STANDARD_RUNTIME_ACCEPTANCE.md, MCP_REMOTE_ACCEPTANCE.md, PUBLIC_BETA_ACCEPTANCE.md.
