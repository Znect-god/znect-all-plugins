# Znect CI Bridge 1.0.0 — публичный доступ

**Настройка через ИИ / AI setup:** [Znect AI Template](../templates/znect-ai/README.md) · [README FOR AI](../templates/znect-ai/README_FOR_AI.md). Передайте инструкцию своему ИИ; он адаптирует шаблон под ваш клиент и разрешённые проекты. / Give these instructions to your AI assistant; configure your own secure connection.

## Что даёт инструмент

CIBridge помогает разработчикам быстро понять, что происходит со сборками CircleCI: какие прошли, какие завершились ошибкой, почему не запустилась сборка и какие сведения доступны для диагностики. Вместо ручного копирования логов можно подготовить понятный JSON-отчёт для ИИ и самостоятельно проверить его перед передачей.

## Что это такое

Znect CI Bridge — независимый мост между CircleCI, браузером и совместимыми MCP-клиентами. Он работает на чтение с вашими собственными проектами, не запускает и не изменяет сборки. Для обычного веб-доступа не требуется установка приложения, настройка MCP или подписка на ИИ.

**[Открыть CI Bridge](https://znect-ci-bridge-public-candidate.znect699.workers.dev/)**

## Как пользоваться

1. Создайте персональный API-токен в настройках своего аккаунта CircleCI.
2. Откройте основную страницу моста, укажите токен, найдите организацию и выберите нужные проекты.
3. Создайте временную сессию либо сохраните независимые Web/MCP-ключи.
4. Откройте «Без MCP» или «MCP». Выберите проект и сборку; просматривайте доступные этапы, логи и поддерживаемые текстовые артефакты.
5. Для передачи сведений ИИ без MCP сохраните краткий или расширенный отчёт и приложите его вручную. Для совместимого внешнего MCP-клиента укажите HTTPS-адрес /mcp и отдельный MCP-ключ в настройках клиента, если он поддерживает статический Bearer-токен. Не отправляйте токены в чат.
6. В разделе сохранённых подключений можно экспортировать настройки без ключа либо сохранить зашифрованное подключение с ключом. Для восстановления выберите файл, введите пароль и нажмите «Импорт файла / восстановить доступ».

[Подробная инструкция](START_HERE.md) · [Сохранённые подключения](SAVED_CONNECTIONS.md)

## Журнал изменений — 1.0.0

- Добавлено: независимые режимы Web и MCP, поиск проектов, временные и сохранённые подключения, светлая/тёмная темы, русский и английский интерфейс.
- Добавлено: экспорт кратких и расширенных отчётов для ИИ, сохранение настроек и зашифрованных файлов доступа.
- Исправлено: совместимость прежних ключей, получение списков артефактов и чтение поддерживаемых текстовых файлов, восстановление подключения из файла.
- Улучшено: обработка ошибок, отображение неполных данных, разделение пользовательских подключений и защита ключей.

Проверено: 576 автоматических тестов, 20 проверок авторизации и 17 проверок изолированной пользовательской сессии. Владелец проекта подтвердил работоспособность проверенного сценария восстановления файла на Android и принял внешний вид.

## Важные ограничения

Временное подключение действует 1 час или 7 дней при явном выборе запоминания. Независимые сохранённые Web/MCP-подключения с согласия пользователя хранят API-токен и выбранные проекты в зашифрованном виде на сервере до удаления соответствующего подключения. Удаление активной записи не означает немедленного удаления резервных копий провайдера и не отзывает исходный токен CircleCI. [Техническое описание хранения и удаления](PUBLIC_SESSIONS.md#current-candidate-200--actual-retention-and-security-boundaries).

CircleCI может возвращать неполные данные; мост явно сообщает об этом. Поддерживаются разрешённые текстовые артефакты, а не произвольное скачивание бинарных файлов. Прямой MCP требует совместимого клиента; публичный мост не предоставляет OAuth, подключение непосредственно из ChatGPT не подтверждено. Web-отчёты передаются вручную. Действуют квоты сервиса и условия провайдеров.

Текущие исходники предоставляются по [ZNCL-1.1](../LICENSE.md): некоммерческие изменения, бесплатное распространение и публичный хостинг разрешены при сохранении лицензии, указании первоначального автора и [ссылки на поддержку](https://github.com/Znect-god/znect-all-plugins/blob/main/SUPPORT.md). Незначительные модификации распространяются с явной пометкой происхождения; новое самостоятельное название допустимо при доказуемых существенных улучшениях (§ 3.1). Пожертвования добровольны. Коммерческое использование требует письменного разрешения. Это не заявление о независимом аудите безопасности или юридической проверке распространения. Стабильный GitHub-релиз исходников пока не опубликован.

## Поддержка автора

Если вы считаете этот проект полезным, вы можете поддержать его дальнейшее развитие, а также развитие других проектов Znect. Поддержка исключительно добровольная, не требуется для использования и не предоставляет дополнительных прав или функций.

[Поддержать автора / Support the author](../SUPPORT.md)

---

# Znect CI Bridge 1.0.0 — public access

CIBridge helps developers understand CircleCI build results, inspect available jobs, logs and supported text artifacts, and prepare reviewed JSON reports for AI assistants. It is a read-only bridge between your own CircleCI projects, a browser and compatible MCP clients.

**[Open CI Bridge](https://znect-ci-bridge-public-candidate.znect699.workers.dev/)**

**Quick start:** create a personal CircleCI API token, find and select projects on the main page, create a temporary session or save independent Web/MCP keys, and open the desired mode. In Web mode, manually attach a reviewed AI report. For a compatible external MCP client, configure its HTTPS /mcp endpoint with the separate Bearer MCP key. Never send tokens in chats. Save settings without a key or use a password-protected encrypted connection file to restore access.

**What's new:** independent Web/MCP modes, project discovery, isolated sessions, bilingual UI and themes, AI reports, settings and encrypted access-file export/import; repaired legacy-key compatibility, artifact listings and text downloads, and file-based restoration. 576 automated tests, 20 live authentication checks and 17 isolated-session checks passed. The maintainer accepted the UI and confirmed the tested Android restoration flow.

**Limitations:** partial CircleCI data is explicitly marked; only supported diagnostic text artifacts are retrieved. External MCP requires a compatible static-Bearer client; public OAuth and a direct ChatGPT connection are not verified. Manual JSON handoff remains available. Service/provider quotas apply. Current source is under [ZNCL-1.1](../LICENSE.md): non-commercial modification, redistribution and public hosting subject to attribution and the permanent support link; Minor cosmetic forks must be identified as unofficial modifications; new standalone product identity requires documented, demonstrable substantial improvements under section 3.1. Original attribution and support remain mandatory. Stable package and rights verification remain pending.

[Detailed guide](START_HERE.md) · [Saved connections](SAVED_CONNECTIONS.md)

**Support the author:** entirely voluntary, with no change to access, features or licensing. [Support Znect](../SUPPORT.md).

## 01.12.2026 — Autonomous AI workflow (source update, not deployed)

[Mandatory AI workflow / Регламент ИИ](AUTONOMOUS_CIRCLECI_FOR_AI.md): persist and reuse authorized CircleCI dispatch and Cibridge diagnostics in every active roadmap and AI instruction, after one-time setup. Bridge remains read-only; user-owned CI only. New RU/EN copied prompt is in development source b219dab3; direct clipboard fixture 4/4 passed; full engineering gate blocked by critical dependency audit (run 46604737131). Do not advertise a live update until the exact revision has passed and its deployment is verified.

## 01.12.2026 — Cibridge 1.0.0: autonomous AI workflow, accepted public update (no version bump)

**Source:** [16e293eab69e6522392627084ba4090f30ac4dc9](https://github.com/Znect-god/znect-all-plugins/commit/16e293eab69e6522392627084ba4090f30ac4dc9). **Engineering:** [46609112382](https://github.com/Znect-god/znect-all-plugins/actions/runs/46609112382), all four jobs passed, 47 Vitest suites / 579 tests, 63 relay tests, independent Standard/MCP and generated packages verified, npm audit 0 vulnerabilities at inspection. Local Worker Chromium/fixture browser acceptance passed, including session preservation, native key clipboard and restoration. AI tutor regression 4/4. The earlier cross-spawn audit and packaging syntax blockers are resolved; prior failed evidence remains history.

**Public rollout:** request cibridge-ai-workflow-20261201-01, request-only commit 69eb3061056aaae80adb3d3082a604cd9688e91b, [control run 46610021771](https://github.com/Znect-god/znect-all-plugins/actions/runs/46610021771). Active Cloudflare version dbcf1693-628f-4ffd-b8ec-33242fccc2d8, previous version 86997b16-f5df-468b-aa66-4d2d6cb1c1bc retained for compatible rollback. Bindings preserved; candidate HTTPS health 200, status ok, legacy_backend available, exact configured_source_sha. Existing original Worker not redeployed. No new runtime keys, user-session migration, token rotation, new branch, version bump or release tag.

**Hosted acceptance:** request cibridge-ai-workflow-live-20261201-02, commit ae79c1f8fd39fa46a040c6919095f16af46b61ce, [run 46610301350](https://github.com/Znect-god/znect-all-plugins/actions/runs/46610301350), 20/20 checks passed, live_complete=true: project discovery, scoped Web and MCP reads, saved keys, restored access, existing legacy keys, anonymous/wrong-mode denial. All four temporary test resources confirmed removed. No actual product CircleCI build dispatched by these tests. No fresh native Android device test or external AI client installation. Actual live UI clipboard not independently repeated on Android; exact source and fixture checks plus deployed version verified.

**Mandatory developer use:** [AUTONOMOUS_CIRCLECI_FOR_AI.md](AUTONOMOUS_CIRCLECI_FOR_AI.md) is present in the copied RU/EN guide, AI template and distribution packages. On first use the AI inspects project documentation, records the verified CircleCI dispatch route and mandatory Cibridge read-only result channel in each active roadmap / AI working instruction, and reuses them on every resumed session. The AI executes already-authorized builds/tests/lint/smoke through an existing verified VCS trigger or separate authorized CircleCI API/CLI, without repeated manual owner commands. Bridge keys are not write/dispatch credentials. For Znect Build ordinary main build remains API-only; a fresh bounded GitHub command must be prepared/validated under Operations before the approved product dispatch. No claim of direct CircleCI execution inside Cibridge or universal external-client access. For Clockwork, resume development P0; no final build before agreed completion.

[Open Cibridge](https://znect-ci-bridge-public-candidate.znect699.workers.dev/) — current hosted public candidate. Product version remains 1.0.0; this is a verified functional/documentation update, not a new numbered release.
