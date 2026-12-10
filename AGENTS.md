# Znect maintainer instructions — CI Bridge 2.0

## 10.12.2026 — реорганизация веток завершена

Владелец удалил четыре устаревшие ветки. GitHub API подтвердил 7 оставшихся refs: ci-bridge-2.0, ci-bridge-experimental (оба на 152b047670992e2d53a62f3e89a628d0720f906f на момент проверки), main (9ae23b509), plugins, file-bridge, file-bridge-experimental, feature/znect-screen-bridge-foundation. Четыре удалённые refs отсутствуют; остальные продукты не изменены. Архивные Git trees сверены; уникальная история dev закреплена в main. Внешние привязки не полностью доступны через connector; функциональная облачная проверка остаётся отдельной задачей. Не восстанавливать удалённые ветки. 2.0 — единственный рабочий исходник; experimental — резерв, синхронизировать перед экспериментом. Облачные версии/rollback не удалялись.


## 10.12.2026 — актуальное решение владельца: структура веток CI Bridge

Только для CI Bridge: `ci-bridge-2.0` — единственная рабочая ветка и источник развёртывания; `ci-bridge-experimental` — единственная резервная ветка экспериментов над 2.0 (синхронизировать с рабочей перед началом эксперимента, не развёртывать в production, после проверок интегрировать результаты в 2.0); `main` — общий каталог, документация и архивы. Новых веток не создавать. Остальные проекты и их ветки не менять. Устаревшие `ci-bridge`, `ci-bridge-dev`, `deploy/cibridge-pilot-verified`, `work/cibridge-setup-wizard` предназначены к удалению после проверки внешних привязок; это не отключение облачного сервиса и не отмена release gates. Старый снимок experimental сохраняется в архиве. 3.0 остаётся только backlog. Решение заменяет прежнюю очередь удаления experimental от 07.12.

Аудит 10.12: четыре удаляемых refs совпадают с архивными деревьями; 6 уникальных коммитов dev уже сохранены прямым родителем main-коммита a3d7694268773f5c0f7ad65d84adc51f22407da5. Нет открытых PR и активных GitHub Actions на момент проверки. Build registry указывает ci-bridge-2.0; доступные активные GitHub workflows не требуют прежних веток. Внешние Cloudflare/GitHub environment branch policies полностью не проверены (connector не предоставил environments); удаление refs через имеющийся GitHub connector недоступно. Не считать удаление выполненным до фактической проверки списка веток.

## Current owner instruction: version freeze (07.12.2026)

## 10.12.2026 — обязательная профилактика AI-R15

Перед новым подключением читать [универсальную инструкцию](plugins/znect-ci-bridge/README_FOR_AI.md) и [журнал](plugins/znect-ci-bridge/documentation/AUTONOMOUS_AI_REPORT_HISTORY.md). GitHub Actions — существующий авторизованный GitHub-коннектор, включая реальные артефакты; CircleCI — существующий CI Bridge 2.0 Web/MCP или разрешённый relay. Не смешивать доказательства, не требовать Work/Sites, не повторять закрытые grants, не запускать сборки ради отчёта. Полный CircleCI отчёт OPEN; следующее исправление только по фактической причине. Инструкция обновлена в исходниках, live deployment не подтверждён.

- 2.0 is in owner acceptance, feature-frozen. New enhancements, experiments, research and optional optimizations MUST be recorded only in [FUTURE_3_0.md](plugins/znect-ci-bridge/documentation/FUTURE_3_0.md). 3.0 is BACKLOG ONLY, do not implement or create a branch until separate owner authorization. No automatic CI or deployment for new ideas.
- Fix evidenced 2.0 defects and retain required safety/release gates; do not broaden them or repeat valid evidence without material changes. Batch related fixes and run only necessary acceptance. No speculative continuation of historical research, repeated cloud deployments or credit expenditure without necessity. Separate practical owner acceptance from unverified final public certification. The newest freeze decision overrides older research/continuation instructions.

This file is for agents working in the Znect project repository, not the universal product-user guide.

- Before working on autonomous report access, read the [AI report-access error and repair history](plugins/znect-ci-bridge/documentation/AUTONOMOUS_AI_REPORT_HISTORY.md). Keep it updated after each evidenced defect, test and operational checkpoint. Owner-specific evidence belongs in the authorized private Znect Build REPORT_ACCESS.md. Preserve the synchronized universal AI guide; history is not authority to replay old requests. Distinguish publication success from complete diagnosis and keep public sessions isolated.

- The only current source and deployment branch is ci-bridge-2.0; path plugins/znect-ci-bridge. Main is a catalog/archive; four obsolete Cibridge refs are frozen for safe deletion; ci-bridge-experimental is retained for 2.0 experiments only. Other products and refs are not part of this task.
- Owner decision 07.12.2026: for Znect development, acceptance and deployment verify actual 2.0 identity and authorization; no automatic fallback to 1.0, no old grants or historical commands. The historical public-candidate hostname now serves verified native 2.0; check actual identity, not hostname. If unavailable, record the blocker. Both working endpoints now serve native 2.0 at 100% (run 47775622206); keep prior versions as rollback only. Do not delete rollback versions/obsolete refs before complete final acceptance.
- Start at documentation/ASSISTANT_SESSION_HANDOFF.md, IMPLEMENTATION_ROADMAP.md and RELEASE_ACCEPTANCE_MATRIX.md under the plugin. Read current HEAD and All Information project checkpoint; retain exact source/recipe pin and authorized evidence. No new branches.
- P5: use the guarded 2.0 central receipt contract described in documentation/P5_CENTRAL_RECEIPT_V2.md; repin to exact active native 2.0 before new production receipt reads; do not use the historical 1.0 operator reader for P5. No broad grants, secret disclosure, generic dispatch or release claims from synthetic tests.
- Public README_FOR_AI.md, AUTONOMOUS_CIRCLECI_FOR_AI.md, template README_FOR_AI.md and embedded tutor are canonical universal bilingual user material, never include maintainer-specific branch, infrastructure or routing rules. Keep exact synchronization tests intact.
- [Archive and queue](https://github.com/Znect-god/znect-all-plugins/blob/main/archives/cibridge/README.md) · [All Information](https://github.com/Znect-god/znect-all-information/blob/main/projects/Znect-CI-Bridge.md).
