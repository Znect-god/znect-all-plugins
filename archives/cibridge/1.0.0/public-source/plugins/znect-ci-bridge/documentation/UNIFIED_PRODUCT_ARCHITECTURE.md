# Znect CI Bridge — один продукт, два режима
Решение пользователя после этапа 5: не две пользовательские версии, а единый продукт с общим номером версии, двумя независимыми способами подключения. Standard и MCP остаются техническими компонентами, не отдельными продуктами. Предыдущие документы описывают их внутреннее разделение, при конфликте действует этот документ.
 
## Пользовательский опыт
Один бренд, общий номер версии, панель Connection modes. Без MCP — Worker REST, dashboard, webhook history, ручной export, будущий Forge. С MCP — Node STDIO / local HTTP / OAuth HTTPS, инструменты ИИ. Можно включить оба, не переключая или отключая другой. На каждом HTTP runtime есть одна общая панель; Standard предоставляет полную диагностическую веб-панель, MCP — страницу состояния и переход в Standard, если он настроен. Для диагностики MCP используется MCP-клиент. Не выдавать эту страницу за OAuth login или полнофункциональный MCP-клиент.
 
## Взаимная видимость
Оператор задаёт необязательный MCP_PEER_ORIGIN (Standard) и STANDARD_PEER_ORIGIN (MCP HTTPS), только clean HTTPS origin без пути, query или credentials. Панель открывает другой режим по ссылке и по явной кнопке проверяет только GET /health с credentials:omit, redirect:error, timeout. CSP разрешает только свой origin и настроенный peer. CORS разрешается только точному настроенному peer на public health; /mcp OAuth и REST token никогда не переносятся. При отсутствии взаимной CORS конфигурации показывается not verified, а не offline. STDIO без веб-интерфейса; локальный HTTP остаётся loopback.
 
## Три независимых уровня
1. Public /health: bridge identity, version, active mode, transport, availability; не доказательство подключения провайдера или клиента.
2. Authenticated GET /api/v1/bridge или MCP get_bridge_info: текущий запрос авторизован на этом runtime (STDIO: доверие локальному процессу, а не отдельная OAuth-аутентификация). get_status отдельно проверяет реальный CircleCI scope.
3. Только реальный tools/call в конкретном AI-клиенте подтверждает его подключение. Нельзя определить чужую сессию ChatGPT из health/REST или показывать фиктивный статус.
 
## Компоненты и релиз
Единая версия кандидата 1.0.0; выпуск только после приёмки. Отдельный публичный режим описан в PUBLIC_SESSIONS.md. Два изолированных lockfile и staging по-прежнему обязательны: пользователю не нужно устанавливать MCP для REST или Cloudflare для MCP. Единый source staging: `node scripts/stage-product.mjs /absolute/new-directory` формирует PRODUCT.json, standard/, mcp/, документацию и SHA256SUMS. Проверяется совпадение версии product/runtime manifests/locks. Это единый комплект исходников для выбора одного или обоих режимов, не готовый релиз; зависимостей, credentials и deployment нет. Не смешивать secrets, не использовать public proxy и не менять production. Legacy комбинированный Worker сохраняется до миграции. Live peer/CircleCI/ChatGPT и Android UI ещё требуют приёмки.
