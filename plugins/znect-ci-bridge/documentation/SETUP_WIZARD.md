# Setup Wizard — engineering candidate

Откройте локальный файл [SETUP_WIZARD.html](SETUP_WIZARD.html) из проверенного комплекта в браузере (GitHub показывает исходный HTML; скачайте файл перед открытием). Поддерживаются RU/EN подписи, новые реестры с несколькими прямыми CircleCI проектами и формирование текстовых переменных Cloudflare, включая фрагменты UTF-8. Мастер не принимает токены, не использует сеть, не меняет Cloudflare, GitHub или CircleCI. Это не средство миграции: действующие реестры, монорепозитории, компоненты и сложные маршруты редактируйте по PROJECT_REGISTRY.md, сохраняя все записи.

1. В CircleCI подключите собственный репозиторий и скопируйте фактический project slug. Не угадывайте opaque slug.
2. Заполните поля, добавьте остальные проекты, нажмите Validate & generate. Сохраните JSON как резервную копию (метаданные могут быть приватными).
3. Следуйте START_HERE.md (разделы 6–8). Для Cloudflare добавляйте каждую переменную из JSON-карты отдельно как Text, а токены — исключительно как Secret в своём аккаунте. Не сохраняйте их в реестр или репозиторий.
4. После настройки проверьте реальное подключение из собственного экземпляра (Standard: GET /api/v1/status с project_id и connection_id, Bearer WEB_ACCESS_TOKEN; MCP: check_connection). Не вставляйте токен в URL. Проверьте оба проекта и отрицательный сценарий с чужим run/job ID. Генерация JSON не подтверждает доступ к CI.
5. Если проверка не проходит, используйте RECOVERY_AND_ROLLBACK.md. При обновлении существующего реестра удаление устаревших фрагментов и миграция требуют отдельной проверенной процедуры.

## Deploy to Cloudflare — release gate

Cloudflare supports deployment buttons for a public, self-contained Worker subdirectory: https://developers.cloudflare.com/workers/platform/deploy-buttons/. The combined package has its own Wrangler configuration; Standard is staged separately. Do not direct public users to a moving development branch or accidentally select combined when offering Standard.

Before enabling a public button: (1) verify rights and distribution approval; (2) stage Standard as a standalone root with lockfile, license and notices, no credentials or private deployment history; (3) verify a fixed revision in a fresh authorized Cloudflare account with unique Worker name and rate-limit namespace, dedicated SQLite Durable Object and correct secrets; (4) keep relay off, verify anonymous denial, two live CI projects, logs, project isolation, browser/mobile use and rollback; (5) confirm Cloudflare setup URL generated for that exact public repository and publish only after sign-off. MCP local does not need a Worker. Do not claim one-click live acceptance before the actual test. No public deploy button is activated by this change.

## Test record

Automated tests compare generated JSON and fragments against the existing runtime parser; run npm run check in the source package. Fresh cloud deployment and real browser/Android acceptance remain pending. The wizard is offline, intentionally not a hosted registration service.
