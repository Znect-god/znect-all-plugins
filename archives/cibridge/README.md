# Cibridge — архив прежних исходников (07.12.2026)

## 10.12.2026 — реорганизация веток завершена

Владелец удалил четыре устаревшие ветки. GitHub API подтвердил 7 оставшихся refs: ci-bridge-2.0, ci-bridge-experimental (оба на 152b047670992e2d53a62f3e89a628d0720f906f на момент проверки), main (9ae23b509), plugins, file-bridge, file-bridge-experimental, feature/znect-screen-bridge-foundation. Четыре удалённые refs отсутствуют; остальные продукты не изменены. Архивные Git trees сверены; уникальная история dev закреплена в main. Внешние привязки не полностью доступны через connector; функциональная облачная проверка остаётся отдельной задачей. Не восстанавливать удалённые ветки. 2.0 — единственный рабочий исходник; experimental — резерв, синхронизировать перед экспериментом. Облачные версии/rollback не удалялись.


## 10.12.2026 — актуальное решение владельца: структура веток CI Bridge

Только для CI Bridge: `ci-bridge-2.0` — единственная рабочая ветка и источник развёртывания; `ci-bridge-experimental` — единственная резервная ветка экспериментов над 2.0 (синхронизировать с рабочей перед началом эксперимента, не развёртывать в production, после проверок интегрировать результаты в 2.0); `main` — общий каталог, документация и архивы. Новых веток не создавать. Остальные проекты и их ветки не менять. Устаревшие `ci-bridge`, `ci-bridge-dev`, `deploy/cibridge-pilot-verified`, `work/cibridge-setup-wizard` предназначены к удалению после проверки внешних привязок; это не отключение облачного сервиса и не отмена release gates. Старый снимок experimental сохраняется в архиве. 3.0 остаётся только backlog. Решение заменяет прежнюю очередь удаления experimental от 07.12.

Аудит 10.12: четыре удаляемых refs совпадают с архивными деревьями; 6 уникальных коммитов dev уже сохранены прямым родителем main-коммита a3d7694268773f5c0f7ad65d84adc51f22407da5. Нет открытых PR и активных GitHub Actions на момент проверки. Build registry указывает ci-bridge-2.0; доступные активные GitHub workflows не требуют прежних веток. Внешние Cloudflare/GitHub environment branch policies полностью не проверены (connector не предоставил environments); удаление refs через имеющийся GitHub connector недоступно. Не считать удаление выполненным до фактической проверки списка веток.


**Архив только для доказательств, восстановления истории и аудита. Не является рабочим исходником, инструкцией для Astra/ИИ или разрешением на deployment.** Единственный рабочий исходник и контур развёртывания 2.0: [ci-bridge-2.0](https://github.com/Znect-god/znect-all-plugins/tree/ci-bridge-2.0). Решение владельца от 07.12 заменяет прежнее KEEP для experimental: все пять старых refs подготовить к последующему удалению, без новых веток.

## Снимки 1.0 и прежних refs

| Снимок | Commit | Точное Git tree |
|---|---|---|
| [1.0.0/public-final-observed](1.0.0/public-final-observed/) | `32b18c7ac1b18e43fbdd69fde8b4be2838c90745` | `66d16fb97c38bd9ab19cb6a5a7080bd07c78d482` |
| [1.0.0/original-final-observed](1.0.0/original-final-observed/) | `ae2f6f0a9cbbef3b6bfecf8254539b43756d84aa` | `fb1b588bbd623b2675c89f6a38a62eeac44e5e45` |
| [1.0.0/public-recovery-candidate-not-deployed](1.0.0/public-recovery-candidate-not-deployed/) | `4b195f55957cc9f656465434eb3f9d419c8323c3` | `711c1683733de417b45b362ae2cbe26bc8b2cb5a` |
| [1.0.0/original-recovery-candidate-not-deployed](1.0.0/original-recovery-candidate-not-deployed/) | `101b1cb14fbacd2c07e56f21ab60e818534d1fd6` | `7c0309efabd57fb5b5d2b4e4415b9cd78d491288` |
| [retired-refs/ci-bridge-dev](retired-refs/ci-bridge-dev/) | `5eabd3e267c60cf3b03cf4d7436fffc0129e097e` | `ec1b439f21430c295f26f53eed9d6ef9ec8d48e0` |
| [retired-refs/ci-bridge-experimental](retired-refs/ci-bridge-experimental/) | `7e149d994b0b155ddf6c640697aef40d8889af35` | `f31d8c9bdbc4a17108e144c5d6a38ff7a341248c` |
| [retired-refs/pilot-and-setup-wizard](retired-refs/pilot-and-setup-wizard/) | `9b9f7e021e2612d5f4f9ad16d397c96ad17bb14c` | `e3f1e3d6d5dcaf95daa121d0de3d771a1f057d3e` |
| 0.1.0 source | d954bda55614fbac248ddda3389e2d349cb4d86d | da3e01107b45be58939633d572515f3a49eea90c |
| 1.0.0 original-source (earlier) | f4c5af29b3acff735896c6674560b8fecb4126d1 | 673e3a4e28b029f6faa4c99fbc6e7c53c0a6890b |
| 1.0.0 public-source (earlier) | 16e293eab69e6522392627084ba4090f30ac4dc9 | 6adb17cb81a5dfe54c488aa5fdd0147fd65d492b |

Each snapshot is the complete existing public Git tree, including source, manifests, npm lockfiles (all editions), tests, CI and historical deployment configuration. It does NOT contain downloaded npm caches, independently rebuilt offline dependencies, private secrets, live Cloudflare resources, private reports or signed deployment binaries. Historical .github files below archives/ are inert. [Operator controls](1.0.0/operator-controls/) and [maintenance evidence](1.0.0/PUBLIC_1_0_LOG_MAINTENANCE.md) preserved by exact blobs. Public observed activation [47305847840](https://github.com/Znect-god/znect-all-plugins/actions/runs/47305847840) source32b18c7a, original ae2f6f0a; recovery candidates 4b195f55/101b1cb1 engineering tested but no later deployment proven here. Current live identities require separate authorized readback. Do not stop or change existing service until safe 2.0 cutover and rollback confirmed.

## Historical deletion queue (07.12; superseded by current decision above)

| Ref | Tip | Unique commits vs 2.0 | State |
|---|---|---:|---|
| ci-bridge | d954bda55614fbac248ddda3389e2d349cb4d86d | 0 | HOLD |
| ci-bridge-dev | 5eabd3e267c60cf3b03cf4d7436fffc0129e097e | 6 | HOLD |
| ci-bridge-experimental | 7e149d994b0b155ddf6c640697aef40d8889af35 | 0 | KEEP for 2.0 experiments; old tip archived |
| deploy/cibridge-pilot-verified | 9b9f7e021e2612d5f4f9ad16d397c96ad17bb14c | 0 | HOLD |
| work/cibridge-setup-wizard | 9b9f7e021e2612d5f4f9ad16d397c96ad17bb14c | 0 | HOLD |

GitHub comparison: six unique dev commits are operator status requests and a hosted-project-status script change, not a second 2.0 product. Preserve entire dev history via additional archive commit parent, no merge into runtime and no replay of requests. Check actual differences and live consumers before deletion. Open PR count 0 at audit. Final gate: recheck refs/ancestry, external GitHub environments, Cloudflare integrations, protected readers and Build registry; full 2.0 acceptance and safe live replacement; then separately delete verified obsolete refs only. No deletion, credential or cloud change in archive operation. Main and File/Screen Bridge refs are not deletion candidates.
