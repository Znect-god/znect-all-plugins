# Znect Build CircleCI project connection

Znect Build is the development and central recipe repository. CircleCI executes its checks and the opt-in exact-SHA CI Bridge validation workflow. CI Bridge observes those runs through the same read-only CircleCI API v3 adapter used for other registered projects; there is no separate Znect Build provider or GitHub Actions connection.

## Runtime registry configuration

Append this project to the existing JSON value supplied through `ZNECT_PROJECT_REGISTRY`; do not replace other registered projects:

```json
{
  "id": "znect-build",
  "name": "Znect Build",
  "repositories": [
    { "fullName": "Znect-god/znect-build" }
  ],
  "components": [],
  "connections": [
    {
      "id": "circleci-main",
      "provider": "circleci",
      "projectSlug": "gh/Znect-god/znect-build"
    }
  ]
}
```

Use the exact project slug shown by CircleCI. The registry accepts the explicitly supported `gh/` and `github/` GitHub slug forms. A configured entry does not prove live connectivity; provider availability remains `not_checked` until a successful authenticated read probe.

The Worker requires its existing server-side `CIRCLECI_TOKEN` for CircleCI reads and a separate `WEB_ACCESS_TOKEN` for the private Browser JSON API. Do not add `ZNECT_BUILD_GITHUB_TOKEN`; the GitHub Actions-based provider has been removed. Keep all token values out of the registry, source files, reports, URLs and chat.

## Browser API

Use the generic project-scoped CircleCI endpoints:

- `GET /api/v1/status?project_id=znect-build&connection_id=circleci-main`
- `GET /api/v1/runs?project_id=znect-build&connection_id=circleci-main&limit=10`
- `GET /api/v1/runs/{run_uuid}?project_id=znect-build&connection_id=circleci-main`
- `GET /api/v1/diagnostics/{run_uuid}?project_id=znect-build&connection_id=circleci-main`
- `GET /api/v1/report?project_id=znect-build&connection_id=circleci-main&run_limit=10&event_limit=20&after=0`

The run UUID is the CircleCI API v3 run identifier. Do not substitute the CircleCI pipeline ID, workflow ID, job ID, or legacy v1.1 build number. Use the returned workflow/job references to inspect the validation job and its artifacts.

## Validation manifest

The Znect Build CircleCI exact-SHA workflow stores `ci-bridge-validation-manifest.json` and `resolved-source-sha.txt` as job artifacts. Use the generic CircleCI artifact listing and bounded artifact retrieval methods to inspect the manifest after ownership checks. The manifest records source SHA, recipe SHA, validation commands and CircleCI pipeline/workflow/job identity. Pipeline ID and API v3 run UUID are different identifier types.

## Safety and current gate

- CircleCI reads from CI Bridge are GET-only.
- CI Bridge does not trigger, retry, cancel, approve or modify CircleCI pipelines or project settings.
- The exact-SHA validation workflow defaults to disabled and requires an explicit CircleCI pipeline parameter.
- The recipe performs dependency installation, high-severity audit, TypeScript/Vitest checks, smoke-script syntax validation and Wrangler dry-run only.
- No deploy, signing, publishing, Preview or Production operation is part of this workflow.
- CircleCI project connectivity, free-plan quota availability and live manifest retrieval remain unverified. No pipeline has been triggered by this documentation change.

## Autonomous CircleCI / обязательный регламент ИИ (01.12.2026)

Обязательный [регламент автономного CI для ИИ](AUTONOMOUS_CIRCLECI_FOR_AI.md): записать маршрут запуска и правила Cibridge во всех актуальных картах и AI-инструкциях; перечитывать при возобновлении. Cibridge read-only, запуск через отдельный авторизованный CircleCI API/CLI или проверенный GitHub push-trigger. Без повторных ручных команд владельца в разрешённом объёме. Mandatory for AI developers: persist and reuse the verified dispatch route and read-only Cibridge evidence workflow in active roadmaps and AI instructions. Не считать подготовку документа реальным запуском.


## 03.12.2026 — окончательная структура Cibridge 2.0

Прямое решение владельца: единственная каноническая ветка `ci-bridge-2.0`, содержащая все исходники, lockfiles, варианты Standard/MCP/Combined/Public, конфигурацию, тесты, аудит безопасности, CI и защищённые инструменты развёртывания, документацию и историю. Историческая точка консолидации `1fe12ca5cafde221b390b6e7255ac5ba0eb4afb9` сохраняется предком. Старые названия в исторических разделах относятся к прежним ревизиям и НЕ являются рабочими маршрутами. В main только общая документация и архивные снимки; не вести вторую разработку. Git не поддерживает вложенные ветки под существующим ref; эксперименты по умолчанию в каталогах этой ветки, дополнительные временные refs только при необходимости и с последующим объединением, без постоянных параллельных реализаций. Секреты и приватные отчёты остаются в защищённых хранилищах.

Перенос workflow/CI gates на точную ветку ci-bridge-2.0, без wildcard и без автоматического deployment: Cloudflare control пропускает создание ветки, требует существующее protected environment znect-cloudflare и явную переменную репозитория ZNECT_CIBRIDGE_CONTROL_BRANCH=ci-bridge-2.0 после проверки/переноса внешних привязок; старый request заменён безопасным inspect-hold. Исторические grants из предыдущих операций не повторять; проверки старых CI SHA принадлежат прежним веткам и не являются новым разрешением. Pilot bootstrap остаётся историческим механизмом, до переноса Cloudflare Git integration не запускать; текущий пилот не изменён. Существующий manifest provenance v1 проверяет исторический source_ref ci-bridge; для новой ветки отдельный проверенный центральный рецепт/receipt обязателен, не расширять доверие автоматически. Build registry identity and candidate policy должны быть согласованы отдельно без выдачи новых прав. Live 1.0.0, проверенный неактивный 2.0.0 b6990ee0, old-only lease 6ca95d01 сохранены; не повторять upload/preview. Новая CI-ревизия требует инженерной проверки. Внешние environment/Cloudflare ветки не подтверждены через доступный интерфейс; это блокер live cutover, а не повод обходить защиту.
