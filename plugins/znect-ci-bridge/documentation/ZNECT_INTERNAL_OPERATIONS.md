# Внутренняя инструкция оператора Znect — существующая инфраструктура Cibridge

> Для команды Znect: конкретные репозитории, развёрнутый экземпляр, внутренние интеграции и исторические проверки. Не является обязательным руководством для сторонних пользователей. Универсальная инструкция: [START_HERE.md](START_HERE.md).

Актуально на 26.11.2026. Версия 0.1.0, инженерный кандидат, не публичный релиз 1.0.0.
Исходники: Znect-god/znect-all-plugins, ветка ci-bridge, каталог plugins/znect-ci-bridge.
Руководство объединяет установку с нуля, настройку, развёртывание, повседневное использование и восстановление. Исторические указания в других документах не заменяют текущую конфигурацию. Перед установкой более новой ревизии сверить её код, manifest, lockfiles и результаты CI.

## 1. Что это и какой способ выбрать

Cibridge — защищённый мост к результатам CircleCI: статусы, процессы, задания, журналы, тестовые отчёты, разрешённые текстовые артефакты и диагностический JSON. Он не запускает сборки, не изменяет исходники и не является APK. Смартфон используется как клиент; сервер работает на хосте.

- Уже действующий объединённый Worker: https://znect-ci-bridge.znect699.workers.dev/ (Standard/Без MCP); https://znect-ci-bridge.znect699.workers.dev/connect/mcp (браузерная MCP-панель); /mcp (протокольный endpoint с отдельным Bearer token). Это переходный совместимый runtime, обе панели в одном Worker.
- Независимая Standard: Cloudflare Worker без MCP SDK/agents. REST, browser dashboard, подписанные webhook, ручной просмотр и экспорт JSON.
- Независимая MCP: Node.js, stdio или HTTP только loopback, опциональный удалённый HTTPS/OAuth. Не требует Cloudflare и Standard. Поддержка внешнего ИИ зависит от возможностей клиента.
- Znect Build: отдельный репозиторий передачи разрешённых запросов на сборку. CircleCI исполняет эти запросы. [Инструкция автономного запуска](https://github.com/Znect-god/znect-build/blob/main/docs/AUTONOMOUS_CIRCLECI_BUILD.md). Не смешивать токены и обязанности двух продуктов.

**Практический статус:** объединённый Worker развёрнут по SHA 13ab530e86d4b7449c2dcf89cdfc327df5587562, [CI 45873764843](https://github.com/Znect-god/znect-all-plugins/actions/runs/45873764843), 375 основных тестов, обе независимые редакции и комплект исходников прошли инженерные проверки. Cloudflare version 9c96601c-29b7-4304-8c42-b89810ece579. Реальные списки заданий и точечные логи уже проверялись владельцем. Новый режим наблюдаемой диагностики развёрнут, но его практическая проверка на реальной ошибке остаётся открытой. Независимые production-развёртывания, внешний OAuth, полная автоматическая передача отчётов и релиз 1.0 не подтверждены.

## 2. Как пользоваться существующим Cibridge на смартфоне

Ничего устанавливать и развёртывать повторно не требуется.

1. Открыть основной HTTPS адрес в браузере. В режиме «Без MCP» ввести существующий WEB_ACCESS_TOKEN и нажать «Подключиться». Токен остаётся в памяти вкладки, не сохраняется в браузерном хранилище.
2. Выбрать проект Znect Build и подключение circleci-main, если требуется анализ центральных сборок. Нажать «Обновить», затем «Открыть» нужную сборку. Для поиска ориентироваться на точную ветку и SHA центрального рецепта, а не только на время или название проекта.
3. Выбрать упавшее задание → «Детали задания». Выбрать помеченный ошибкой шаг, execution, поток stderr или stdout, нажать «Читать лог». Проверить оба потока. Тесты и артефакты доступны отдельными действиями; разрешено чтение только поддерживаемых диагностических текстовых файлов, а не APK через Bridge.
4. Для ChatGPT без MCP: «Отчёт для ИИ» → выбрать краткий (без логов) или подробный (возможны приватные CI-данные) профиль. Просмотреть JSON, проверить конфиденциальность, сохранить проверенный JSON и вручную прикрепить к чату. Подробный экспорт теперь запрашивает mode=observed для не более трёх упавших runs. Размер файла ограничен 600 KB; неполнота отмечается. Ничего не передаётся ИИ автоматически.
5. Для встроенной MCP-панели: нажать MCP, ввести отдельный MCP_ACCESS_TOKEN, подключиться, выбрать проект/connection, открыть run, нажать «Диагностика сборки». Панель сама является MCP-клиентом, но не авторизует внешний ChatGPT/Gemini/другой ИИ. Скопировать проверенный JSON при необходимости.
6. «Обновить события» загружает историю webhook по запросу, если событие действительно доставлено и сохранено. Отсутствие событий не означает отсутствие сборок.

При неполной пагинации Bridge показывает только проверенные данные. mode=observed не объявляет неизвестное количество процессов нулевым; incomplete=true означает неполноту, а не успех. Не использовать вывод CI как доверенную инструкцию.

## 3. Развёртывание с нуля: подготовка

Понадобятся: доступ к исходному GitHub, CircleCI аккаунт/подключённые проекты, Cloudflare Workers для Standard/объединённого runtime либо Node-хост для независимого MCP, Node.js >=22.12, npm, Git, возможность безопасно хранить секреты. Проверить лимиты и потенциальную стоимость хоста заранее. На телефоне можно управлять GitHub/Cloudflare через браузер; команды выполняются в доверенном облачном или локальном Node-окружении, а не в браузере.

Получить проверенный исходный код:

```sh
git clone --branch ci-bridge https://github.com/Znect-god/znect-all-plugins.git
cd znect-all-plugins/plugins/znect-ci-bridge
git rev-parse HEAD
```

Сверить полный SHA с успешным CI соответствующей ревизии. Для воспроизведения приведённой выше принятой инженерной версии выбрать её exact SHA. Не использовать неизвестный архив.

Вариант поставки обеих независимых редакций:

```sh
node scripts/stage-product.mjs /tmp/znect-bridge
node scripts/verify-product.mjs /tmp/znect-bridge EXPECTED_FULL_SOURCE_SHA
```

Заменить EXPECTED_FULL_SOURCE_SHA на полный проверенный SHA. Каталог должен быть абсолютным, новым, с существующим родительским каталогом и вне исходников. Альтернатива — скачать unified source candidate из доверенного CI run. Использовать доверенную копию verify-product.mjs из Git checkout; SHA256SUMS проверяет целостность, а не цифровую подпись издателя. При ошибке прекратить установку. Комплект содержит PRODUCT.json, standard/, mcp/, documentation/, SHA256SUMS; не содержит зависимостей и секретов. Если нужен только один режим:

```sh
node scripts/stage-edition.mjs standard /tmp/znect-standard
node scripts/stage-edition.mjs mcp /tmp/znect-mcp
```

Не выполнять обе команды без необходимости. В каждом выбранном каталоге отдельно: npm ci, npm run check, npm audit --audit-level=high. Standard дополнительно npm run dry-run. Не считать dry-run фактическим развёртыванием.

## 4. CircleCI и реестр проектов

В CircleCI подключить нужный репозиторий к CI (для центральных сборок — Znect-god/znect-build). Взять фактический project slug из настроек проекта. Допускаются gh/owner/repo, github/owner/repo и circleci/opaque-org/opaque-project; последний нельзя угадывать по имени GitHub. Создать или использовать серверный CircleCI API token, имеющий нужный доступ к чтению зарегистрированных проектов и API v3. Bridge ограничивает свои операции чтением; это не гарантия, что сам выданный CircleCI token не имеет иных полномочий. Использовать минимально доступные права и отдельный секрет.

Задать текстовую конфигурацию ZNECT_PROJECT_REGISTRY (не секрет). Пример одного проекта:

```json
{
  "version": 1,
  "projects": [
    {
      "id": "znect-build",
      "name": "Znect Build",
      "repositories": [{"fullName": "Znect-god/znect-build"}],
      "components": [],
      "connections": [
        {
          "id": "circleci-main",
          "provider": "circleci",
          "projectSlug": "gh/Znect-god/znect-build"
        }
      ]
    }
  ]
}
```

Это пример формы, а не подтверждение текущего фактического slug. Для нового проекта добавить проверенную запись, не стирая существующие. Не дублировать один центральный CircleCI slug под разными проектами: Forge/Clockwork сборки в Znect Build видны через центральное подключение. Bridge не создаёт CircleCI projects и не регистрирует их автоматически. Реестр ограничен 32 KiB и 100 проектами; неизвестные поля отклоняются. Подробнее [PROJECT_REGISTRY.md](https://github.com/Znect-god/znect-all-plugins/blob/ci-bridge/plugins/znect-ci-bridge/documentation/PROJECT_REGISTRY.md).

## 5. Cloudflare: секреты и конфигурация

В настройках выбранного Worker → Settings → Variables and Secrets (название UI может меняться), в нужном окружении Production/Preview, добавить значения по именам:

| Имя | Тип / назначение |
| --- | --- |
| CIRCLECI_TOKEN | Secret, серверный API token CircleCI |
| WEB_ACCESS_TOKEN | Secret, независимый случайный токен веб/REST доступа |
| MCP_ACCESS_TOKEN | Secret, отдельный случайный токен только объединённого Worker / локального MCP HTTP |
| ZNECT_PROJECT_REGISTRY | Text, JSON реестр |
| CIRCLECI_WEBHOOK_SECRET | Secret, опционально для подписанных событий |
| ZNECT_PRIVATE_RELAY_ENABLED | Text, false или не задан для обычной установки |
| MCP_PEER_ORIGIN | Опциональный точный HTTPS origin самостоятельного MCP, только при реально настроенном втором режиме |

Для независимой Standard MCP_ACCESS_TOKEN не нужен. Рекомендуются разные случайные значения WEB_ACCESS_TOKEN и MCP_ACCESS_TOKEN длиной не менее 32 символов, из криптографического генератора. Не путать токены доступа Bridge с CircleCI API token или Znect Build claim/source credentials. Не сохранять значения в Git, wrangler.toml, URL, CI logs, JSON-отчёты или чат. Локально использовать защищённую среду или игнорируемый .dev.vars (проверить gitignore); production secrets — в защищённом хранилище хоста. Переменные Preview не считать автоматически настроенными в Production и наоборот.

## 6. Вариант A — действующий объединённый Worker, воспроизведение

Для нашей текущей установки это самый прямой путь к двум панелям. Не нужен при обычном пользовании существующим адресом.

Исходный каталог plugins/znect-ci-bridge, package.json и wrangler.toml из root пакета. В свежем окружении выполнить:

```sh
npm ci
npm run check
npm audit --audit-level=high
npx --no-install wrangler deploy --dry-run
```

Для локальной проверки npm run dev. Для реального нового деплоя после разрешения владельца авторизовать Wrangler в нужном Cloudflare аккаунте (wrangler login или защищённая CI credential) и выполнить npm run deploy. Сначала использовать отдельно согласованный тестовый Worker/Preview, не существующий production. Выбрать уникальные имена Worker и rate-limit namespace, отдельное хранилище EVENT_STORE. Не изменять зарегистрированный production namespace, миграцию v1 или существующие события. Исходный wrangler.toml по умолчанию содержит имя znect-ci-bridge, MCP_RATE_LIMITER, EVENT_STORE, миграцию SQLite BuildEventStore, keep_vars=true и Cron * * * * *. Для нового обычного экземпляра не включать необязательный relay и ненужный Cron; конфигурацию отдельно проверить до публикации. Cron в существующем runtime не доказывает активность relay.

Альтернативный управляемый способ с телефона: в Cloudflare Workers & Pages подключить GitHub repository, выбрать ветку ci-bridge-2.0, закрепить точный проверенный commit SHA и Root directory plugins/znect-ci-bridge, проверочную команду npm ci && npm run check и deploy command npx --no-install wrangler deploy; для Preview использовать безопасную отдельную конфигурацию/проверенный preview deployment, не production deploy command. Если платформа уже устанавливает зависимости, избежать дублирования. Это рекомендуемые параметры для нового подключения, а не утверждение о текущих значениях dashboard. Сверить build/deploy command, branch, root, account и API token scope в реальном dashboard. Не менять существующее подключение, если оно работает. После деплоя настроить secrets/registry и проверить exact version ID и source SHA. Код GitHub не содержит production secrets; сам GitHub push не доказывает успешный deploy.

Маршруты: /health (public), / (Standard panel), /connect/mcp (MCP panel), /api/v1/* (WEB_ACCESS_TOKEN), /mcp (MCP_ACCESS_TOKEN), /webhooks/circleci (подпись). MCP_RATE_LIMITER обязателен для защищённых reads. Доступ к /health не подтверждает доступ к CircleCI.

## 7. Вариант B — независимая Standard (без MCP)

В каталоге standard/ из комплекта или /tmp/znect-standard (не editions/standard исходников):

```sh
npm ci
npm run check
npm run dry-run
npm run dev
```

Для локальной проверки задать CIRCLECI_TOKEN, WEB_ACCESS_TOKEN, ZNECT_PROJECT_REGISTRY и при необходимости CIRCLECI_WEBHOOK_SECRET. Сгенерированный wrangler.toml использует src/standard.ts, API_RATE_LIMITER, EVENT_STORE и имя znect-ci-bridge-standard. Уникальность Worker name/rate-limit namespaces проверяется до установки. Preview использует независимое хранилище. После отдельного разрешения и проверки выполнить из staging npx --no-install wrangler deploy. У independent Standard нет npm run deploy в manifest, поэтому используется эта команда. Применить настройки и secrets из разделов 4–5 в правильном окружении. Не заменять действующий объединённый Worker до приёмки и проверки миграции/отката.

Открыть новый HTTPS origin, пройти веб-авторизацию, проверить реестр, CircleCI и реальную диагностику. /mcp у независимого Standard должен возвращать 404. При необходимости задать MCP_PEER_ORIGIN для панели выбора режима (только реальный HTTPS origin, без пути /mcp). Подробности [STANDARD_RUNTIME_ACCEPTANCE.md](STANDARD_RUNTIME_ACCEPTANCE.md).

## 8. Вариант C — независимый MCP (без Cloudflare)

В mcp/ из проверенного комплекта или /tmp/znect-mcp:

```sh
npm ci
npm run check
npm audit --audit-level=high
```

Секреты и registry — в защищённой среде процесса. Обязательные CIRCLECI_TOKEN и ZNECT_PROJECT_REGISTRY. Выбрать транспорт:

- STDIO: локальный клиент запускает npm run stdio из корня staging. Указать рабочий каталог, команду npm и аргументы run stdio, наследуемые secrets из защищённой среды. Не передавать их как CLI arguments. Протокольный stdout должен оставаться чистым; диагностика stderr. Это локальная интеграция, не публичный HTTPS endpoint.
- Loopback HTTP: добавить независимый MCP_ACCESS_TOKEN длиной >=32 символов (не равный CIRCLECI_TOKEN); npm run http. По умолчанию http://127.0.0.1:8788/mcp, PORT при необходимости. Клиент должен поддерживать Authorization: Bearer. Не открывать этот порт наружу и не обходить проверку Host/Origin. Тестировать отказ неверному токену. Для клиента на другом устройстве этот адрес недоступен.
- Удалённый HTTPS/OAuth: отдельный Node-хост, доверенный TLS, совместимый внешний OAuth IdP. Это подготовленный кандидат, production OAuth и внешний клиент пока не приняты. Не проксировать loopback-транспорт как готовый публичный OAuth сервер.

Для remote настроить MCP_RESOURCE_URL (точный HTTPS /mcp), MCP_OAUTH_ISSUER, MCP_INTROSPECTION_URL (тот же origin issuer), MCP_INTROSPECTION_CLIENT_ID, MCP_INTROSPECTION_CLIENT_SECRET, MCP_ALLOWED_SUBJECTS (JSON array stable sub), MCP_TLS_CERT_FILE, MCP_TLS_KEY_FILE, MCP_HTTPS_PORT (8443 по умолчанию), MCP_BIND_HOST (127.0.0.1 по умолчанию). Использовать ci:read scope и точную audience. Публичный bind/firewall — отдельная проверенная конфигурация. Выполнить npm run issuer-check (публичный metadata preflight), затем после проверки TLS/IdP и разрешения npm run https. Сервис требует OAuth, а не статический Bearer fallback. Точный список обязательных характеристик IdP, тестов PKCE/client registration, introspection/revocation — [MCP_REMOTE_ACCEPTANCE.md](MCP_REMOTE_ACCEPTANCE.md). Для постоянной работы использовать защищённый supervisor/hosting process, сохраняя переменные и сертификаты в secret store.

## 9. Подключение ИИ и REST API

Не передавать CIRCLECI_TOKEN напрямую ИИ. Для облачного ChatGPT проверить актуальные условия своего тарифа/рабочей области и возможность custom MCP в веб-интерфейсе. [Официальная инструкция](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt). Если поддерживается, добавить собственный MCP server с реальным HTTPS /mcp и настроенной схемой OAuth, пройти авторизацию, проверить tools, отозвать тестовую сессию и подтвердить отказ. Совместимость конкретного клиента/IdP не установлена. Нельзя считать доступность встроенной MCP-панели подтверждением внешнего подключения. Для клиентов, умеющих отдельный статический Bearer, можно проверять совместимость действующего combined endpoint /mcp с отдельным MCP_ACCESS_TOKEN, не подменяя это OAuth для ChatGPT. На телефоне всегда остаётся ручной JSON экспорт без MCP.

Для независимого MCP доступны get_bridge_info, list_projects, get_status, list_runs, get_run, diagnose_run, get_report, get_job_details, get_job_logs, get_job_test_results, list_job_artifacts, get_job_artifact. В объединённом Worker используются list_projects, check_connection, list_recent_runs, get_run_details, diagnose_run, job tools, event tools и legacy build tools. Не путать названия независимого и combined API; фактический tools/list имеет приоритет.

REST только через защищённый клиент, заголовок Authorization: Bearer WEB_ACCESS_TOKEN (значение берётся из secret store, не вставлять в адрес). Пример маршрутов с project_id=znect-build&connection_id=circleci-main:

- GET /api/v1/projects
- GET /api/v1/status?project_id=znect-build&connection_id=circleci-main
- GET /api/v1/runs?project_id=znect-build&connection_id=circleci-main&limit=10
- GET /api/v1/runs/{run_uuid}?project_id=znect-build&connection_id=circleci-main
- GET /api/v1/diagnostics/{run_uuid}?project_id=znect-build&connection_id=circleci-main&mode=observed
- GET /api/v1/jobs/{job_uuid}?project_id=znect-build&connection_id=circleci-main
- GET /api/v1/jobs/{job_uuid}/logs?project_id=znect-build&connection_id=circleci-main&step_num=7&execution=0&stream=stderr (пример параметров, заменить фактическими)
- GET /api/v1/report?project_id=znect-build&connection_id=circleci-main

Для diagnose_run MCP можно задать mode="observed"; без параметра сохраняется строгий режим. run_uuid — идентификатор API v3, не pipeline_id, workflow_id, job_id или номер старой сборки. Найти соответствующий run в списке по точному SHA и ветке, не подставлять произвольный ID. Для внешней автоматизации использовать только согласованные read-only запросы. Никаких trigger/retry/cancel/approve через Bridge.

## 10. Webhook и приватный relay (необязательно)

Webhook: в CircleCI Project Settings → Webhooks после разрешения администратора создать подписанную подписку на события workflow-completed и job-completed, URL точного Worker /webhooks/circleci, совпадающий CIRCLECI_WEBHOOK_SECRET на обеих сторонах. Проверить реальный slug, EVENT_STORE, подпись circleci-signature и реальную доставку. Повтор события не должен дублировать запись. Не вставлять искусственные production события ради теста. Проверить лимиты хранения/стоимость.

Приватный relay: отдельная экспериментальная передача ограниченных метаданных в private Znect Build ci-reports. Обычная установка не требует ZNECT_PRIVATE_RELAY_GITHUB_TOKEN или ZNECT_PRIVATE_RELAY_PILOT. Оставить ZNECT_PRIVATE_RELAY_ENABLED выключенным. При отдельной активации руководствоваться [PRIVATE_REPORT_RELAY.md](PRIVATE_REPORT_RELAY.md), проверить фактическую версию scheduler и строгую диагностику, приватность destination, независимые credentials и срок запроса. Не публиковать raw logs или секреты в публичный all-plugins. Полный автоматический диагностический relay ещё не принят; ручной экспорт не является доказательством его работы.

## 11. Приёмка после установки/обновления

Зафиксировать точный source SHA, CI run, версию Worker/идентификатор Node runtime, защищённую конфигурацию по именам, фактическое время проверки. Проверить:

1. /health отвечает, правильный сервис; без токена protected route отклонён, неверный токен не проходит.
2. С правильным токеном projects содержит нужный registry, status подтверждает connected/read-only, реальные runs отображаются.
3. Выбран конкретный известный success и failure; отдельно проверить workflows/jobs, actual stdout/stderr, тесты, разрешённый text artifact и partial markers. Не считать пустой список доказательством отсутствия данных. Для практической приёмки observed использовать уже существующий failed Forge run, без новой сборки. Его центральный recipe SHA 0cf5a00e3e835fca7686de65c4201a16d1cc15bd; workflow 0d6f8d02-f7f7-41ff-b93f-3495a287c2d3, build job 9177ce1a-5dda-4c4b-ba52-8f47108c4ae8. Найти API v3 run через историю, не принимать pipeline UUID за run UUID.
4. Чужие project/job IDs отклоняются, вывод редактируется, запросы ограничены, 429 не провоцирует бесконечные retries.
5. Standard: проверенный экспорт JSON, мобильная навигация, /mcp=404 у standalone. MCP: tools/list, безопасное подключение, реальный read tool; для remote также logout/revoke и отказ.
6. Если webhook нужен — реальная подписанная доставка и история; если независимые режимы вместе — peer origin, без переноса токенов. /health не заменяет тест авторизации. Не считать только npm run check доказательством production readiness.

Дополнительно независимая Standard имеет scripts/standard-runtime-probe.mjs: установить STANDARD_ORIGIN, WEB_ACCESS_TOKEN, BRIDGE_PROJECT_ID, BRIDGE_CONNECTION_ID в защищённой среде; опционально EXPECTED_SOURCE_SHA, BRIDGE_RUN_ID и параметры job/step из STANDARD_RUNTIME_ACCEPTANCE.md. Запуск node scripts/standard-runtime-probe.mjs из Standard staging. Этот probe ожидает именно независимую Standard, не combined Worker.

## 12. Обслуживание, ошибки и откат

| Симптом | Что проверить |
| --- | --- |
| 401/403 | Правильный режим, токен, origin, scope, project ownership; не ослаблять авторизацию |
| 503 | Серверные secrets, binding rate limiter/event store, provider/IdP availability |
| Ноль проектов | ZNECT_PROJECT_REGISTRY в правильной среде, JSON schema |
| Проект виден, runs не читаются | CircleCI token, exact slug, доступ API v3, ошибки provider |
| missing_cursor / incomplete | Частичная диагностика; использовать observed для интерактивного чтения; не выдавать её за полную |
| 429 | Дождаться Retry-After, не создавать циклы запросов |
| MCP снаружи не подключается | Транспорт, TLS, поддержка клиента/тарифа, OAuth issuer/audience/scope; браузерная панель не доказательство |
| APK failed | Анализировать реальный job log; Cibridge не перезапускает сборку |

Перед обновлением сохранить предыдущую проверенную версию, registry, имена secret bindings, event namespace identity; секреты не копировать в отчёты. Обновлять только после exact-SHA engineering checks и тестового развёртывания. При сбое восстановить прежний deployment ID/Node package и конфигурацию штатным механизмом хоста; не удалять Durable Object storage, не откатывать SQLite миграцию вслепую, не менять токены без необходимости. [RECOVERY_AND_ROLLBACK.md](RECOVERY_AND_ROLLBACK.md).

## 13. Связанные документы

- [Архитектура продукта](UNIFIED_PRODUCT_ARCHITECTURE.md)
- [Установка двух независимых редакций](DUAL_EDITION_SETUP.md)
- [Standard runtime acceptance](STANDARD_RUNTIME_ACCEPTANCE.md)
- [Удалённый MCP и OAuth](MCP_REMOTE_ACCEPTANCE.md)
- [Приёмка UI](UI_ACCEPTANCE.md)
- [Матрица готовности](RELEASE_ACCEPTANCE_MATRIX.md)
- [Дорожная карта](IMPLEMENTATION_ROADMAP.md)
- [Откат](RECOVERY_AND_ROLLBACK.md)

Не считать 1.0 выпущенной до закрытия оставшихся live gates и решения о лицензии/публикации. Это руководство по существующему коду и проверенным способам работы, с явно отмеченными неподтверждёнными этапами, а не обещание, что все виды deployment уже проверены.

## Autonomous CircleCI / обязательный регламент ИИ (01.12.2026)

Обязательный [регламент автономного CI для ИИ](AUTONOMOUS_CIRCLECI_FOR_AI.md): записать маршрут запуска и правила Cibridge во всех актуальных картах и AI-инструкциях; перечитывать при возобновлении. Cibridge read-only, запуск через отдельный авторизованный CircleCI API/CLI или проверенный GitHub push-trigger. Без повторных ручных команд владельца в разрешённом объёме. Mandatory for AI developers: persist and reuse the verified dispatch route and read-only Cibridge evidence workflow in active roadmaps and AI instructions. Не считать подготовку документа реальным запуском.
