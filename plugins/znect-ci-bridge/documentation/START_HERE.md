# Znect CI Bridge — начало работы
Один продукт, два независимых способа подключения. Текущая версия исходного кандидата: 0.1.0; цель — 1.0.0 после приёмки. Не APK и не мобильное приложение: пользовательский интерфейс доступен через браузер, а MCP — через совместимый клиент. На смартфоне серверы работают на отдельно настроенном хосте.
 
## 1. Получение и проверка
Скачайте единый инженерный комплект из доверенного CI run соответствующего SHA (не из случайной ссылки). Распакуйте во вновь созданный каталог. До npm ci используйте доверенную копию scripts/verify-product.mjs из проверенного Git checkout: node scripts/verify-product.mjs /путь/к/комплекту <ожидаемый SHA>. SHA256SUMS проверяет целостность всех файлов, не цифровую подпись или подлинность издателя; проверяйте происхождение архива отдельно. Не устанавливайте пакет после ошибки. В комплекте нет npm dependencies или токенов; для npm ci требуется доступ к npm registry. Node >=22.12.
 
## 2. Выберите режим
**Без MCP**: откройте standard/, выполните npm ci, npm run check, npm run dry-run. Настройте защищённую среду CIRCLECI_TOKEN, отдельный WEB_ACCESS_TOKEN, ZNECT_PROJECT_REGISTRY, при необходимости CIRCLECI_WEBHOOK_SECRET. Локально npm run dev. /health — только доступность. В dashboard введите WEB_ACCESS_TOKEN, выберите проект, проверьте доступность CircleCI, просмотрите логи/тесты, сохраните проверенный JSON и вручную приложите его к ИИ. Cloudflare deployment — отдельное разрешение.
 
**С MCP**: откройте mcp/, выполните npm ci и npm run check. Настройте CIRCLECI_TOKEN и ZNECT_PROJECT_REGISTRY. Для локального клиента — npm run stdio; либо отдельный MCP_ACCESS_TOKEN и npm run http (только loopback). Для облачного клиента — отдельная настройка Node HTTPS и внешнего OAuth issuer согласно MCP_REMOTE_ACCEPTANCE.md; npm run https только после проверки хоста и IdP. Реальный ChatGPT linking не подтверждён. Вызовите get_bridge_info, list_projects, get_status. Не передавайте CircleCI token ИИ. Оба режима могут работать одновременно.
 
## 3. Проверки
Для взаимной видимости задайте MCP_PEER_ORIGIN и STANDARD_PEER_ORIGIN как точные HTTPS origins без /mcp, токенов или query. Проверка доступности не подтверждает авторизацию ИИ. Для live CircleCI используйте STANDARD_RUNTIME_ACCEPTANCE.md; для UI — UI_ACCEPTANCE.md. Все статусы приёмки в RELEASE_ACCEPTANCE_MATRIX.md.
 
## 4. Безопасность
Только чтение CircleCI; исключение — подписанный webhook записывает события исключительно в собственное хранилище. Не публикуйте секреты, приватные логи, ключи TLS и необработанные ответы. Не запускайте deploy/release, не меняйте production, не удаляйте прежний сервис до разрешения. Восстановление: RECOVERY_AND_ROLLBACK.md. Лицензия и публичный выпуск не утверждены.
