# Setup Wizard — engineering candidate

Откройте локальный файл [SETUP_WIZARD.html](SETUP_WIZARD.html) из проверенного комплекта в браузере (GitHub показывает исходный HTML; скачайте файл перед открытием). Поддерживаются RU/EN подписи, новые реестры с несколькими прямыми CircleCI проектами и формирование текстовых переменных Cloudflare, включая фрагменты UTF-8. Мастер не принимает токены, не использует сеть, не меняет Cloudflare, GitHub или CircleCI. Поддерживается локальный импорт полного реестра с явными массивами repositories, components, connections. Прямые проекты можно редактировать, сложные записи сохраняются без изменений. Неизвестные поля и некорректные структуры отклоняются. Мастер не меняет облачные настройки.

1. В CircleCI подключите собственный репозиторий и скопируйте фактический project slug. Не угадывайте opaque slug.
2. Заполните поля, добавьте остальные проекты, нажмите Validate & generate. Сохраните JSON как резервную копию (метаданные могут быть приватными).
3. Следуйте START_HERE.md (разделы 6–8). Для Cloudflare добавляйте каждую переменную из JSON-карты отдельно как Text, а токены — исключительно как Secret в своём аккаунте. Не сохраняйте их в реестр или репозиторий.
4. После настройки проверьте реальное подключение из собственного экземпляра (Standard: GET /api/v1/status с project_id и connection_id, Bearer WEB_ACCESS_TOKEN; MCP: check_connection). Не вставляйте токен в URL. Проверьте оба проекта и отрицательный сценарий с чужим run/job ID. Генерация JSON не подтверждает доступ к CI.
5. Если проверка не проходит, используйте RECOVERY_AND_ROLLBACK.md. При обновлении существующего реестра используйте процедуру ниже; автоматическое применение не поддерживается.

## Редактирование существующего реестра

1. Скопируйте полное исходное JSON-содержимое ZNECT_PROJECT_REGISTRY (если используется @parts:N, сначала соедините все части в порядке номера). Не копируйте секреты или всю карту окружения. Сохраните исходные настройки отдельно.
2. Откройте Import existing registry, вставьте JSON, подтвердите замену только локального черновика и сохраните оригинал. При ошибке исходный черновик не заменяется.
3. Добавьте проекты или отредактируйте прямую запись. Существующий ID проекта и ID подключения неизменяемы. Сложные записи с компонентами, несколькими репозиториями или подключениями сохраняются без изменений и не удаляются через мастер. Удаление прямой записи требует явного подтверждения. Не переиспользуйте удалённые ID.
4. Нажмите Validate & generate и проверьте список added/edited/removed и общее число проектов. Скачайте изменённый JSON. Не применяйте реестр с изменённой маршрутизацией без проверки связанного relay policy и webhook. Мастер не меняет историю событий, маршруты экспорта или доступ.
5. В правильном окружении Cloudflare подготовьте все новые Text variables; уберите устаревшие ZNECT_PROJECT_REGISTRY_PART_NN, не меняя другие переменные и секреты. При переходе между inline и @parts:N удалите несовместимые остатки. Не применяйте частично; остановите плановые экспорты и используйте проверенную процедуру обновления/отката. Проверьте каждый проект через свой Bridge. Если импорт не поддерживается (например, массивы опущены), следуйте PROJECT_REGISTRY.md вместо ручного принудительного исправления.

## Deploy to Cloudflare — release gate

Cloudflare supports deployment buttons for a public, self-contained Worker subdirectory: https://developers.cloudflare.com/workers/platform/deploy-buttons/. The combined package has its own Wrangler configuration; Standard is staged separately. Do not direct public users to a moving development branch or accidentally select combined when offering Standard.

Before enabling a public button: (1) verify rights and distribution approval; (2) stage Standard as a standalone root with lockfile, license and notices, no credentials or private deployment history; (3) verify a fixed revision in a fresh authorized Cloudflare account with unique Worker name and rate-limit namespace, dedicated SQLite Durable Object and correct secrets; (4) keep relay off, verify anonymous denial, two live CI projects, logs, project isolation, browser/mobile use and rollback; (5) confirm Cloudflare setup URL generated for that exact public repository and publish only after sign-off. MCP local does not need a Worker. Do not claim one-click live acceptance before the actual test. No public deploy button is activated by this change.

## Test record

Automated tests compare generated JSON and fragments against the existing runtime parser; run npm run check in the source package. Fresh cloud deployment and real browser/Android acceptance remain pending. The wizard is offline, intentionally not a hosted registration service.
