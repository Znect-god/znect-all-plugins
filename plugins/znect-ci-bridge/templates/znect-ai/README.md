# Znect AI — универсальный шаблон / Universal template

**Для ИИ / For AI: сначала прочитать / read first [README_FOR_AI.md](README_FOR_AI.md).** [AGENTS.md](AGENTS.md) — указатель для совместимых coding agents.

Версия шаблона: 0.1.0. Это заготовка для подключения собственного CI Bridge, а не готовый сервис, не модель ИИ и не обещание совместимости с каждым клиентом. В ней нет пользовательских токенов, аккаунтов или выбранных проектов.

## Передайте папку или архив своему ИИ

> Настрой этот шаблон Znect AI под мой клиент и мои проекты. Сначала проверь, какие транспорты и схемы аутентификации поддерживает клиент. Используй выбранный мной доверенный адрес CI Bridge; если адрес неизвестен, спроси его. Замени адрес-заглушку `https://bridge.example.invalid/mcp` в конфигурациях `mcp.json` и `.mcp.json`. Сохрани ключ исключительно в защищённых настройках подключения клиента, а не в файлах или чате. Проверь доступность инструментов, вызови `list_projects`, затем выбери нужный проект и проверь `check_connection` или `get_status` по фактической схеме. Используй идентификаторы из ответов сервера, а не придуманные. Покажи результат подключения и конкретные ограничения. Если MCP недоступен, предложи штатный Web-отчёт. Не меняй проекты или права доступа через read-only CI Bridge. Для действий в проектах используй отдельные явно разрешённые пользователем интеграции.

## Файлы

- `plugin.json`, `.codex-plugin/plugin.json` — примеры манифестов для совместимых клиентов.
- `mcp.json`, `.mcp.json` — примеры конфигурации удалённого MCP; адрес `.invalid` намеренно не работает.
- `skills/znect-workflows/SKILL.md` — правила подключения, выбора проекта, диагностики и разграничения прав.

ИИ может адаптировать структуру под требования конкретного клиента. Не устанавливайте неизменённый шаблон. Укажите адрес своего CI Bridge в обеих конфигурациях, если клиент использует обе. Если клиент требует иную схему авторизации, не подменяйте её незащищённым способом; проверьте совместимость. Публичный CI Bridge может использовать отдельный MCP-ключ; его Web-ключ не является взаимозаменяемым. OAuth не следует считать доступным без проверки конкретного сервера.

## Проверка готовности

1. Адрес выбран пользователем и относится к доверенному сервису. Ключ отсутствует в исходниках и архиве.
2. Клиент подключился, список инструментов доступен, каталог проектов реально получен.
3. Проверка соединения выбранного проекта и чтение конкретной сборки подтверждены. Недоступные проекты не обходятся.
4. Отчёт содержит фактические результаты; ошибки авторизации и неполные данные указаны явно.

Шаблон не запускает сборки, не отменяет их, не изменяет репозитории и не предоставляет доступ к облаку. Дополнительные модули для таких действий требуют отдельного подключения и разрешений пользователя. Публикация шаблона не публикует приватный Znect AI и не меняет настройки существующих пользователей. Публичный шаблон входит в область [ZNCL-1.1](../../LICENSE.md): некоммерческое изменение и распространение разрешены при сохранении авторства, лицензии и [ссылки на поддержку первоначального автора](https://github.com/Znect-god/znect-all-plugins/blob/main/SUPPORT.md). Приватный Znect AI/Core не входят в область этой лицензии.

## English quick start

Give this template to your AI assistant: "Adapt Znect AI to my client and my own CI Bridge. Check the client's remote HTTPS MCP and secure Bearer authentication support. Ask for my trusted bridge endpoint if unknown. Replace the .invalid placeholder in both MCP examples, and configure my existing MCP key only in the client's secure connection settings. Do not ask for secrets in chat or store them in files. Discover my authorized projects with list_projects and validate the selected connection before reading CI runs or logs. Use the actual tool schemas, preserve project isolation, and report any failure. If MCP is unsupported, use a reviewed Web report. Do not perform write actions through the read-only bridge; use separate explicitly authorized integrations." This is a configuration starter, not a connected app or a guarantee of client compatibility.


## Full instructions / Полная инструкция

Read [README_FOR_AI.md](README_FOR_AI.md) for all modes, authorized CI dispatch, diagnostics and recovery. / Полная инструкция для ИИ: [README_FOR_AI.md](README_FOR_AI.md). The template version is independent of bridge version 2.0.
