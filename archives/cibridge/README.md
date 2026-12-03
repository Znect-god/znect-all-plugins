# Cibridge — архив прежних исходников

03.12.2026. Это точные исторические деревья публичного Git, а не активные копии разработки. Внутренние .github/workflows находятся под archives/ и не являются workflow репозитория. Не запускать старые деплой-контроллеры, не использовать исторические grants, старые CI и токены. Все новые изменения только в [ci-bridge-2.0](https://github.com/Znect-god/znect-all-plugins/tree/ci-bridge-2.0/plugins/znect-ci-bridge/). Секреты, значения защищённых переменных, закрытые отчёты и provider resources не копируются; для реального отката использовать подтверждённые Cloudflare version IDs и отдельно проверенный порядок.

| Архив | Точная исходная ревизия | Значение |
|---|---|---|
| [0.1.0 — прежняя стабильная база](0.1.0/source/) | [d954bda5](https://github.com/Znect-god/znect-all-plugins/commit/d954bda55614fbac248ddda3389e2d349cb4d86d) | Историческая ветка ci-bridge, не текущий релиз |
| [1.0.0 — original compatibility Worker](1.0.0/original-source/) | [f4c5af29](https://github.com/Znect-god/znect-all-plugins/commit/f4c5af29b3acff735896c6674560b8fecb4126d1) | Проверенный оригинальный Worker 1.0.0 |
| [1.0.0 — public isolated-session candidate](1.0.0/public-source/) | [16e293ea](https://github.com/Znect-god/znect-all-plugins/commit/16e293eab69e6522392627084ba4090f30ac4dc9) | Последний наблюдавшийся активный публичный источник |

Каждый снимок содержит целое исходное Git-дерево исходной ревизии со всеми файлами, lockfiles, документацией, тестами и историческими конфигурациями CI. Содержимое хранится без перепаковки и не требует отдельной ветки. SHA Git trees:

- 0.1.0: da3e01107b45be58939633d572515f3a49eea90c
- 1.0.0 original: 673e3a4e28b029f6faa4c99fbc6e7c53c0a6890b
- 1.0.0 public: 6adb17cb81a5dfe54c488aa5fdd0147fd65d492b

Полная уникальная история всех прежних пяти refs сохранена также в родителях консолидационного commit [1fe12ca5](https://github.com/Znect-god/znect-all-plugins/commit/1fe12ca5cafde221b390b6e7255ac5ba0eb4afb9), предке 2.0. Скачиваемые исходники исторической ревизии доступны через [0.1.0 ZIP](https://github.com/Znect-god/znect-all-plugins/archive/d954bda55614fbac248ddda3389e2d349cb4d86d.zip), [original 1.0.0 ZIP](https://github.com/Znect-god/znect-all-plugins/archive/f4c5af29b3acff735896c6674560b8fecb4126d1.zip) и [public 1.0.0 ZIP](https://github.com/Znect-god/znect-all-plugins/archive/16e293eab69e6522392627084ba4090f30ac4dc9.zip). Это исходники, не подписанные готовые пакеты.


### Уточнение владельца 03.12.2026

[ci-bridge-2.0](https://github.com/Znect-god/znect-all-plugins/tree/ci-bridge-2.0) — единственный актуальный исходник; [ci-bridge-experimental](https://github.com/Znect-god/znect-all-plugins/tree/ci-bridge-experimental) — сохраняемая единственная экспериментальная ветка, синхронизировать с 2.0 перед следующим экспериментом, принятые изменения интегрировать обратно. Main — документы и архивы. Удаление разрешено по решению владельца только для ci-bridge, ci-bridge-dev, deploy/cibridge-pilot-verified, work/cibridge-setup-wizard после проверки внешних привязок; история сохранена, внешние привязки ещё не подтверждены. Не трогать экспериментальную ветку и refs остальных продуктов. Никаких изменений облака или удаления в этом коммите.
