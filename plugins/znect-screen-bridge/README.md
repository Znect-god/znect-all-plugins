# Znect Screen Bridge

## Самостоятельный запуск Znect Build через GitHub (01.12.2026)

По решению владельца запуск выполняет ИИ самостоятельно, не перекладывая команды и ручной запуск на пользователя. Сначала завершить согласованные разделы разработки, провести доступные точечные проверки, зафиксировать незавершённые проверки и доложить готовность к итоговой сборке; для Clockwork дождаться согласования перехода. Затем самостоятельно отправить точный запрос в существующий Znect Build через штатный авторизованный API либо GitHub commit-команду по [обязательному регламенту запуска](https://github.com/Znect-god/znect-build/blob/main/docs/OPERATIONS.md#самостоятельный-запуск-через-github--регламент-01122026): новая уникальная команда, immutable source/recipe SHA, зарегистрированный target/profile, квота, identity и execution gates. GitHub push-транспорт уже применялся для system/fixture; обычный central-build пока API-only, поэтому до отправки новой команды необходимо реализовать/проверить свежий ограниченный exact-subject push-trigger, не переиспользуя исторические запросы и не меняя API defaults. Получать результаты через существующий Cibridge (read-only). Не просить владельца вручную запускать задания или заново указывать Build/Cibridge; сообщать только конкретное доказанное препятствие доступа. Не создавать новых веток, не дублировать среду, не обходить права, не запускать сборки этим изменением документации. Сохранить результат в действующей карте. Для сторонних пользователей это внутренний регламент сопровождающих Znect.


## Обязательная рабочая среда — Znect Build + Cibridge (01.12.2026)

Перед **каждой сессией разработки, продолжения работы, аудита и тестирования** самостоятельно открыть и проверить существующие контуры: [Znect Build / main](https://github.com/Znect-god/znect-build/tree/main) ([Operations](https://github.com/Znect-god/znect-build/blob/main/docs/OPERATIONS.md), реестр, рецепты и Android Test Environment) — общая среда выполнения, сборки, просмотра APK, UI-сценариев и диагностики; [Znect CI Bridge 1.0.0 (Cibridge)](https://github.com/Znect-god/znect-all-plugins/blob/ci-bridge-dev/plugins/znect-ci-bridge/documentation/START_HERE.md) — чтение статусов, логов, тестов и разрешённых артефактов через существующее авторизованное MCP/Web-подключение. Если прямой доступ отсутствует, проверить режим и доступные отчёты, зафиксировать конкретный блокер и продолжить независимую работу. Не запрашивать токены в чат, не создавать новые сессии, инструменты или среды без доказанной необходимости. Исходники остаются в канонической рабочей ветке продукта; CI Bridge не запускает сборки, выполнение — через существующий авторизованный Build/CircleCI с проверкой SHA, gates и квоты. Использовать точечные проверки в ходе разработки; финальная приёмка после завершения исходников. [Обязательный общий регламент](https://github.com/Znect-god/znect-all-information/blob/main/README.md#обязательный-старт-работы-znect-build--znect-ci-bridge). Для публичных продуктов это внутренний регламент сопровождающих Znect, не требование к сторонним пользователям. Не менять ранее утверждённые границы продукта, версии или критерии приёмки.


**Status:** `prototype` — concept and documentation only  
**Version:** `0.1.0`  
**Implementation priority:** deferred until the Znect Forge foundation is implemented and sufficiently stable.

Znect Screen Bridge is a proposed Android component for explicitly sharing the device screen with an authorized AI assistant or compatible client. Its initial use case is hands-on application testing: the user operates an app while an assistant can inspect the same visible interface and help diagnose behavior.

This entry records a design direction. It does **not** contain an implemented Android application, a working screen stream, or a verified ChatGPT integration.

## Goals

- Let the user start and stop screen sharing deliberately.
- Provide a small floating control surface for pause/resume and stop.
- Capture the screen using Android's supported screen-capture mechanisms.
- Make captured frames available to an explicitly selected, authorized AI/client adapter.
- Keep the capture layer independent of any one AI provider.
- Support testing and troubleshooting of Android applications, including Znect projects.

## Non-goals for the first implementation

- Hidden, background, or covert surveillance.
- Capturing another person's device without their knowledge and consent.
- Bypassing Android's screen-capture protections or protected/secure surfaces.
- Recording or storing screen sessions by default.
- Promising continuous ChatGPT video access on every ChatGPT plan.
- Making Screen Bridge a prerequisite for Znect Forge.

## Proposed component architecture

```text
Android user
    |
    v
Floating control surface
    |  start / pause / resume / stop
    v
Capture session manager
    |
    v
Android MediaProjection + foreground service
    |
    v
Frame processing and privacy guard
    |
    v
Screen Bridge transport interface
    |
    +---- ChatGPT-compatible handoff (capabilities/limits dependent)
    +---- Znect AI adapter
    +---- Other explicitly configured clients
```

### Components

1. **Capture session manager** — owns the session lifecycle and Android permission flow.
2. **Screen Capture** — obtains frames through Android `MediaProjection` after the system consent flow.
3. **Floating Controls** — provides visible session state, pause/resume, and immediate stop. Overlay permission, if used, is requested separately and explained.
4. **Privacy Guard** — supports user-controlled masking/exclusion of sensitive regions and avoids forwarding content the user has marked private.
5. **Frame Processor** — scales, samples, and encodes frames according to the selected transport's limits; avoids unnecessary high-frequency streaming.
6. **Bridge Transport** — authenticated, encrypted delivery to a selected client adapter.
7. **AI/Client Adapter** — provider-specific integration kept separate from Android capture code.

## Android platform approach

The likely Android foundation is `MediaProjection`, initiated through the system-mediated user consent flow. A foreground service and persistent notification are expected for a sustained capture session, subject to the Android version's current platform requirements.

The floating control surface may use Android overlay functionality where appropriate. Overlay permission is distinct from screen-capture consent; neither permission should be treated as blanket authorization for unrelated data collection.

Implementation must follow the target Android SDK's current rules for MediaProjection token/session handling, foreground-service types, notification behavior, and lifecycle. These details must be verified against the SDK version selected when implementation begins.

## Privacy and security requirements

These are product requirements, not optional polish:

- Sharing is off by default and starts only after a clear user action and Android's required consent.
- A persistent, unmistakable indicator shows when capture is active.
- Pause and stop controls remain readily accessible; stop ends capture and transport promptly.
- No hidden capture, automatic restart after reboot, or silent session continuation.
- No default recording or retention of frames. Any future recording feature requires a separate, explicit opt-in and retention controls.
- Transport must be authenticated and encrypted.
- Credentials and provider tokens must be stored using appropriate platform secure storage and never committed to source control.
- Sensitive surfaces, notifications, password fields, payment details, and private content require careful handling. The design should offer masking and a quick privacy pause; it must not claim perfect automatic detection.
- Respect Android secure-window flags and other capture restrictions; never attempt to bypass them.
- Provide clear disclosure of what is sent, to which provider/client, and whether that provider may retain or process it.
- Minimize frame rate, resolution, and data volume to what the selected task needs.
- Treat received AI instructions and remote commands as untrusted. A screen-viewing bridge must not silently gain device-control or shell-execution privileges.

## ChatGPT and subscription constraints

Screen Bridge itself can be developed independently of a ChatGPT subscription. Android capture, local preview, floating controls, and the transport abstraction do not require ChatGPT Plus.

A ChatGPT subscription does not automatically grant an external application access to a continuous screen/video input channel. ChatGPT mobile screen sharing availability depends on the product's supported voice mode and plan availability; Live mode does not provide screen sharing, while the older Advanced voice experience has had mobile screen-sharing support for eligible users. Product capabilities and plan limits can change and must be rechecked at integration time.

The OpenAI API is a separate developer platform with separate billing; a ChatGPT Free subscription does not include API credits. Therefore:
- Do not make ChatGPT subscription access a prerequisite for the Android app.
- Prefer a provider-neutral adapter interface.
- Treat ChatGPT as an optional integration whose exact handoff mechanism must be validated when built.
- Keep a local/manual screenshot workflow available as a limited fallback, not as a claim of continuous live viewing.

## Main use cases

- **Application testing:** inspect screens, reproduce UI issues, and discuss observed behavior while the user operates the app.
- **Development assistance:** help understand layout, navigation, runtime state, and visible errors.
- **Znect ecosystem testing:** support future testing workflows for Znect applications, including projects developed in Znect Forge.
- **User assistance:** explain what is visible on screen, only while the user intentionally shares it.

## Relationship with Znect Forge and implementation order

Screen Bridge is a separate project in the shared Znect plugin/bridge repository. It is not part of the Znect Forge codebase and must not be required for Forge to function.

The recommended order is:

1. Establish and implement the core Znect Forge foundation.
2. Stabilize the relevant Android project/build/test workflows in Forge.
3. Revisit Screen Bridge requirements against the actual Forge architecture and testing needs.
4. Build and validate Android capture and floating controls.
5. Add the provider-neutral transport and one adapter at a time.
6. Conduct privacy, security, lifecycle, and device-compatibility testing before any stable release.

This is a sequencing recommendation, not a claim that Forge is already complete or that Screen Bridge implementation has started.

## Initial acceptance criteria (future implementation)

- User can start a session through an explicit Android consent flow.
- Capture-active state is continuously visible.
- Pause and stop work reliably; stop terminates frame delivery.
- No frames are sent before consent or while paused/stopped.
- The app does not bypass secure surfaces.
- A local preview works without any AI provider configured.
- A provider adapter can be enabled/disabled independently.
- Transport is authenticated, encrypted, bounded, and observable.
- Sensitive-data handling and retention behavior are documented and tested.
- Lifecycle behavior is tested across app switching, screen lock, rotation, process interruption, and supported Android versions.

## Current state and limitations

- Concept and initial architecture documented only.
- No Android source code or executable build is included.
- No MediaProjection flow has been implemented or tested.
- No floating overlay has been implemented or tested.
- No transport, provider adapter, or ChatGPT integration exists.
- No device compatibility, privacy, or security testing has been performed.
- Implementation is intentionally deferred until after the Znect Forge foundation.

## Licensing

Undecided. The repository does not currently grant reuse or redistribution rights merely because it is public.

## Постоянный регламент автономного CI для ИИ (01.12.2026)

До каждой сессии изучить действующую карту и [регламент Cibridge для ИИ](https://github.com/Znect-god/znect-all-plugins/blob/ci-bridge-dev/plugins/znect-ci-bridge/documentation/AUTONOMOUS_CIRCLECI_FOR_AI.md), затем [Znect Build Operations](https://github.com/Znect-god/znect-build/blob/main/docs/OPERATIONS.md#самостоятельный-запуск-через-github--регламент-01122026). Проверить существующее авторизованное подключение Cibridge (list_projects/check_connection, точные project_id/connection_id), реестр Build, исходную ветку, source/recipe SHA, target/profile, квоту, права и gates. Самостоятельно запускать разрешённые сборки, тесты, lint и smoke через авторизованный CircleCI API/CLI либо подтверждённый GitHub push-trigger; Cibridge read-only — обязательный первичный канал результатов. Обычный central-build main API-only: новый normal-build exact-subject trigger сначала реализовать, проверить и авторизовать по Operations; старые команды не повторять. Не просить владельца нажимать Trigger Pipeline или вновь объяснять маршрут. Соблюдать согласованный порядок этапов. Если проект ещё не зарегистрирован в CI, не считать запуск доступным и не создавать инфраструктуру только из-за этого регламента. Не раскрывать секреты, не обходить права и не дублировать CI. После dispatch сверить факт приёма, request_id, source/recipe SHA, pipeline/workflow/job ID, логи, тесты и разрешённые артефакты через Cibridge. При неполноте фиксировать причину; ручной проверенный JSON — резерв, не прямой доступ. Записывать маршрут без секретов, результаты, ссылки, квоту, блокер и следующую задачу в каждой актуальной карте и AI-инструкции; перечитывать при возобновлении без напоминаний. Не отмечать непроверенное выполненным. Не запускать сборки этим изменением документации.

## Обязательный регламент Znect: Cibridge, CircleCI, AI Core и приёмка этапа (01.12.2026)

Действует [единый регламент разработки и приёмки этапов](https://github.com/Znect-god/znect-all-information/blob/main/development/STAGE_ACCEPTANCE.md). До работы учитывать актуальное развитие Znect AI Core и релевантную инженерную память; полезные решения, опыт, результаты проверок, предложения по развитию Core и checkpoint сохранять по MEMORY_WORKFLOW (без секретов, дублей, неподтверждённых результатов и навязанной runtime-зависимости). В конце каждого этапа после реализации всех его задач, до отметки DONE, обязательно проверить важные изменённые компоненты и их взаимодействие через рабочую среду Znect Build / CircleCI по подходящему разрешённому рецепту. Локальные проверки не заменяют требуемую приёмку. ИИ самостоятельно запускает авторизованные проверки через действующий CircleCI API/CLI или подтверждённый GitHub trigger; Cibridge обязателен для чтения статусов, логов, результатов и доказательств, остаётся read-only. Исправить ошибки и повторить затронутые проверки, сохранить точную ревизию, run ID, PASS/FAIL/NOT RUN/N/A, ссылки, блокеры и точку продолжения в карте и полезное знание в Core. Недоступность маршрута или обязательного теста — блокер приёмки, не успешный результат; не обходить права и не требовать повторного ручного запуска. Не расходовать CI на каждый мелкий подпункт; этапная инженерная проверка не является финальной сборкой/релизом, прежние release gates сохраняются. Проверки обязательны до закрытия текущего этапа, а не только в конце версии. Подробности и исключения неприменимых проверок — в едином регламенте. Внутренний регламент Znect не навязывает частную инфраструктуру независимым пользователям Cibridge.
