# ZNECT-CIB-TECH-002 — Znect Sentinel — Раздельные сессии Web/MCP и делегированное согласие

**Public name / Публичное название:** Znect Sentinel.  
**Назначение:** Раздельные сессии Web/MCP, согласие, срок действия и отзыв доступа.  
**Польза:** Снижает риск смешивания разрешений и повторного использования истёкших сессий.  
**Примечание:** наименование утверждено владельцем проекта 2026-12-05; внутренний ID, исходные реализации, исторические гранты и статус не изменены. Название не означает регистрацию товарного знака или мировую новизну.

**Исходный вклад:** Znect / Жнец (Znect-god).  
**Register name:** Isolated expiring Web/MCP sessions and delegated consent.  
**Status:** IMPLEMENTED — исходная реализация, не финальный релиз.  
**Точный снимок:** [c83bd9c4937bfa68ecfc02f0bcd4308cb269628a](https://github.com/Znect-god/znect-all-plugins/tree/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge).  
**Грант:** [ZTAL-1.0](../../TECHNOLOGY_LICENSE.md), коммерческая интеграция перечисленного оригинального кода с обязательной атрибуцией.

## 1. Назначение и механизм

Изолировать Web/MCP credentials, expiry, revocation и разрешённые проекты, передавая только минимальное окружение. Собственная реализация границы безопасности, не изобретение OAuth/PKCE/HMAC.

## 2. Код и интерфейсы

- [`src/public-sessions.ts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/src/public-sessions.ts) — Git blob `03801a35c59bbfae0618c28eef22cf039ce4a848`
- [`src/public-oauth.ts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/src/public-oauth.ts) — Git blob `b6706c4694bf1a6a155a68ffa9cf9ec44ff4ca87`
- [`src/public-direct.ts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/src/public-direct.ts) — Git blob `547949d5db61efd8ba361df42032f02a5fe87aea`
- [`src/oauth-do-storage.ts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/src/oauth-do-storage.ts) — Git blob `658dc45772afbe80c1fccade043aab0e894edbb2`
- [`src/oauth-client-policy.ts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/src/oauth-client-policy.ts) — Git blob `3d0e8da04a80c7535a7e60bb6ab6a0066a8a5027`
- [`src/oauth-resource.ts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/src/oauth-resource.ts) — Git blob `693be0dd4d24b7208f1f505e63fe48e397ca686c`

Справочные исходники (не получают дополнительного гранта по этой записи):

- [`src/public-worker.ts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/src/public-worker.ts)

PublicSessionStore; publicSessionFetch(request,env,dispatch,keepCleanup?,allowLegacy?,delegation?); fetchPublicOAuth(request,env,ctx,dispatch); isPublicOAuthPath(path).

## 3. Интеграция

Использовать свой Worker, отдельный случайный секрет, SQLite Durable Object и OAuth-конфигурацию. Проверить импорты TECH-001, 003, 006, 007, 010 и SDK; непокрытые грантом зависимости заменить своими или отдельно лицензировать. Развести ключи режимов, передавать в dispatch только scoped environment, отключить legacy fallback без необходимости. Проверять expiry, consent, issuer/resource и ревизию. При отзыве закрывать будущие обращения; очистку подтверждать независимым отказом доступа.

Сохраняйте относительные импорты и условия зависимостей. Если необходимый файл не указан в каталоге, реализуйте собственный адаптер либо получите отдельное разрешение. Руководство не является готовым SDK; сверяйте интерфейсы с pinned source.

## 4. Пример

```ts
// Схематично, только со своими bindings и dispatcher:
// return publicSessionFetch(request, ownEnv, scopedDispatch,
//   task => ctx.waitUntil(task), false);
```

Пример иллюстративный; имена fixture/example не относятся к реальным аккаунтам. Авторизация и конфигурация выполняются в своей среде.

## 5. Испытания и ограничения

- [`test/public-sessions.test.ts`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/test/public-sessions.test.ts)

В исходном проекте: npm ci, npm run check; для Relay отдельно npm run test:relay в Standard. Для своей интеграции повторить проверки.

Проверить подмену режима, чужой project, истечение, отзыв и перезапуск. Не обещать OAuth-совместимость любого внешнего клиента. Сторонние лицензии SDK сохраняются.

[Исторический реестр доказательств](../../TECHNOLOGY_LICENSE.md) · [исследования E9](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/documentation/E9_RESEARCH_AND_ACCELERATION.md). Исторические результаты не подтверждают вашу интеграцию.

## 6. Атрибуция

Используется технология Znect / Жнец (Znect-god), ZNECT-CIB-TECH-002, Isolated expiring Web/MCP sessions and delegated consent. Оригинал: https://github.com/Znect-god/znect-all-plugins/tree/ci-bridge-2.0/plugins/znect-ci-bridge. Поддержать первоначального автора: https://github.com/Znect-god/znect-all-plugins/blob/main/SUPPORT.md. Сохраняйте notices и указывайте изменения. Ссылка обязательна, пожертвования добровольны. Не выдавайте свой продукт за официальный Znect. Не присваиваются общие алгоритмы, сторонний код или патенты; юридическая цепочка прав и независимый аудит остаются открытыми.

Общая лицензия технологий: [TECHNOLOGY_LICENSE.md](../../TECHNOLOGY_LICENSE.md). Для новых версий, явно предложенных под ZTAL-1.1, действует правило 75% в разделе 6; прежние гранты ZTAL-1.0 не изменяются. Вопросы и предложения: https://github.com/Znect-god/znect-all-plugins/issues/41.
