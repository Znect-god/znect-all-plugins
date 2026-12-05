# ZNECT-CIB-TECH-003 — Znect ConfigVault — Переносимая защищённая конфигурация

**Public name / Публичное название:** Znect ConfigVault.  
**Назначение:** Защищённое сохранение, импорт, экспорт и перенос конфигурации.  
**Польза:** Упрощает перенос настроек между подключениями с проверкой допустимых параметров.  
**Примечание:** наименование утверждено владельцем проекта 2026-12-05; внутренний ID, исходные реализации, исторические гранты и статус не изменены. Название не означает регистрацию товарного знака или мировую новизну.

**Исходный вклад:** Znect / Жнец (Znect-god).  
**Register name:** Portable protected connection configuration and setup.  
**Status:** IMPLEMENTED — исходная реализация, не финальный релиз.  
**Точный снимок:** [c83bd9c4937bfa68ecfc02f0bcd4308cb269628a](https://github.com/Znect-god/znect-all-plugins/tree/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge).  
**Грант:** [ZTAL-1.0](../../TECHNOLOGY_LICENSE.md), коммерческая интеграция перечисленного оригинального кода с обязательной атрибуцией.

## 1. Назначение и механизм

Перенос настроек без секретов или отдельного зашифрованного файла доступа по явному действию. Схема проверяет origin и режим, после импорта ключ проверяется заново.

## 2. Код и интерфейсы

- [`src/connection-files.ts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/src/connection-files.ts) — Git blob `fb212cebd36f29ab184a874937f2ad0742ab187c`
- [`src/managed-setup.ts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/src/managed-setup.ts) — Git blob `c368898c1b55ff4444e9292d7634c0a4881f5769`
- [`src/setup-ui.ts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/src/setup-ui.ts) — Git blob `9cd7717f3d3e1952340faddafbbb10941ff5ae35`
- [`src/browser-session.ts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/src/browser-session.ts) — Git blob `015253fbfe974bbbff893b4aca23fc8fada3886c`
- [`src/browser-session-ui.ts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/src/browser-session-ui.ts) — Git blob `da6fbadffeb910347e766f7c35f60e4ae87fa665`
- [`src/project-discovery.ts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/src/project-discovery.ts) — Git blob `e609dab44f3111d7002a3ce9fd6a10a7a5345b5a`

Справочные исходники (не получают дополнительного гранта по этой записи):

- [`src/standard.ts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/src/standard.ts)

CONNECTION_FILE_CORE / CONNECTION_FILE_SCRIPT — текст браузерных функций; connectionFilePanel(mode) — HTML. znect-connection v1, znect-encrypted-access v1; PBKDF2-SHA256 600000, AES-256-GCM, случайные salt/IV.

## 3. Интеграция

Встроить ядро в собственный HTTPS-интерфейс и адаптировать DOM; не выполнять импортированный файл как код. Разделять открытый экспорт настроек и зашифрованный экспорт ключа. Не помещать ключ в localStorage или открытый JSON. Использовать пароль от 12 символов, безопасный RNG, проверять origin/mode перед дешифрованием. Повторно авторизовать восстановленный ключ; setup credentials отдельно. Для UI-помощников применять свои адаптеры или отдельные разрешения на непокрытые модули.

Сохраняйте относительные импорты и условия зависимостей. Если необходимый файл не указан в каталоге, реализуйте собственный адаптер либо получите отдельное разрешение. Руководство не является готовым SDK; сверяйте интерфейсы с pinned source.

## 4. Пример

```ts
// Открытый JSON не содержит ключа:
// {version:1,kind:'znect-connection',origin:'https://example.test',
// mode:'web',language:'ru',theme:'auto',project_id:'app-one',
// connection_id:'circleci'}
```

Пример иллюстративный; имена fixture/example не относятся к реальным аккаунтам. Авторизация и конфигурация выполняются в своей среде.

## 5. Испытания и ограничения

- [`test/connection-files.test.ts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/test/connection-files.test.ts)
- [`test/managed-setup.test.ts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/test/managed-setup.test.ts)
- [`test/setup-wizard.test.ts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/test/setup-wizard.test.ts)

В исходном проекте: npm ci, npm run check; для Relay отдельно npm run test:relay в Standard. Для своей интеграции повторить проверки.

Проверить неверный пароль, повреждённый файл, чужой origin, конфликт ревизии и отзыв. Шифрование не продлевает срок ключа и не защищает скомпрометированное устройство.

[Исторический реестр доказательств](../../TECHNOLOGY_LICENSE.md) · [исследования E9](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/documentation/E9_RESEARCH_AND_ACCELERATION.md). Исторические результаты не подтверждают вашу интеграцию.

## 6. Атрибуция

Используется технология Znect / Жнец (Znect-god), ZNECT-CIB-TECH-003, Portable protected connection configuration and setup. Оригинал: https://github.com/Znect-god/znect-all-plugins/tree/ci-bridge-2.0/plugins/znect-ci-bridge. Поддержать первоначального автора: https://github.com/Znect-god/znect-all-plugins/blob/main/SUPPORT.md. Сохраняйте notices и указывайте изменения. Ссылка обязательна, пожертвования добровольны. Не выдавайте свой продукт за официальный Znect. Не присваиваются общие алгоритмы, сторонний код или патенты; юридическая цепочка прав и независимый аудит остаются открытыми.

Общая лицензия технологий: [TECHNOLOGY_LICENSE.md](../../TECHNOLOGY_LICENSE.md). Для новых версий, явно предложенных под ZTAL-1.1, действует правило 75% в разделе 6; прежние гранты ZTAL-1.0 не изменяются. Вопросы и предложения: https://github.com/Znect-god/znect-all-plugins/issues/41.
