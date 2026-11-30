# Znect File Bridge — 0.1.0

Самостоятельное Android-приложение. Эта ветка — единственный текущий источник File Bridge, не версия CI Bridge. Начинать с [описания приложения](plugins/znect-file-bridge/README.md), [дорожной карты](plugins/znect-file-bridge/ROADMAP.md) и [приёмочных сценариев](plugins/znect-file-bridge/ACCEPTANCE.md).

- Development: `file-bridge`; reusable experiments: `file-bridge-experimental` (KEEP); предыдущая принятая stable пока не подтверждена.
- Рабочее дерево Android-приложения находится в `plugins/znect-file-bridge/`. Не использовать весь общий репозиторий как Gradle root.
- Сборочный контур: [центральный кандидат File Bridge](https://github.com/Znect-god/znect-build/blob/main/recipes/android/README.md#file-bridge-debug-validation--unregistered-candidate); не зарегистрирован как active target, фактические Gradle/JUnit/lint/APK/device gates OPEN. Исторический build recipe не возобновлять.
- Оставшиеся унаследованные файлы других плагинов не являются актуальными исходниками или разрешением запускать их CI. CI Bridge и его служебные файлы в этом проходе не изменяются.

[Общий каталог и стандарты](https://github.com/Znect-god/znect-all-plugins/tree/main) · [Единый регламент веток](https://github.com/Znect-god/znect-all-information/blob/main/development/BRANCH_POLICY.md) · [Реестр оптимизации](https://github.com/Znect-god/znect-all-information/blob/main/research/CLEANUP_REGISTER.md).

Статус: source development, не принятый релиз. Только навигация изменена; исходники и точный Git subtree продукта не изменены.
