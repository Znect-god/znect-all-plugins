# ZNECT-CIB-TECH-011 — Znect Pulse — Измерение доставки с приватной приёмкой

**Public name / Публичное название:** Znect Pulse.  
**Назначение:** Измерение доставки и контроллер технической приёмки с ограничением сбора данных.  
**Польза:** Позволяет измерять задержки, объём и целостность передачи и сравнивать результаты испытаний.  
**Примечание:** наименование утверждено владельцем проекта 2026-12-05; внутренний ID, исходные реализации, исторические гранты и статус не изменены. Название не означает регистрацию товарного знака или мировую новизну.

**Исходный вклад:** Znect / Жнец (Znect-god).  
**Register name:** Privacy-limited external delivery measurement and acceptance controller.  
**Status:** IMPLEMENTED — исходная реализация, не финальный релиз.  
**Точный снимок:** [c83bd9c4937bfa68ecfc02f0bcd4308cb269628a](https://github.com/Znect-god/znect-all-plugins/tree/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge).  
**Грант:** [ZTAL-1.0](../../TECHNOLOGY_LICENSE.md), коммерческая интеграция перечисленного оригинального кода с обязательной атрибуцией.

## 1. Назначение и механизм

Фиксировать статус, байты, время заголовков, первую принятую порцию и завершение, не сохраняя исходные payload, токены и URL. Временный сеанс должен быть отозван.

## 2. Код и интерфейсы

- [`deploy/public/staging-route-delivery.mjs`](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/deploy/public/staging-route-delivery.mjs) — Git blob `4867f6edf78084e2cb4a9fc7a3ed5e4059dc31de`

createClient(fetcher=fetch,clock=()=>performance.now()), probe(...), selfTest(). Исторические GRANT, origin и source pin не являются переносимой конфигурацией.

## 3. Интеграция

Копировать как основу собственного измерителя. До любого live запуска заменить Znect origin, source, scope, GRANT и проверку контекста на свои; старые разрешения не использовать. Задать allowlist маршрутов, ограничения тела/времени, фиксированные категории. Не выводить raw headers/URLs/tokens; подтвердить очистку. Не подменять клиентские тайминги серверными CPU/RAM.

Сохраняйте относительные импорты и условия зависимостей. Если необходимый файл не указан в каталоге, реализуйте собственный адаптер либо получите отдельное разрешение. Руководство не является готовым SDK; сверяйте интерфейсы с pinned source.

## 4. Пример

```sh
node deploy/public/staging-route-delivery.mjs --self-test
```

Пример иллюстративный; имена fixture/example не относятся к реальным аккаунтам. Авторизация и конфигурация выполняются в своей среде.

## 5. Испытания и ограничения

Исторические исследования и проверки — в Appendix A файла TECHNOLOGY_LICENSE.md и E9 research.

Один наблюдавшийся diagnostics 409.61 ms — не p95, не CPU/RAM. Запускать только self-test либо изменённый код на своей разрешённой инфраструктуре.

[Исторический реестр доказательств](../../TECHNOLOGY_LICENSE.md) · [исследования E9](https://github.com/Znect-god/znect-all-plugins/blob/c83bd9c4937bfa68ecfc02f0bcd4308cb269628a/plugins/znect-ci-bridge/documentation/E9_RESEARCH_AND_ACCELERATION.md). Исторические результаты не подтверждают вашу интеграцию.

## 6. Атрибуция

Используется технология Znect / Жнец (Znect-god), ZNECT-CIB-TECH-011, Privacy-limited external delivery measurement and acceptance controller. Оригинал: https://github.com/Znect-god/znect-all-plugins/tree/ci-bridge-2.0/plugins/znect-ci-bridge. Поддержать первоначального автора: https://github.com/Znect-god/znect-all-plugins/blob/main/SUPPORT.md. Сохраняйте notices и указывайте изменения. Ссылка обязательна, пожертвования добровольны. Не выдавайте свой продукт за официальный Znect. Не присваиваются общие алгоритмы, сторонний код или патенты; юридическая цепочка прав и независимый аудит остаются открытыми.

Общая лицензия технологий: [TECHNOLOGY_LICENSE.md](../../TECHNOLOGY_LICENSE.md). Для новых версий, явно предложенных под ZTAL-1.1, действует правило 75% в разделе 6; прежние гранты ZTAL-1.0 не изменяются. Вопросы и предложения: https://github.com/Znect-god/znect-all-plugins/issues/41.
