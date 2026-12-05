# Технологии Znect CI Bridge — каталог интеграции

Исходный вклад: **Znect / Жнец (Znect-god)**. [Поддержать Жнеца](https://github.com/Znect-god/znect-all-plugins/blob/main/SUPPORT.md). [ZTAL-1.0](../../TECHNOLOGY_LICENSE.md) · [Точный каталог](../../TECHNOLOGY_CATALOG.json) · [Лицензия продукта](../../LICENSE.md).

Коммерческая интеграция разрешена только для явно отмеченных оригинальных материалов в точном снимке. Руководства не предоставляют доступа к инфраструктуре и не являются готовыми библиотеками. Наличие документа в пакете не означает, что весь описанный исходник поставляется в этой редакции.

| ID | Технология | Статус | Коммерческий грант |
|---|---|---|---|
| [ZNECT-CIB-TECH-001](ZNECT-CIB-TECH-001.md) | Изоляция проекта, подключения и сетевого бюджета | IMPLEMENTED | Да |
| [ZNECT-CIB-TECH-002](ZNECT-CIB-TECH-002.md) | Раздельные сессии Web/MCP и делегированное согласие | IMPLEMENTED | Да |
| [ZNECT-CIB-TECH-003](ZNECT-CIB-TECH-003.md) | Переносимая защищённая конфигурация | IMPLEMENTED | Да |
| [ZNECT-CIB-TECH-004](ZNECT-CIB-TECH-004.md) | Диагностика, связанная с доказательствами | IMPLEMENTED | Да |
| [ZNECT-CIB-TECH-005](ZNECT-CIB-TECH-005.md) | Сопоставление диагностики и compact/delta | IMPLEMENTED | Да |
| [ZNECT-CIB-TECH-006](ZNECT-CIB-TECH-006.md) | Потоковая проекция логов с приватностью | IMPLEMENTED | Да |
| [ZNECT-CIB-TECH-007](ZNECT-CIB-TECH-007.md) | Нативная загрузка, квота и возобновление артефактов | IMPLEMENTED | Да |
| [ZNECT-CIB-TECH-008](ZNECT-CIB-TECH-008.md) | Подписанные события и защита от повторной доставки | IMPLEMENTED | Да |
| [ZNECT-CIB-TECH-009](ZNECT-CIB-TECH-009.md) | Закрытый неизменяемый Relay отчётов | IMPLEMENTED | Да |
| [ZNECT-CIB-TECH-010](ZNECT-CIB-TECH-010.md) | GitHub Actions: безопасное чтение доказательств и ZIP | IMPLEMENTED | Да |
| [ZNECT-CIB-TECH-011](ZNECT-CIB-TECH-011.md) | Измерение доставки с приватной приёмкой | IMPLEMENTED | Да |
| [ZNECT-CIB-TECH-012](ZNECT-CIB-TECH-012.md) | Adaptive Core: ограниченный приоритетный допуск | RESEARCH | Да |
| [ZNECT-CIB-TECH-013](ZNECT-CIB-TECH-013.md) | Adaptive Core: консервативный фильтр разделителей | RESEARCH | Да |
| [ZNECT-CIB-TECH-014](ZNECT-CIB-TECH-014.md) | Adaptive Core: отвергнутые оптимизации | REJECTED | Нет |

## Интеграция

1. Выберите компонент и изучите назначение, точные файлы, API, интеграцию и проверки в руководстве.
2. Скачайте именно перечисленные исходники по immutable ссылкам, проверьте Git blob и условия зависимостей. Не переносите private configuration и исторические grants. Непокрытые файлы замените или получите разрешение.
3. Выполните испытания на своих разрешённых фикстурах; отдельно проверьте безопасность и совместимость.
4. Поместите в NOTICE/README, а при наличии пользовательского интерфейса также в About/Support: «Использует технологии Znect / Жнец (Znect-god), [ID]; [исходный проект](https://github.com/Znect-god/znect-all-plugins/tree/ci-bridge-2.0/plugins/znect-ci-bridge); [Поддержать первоначального автора](https://github.com/Znect-god/znect-all-plugins/blob/main/SUPPORT.md)». Добавьте license/copyright/notices и отметьте изменения. Пожертвования добровольны.

## Ведение каталога

Каждая новая конкретная реализация: постоянный ID, статус, происхождение, точный исходный снимок и blob, объём гранта, алгоритм, код, API, зависимости, инструкция, тесты, доказательства и ограничения. Обновить TECHNOLOGY_LICENSE.md / IP_RECORD.json / TECHNOLOGY_CATALOG.json и отдельное руководство вместе. Предыдущие гранты и записи не заменять задним числом. Отвергнутые варианты не объявлять готовыми; закрытые потенциально патентуемые детали сначала проверять на целесообразность раскрытия. Не присваивать известные общие методы или стороннюю реализацию.

Общие условия и исторический реестр находятся в [TECHNOLOGY_LICENSE.md](../../TECHNOLOGY_LICENSE.md). Правило 75% действует для новых явно каталогизированных версий ZTAL-1.1; ранее выданные права ZTAL-1.0 неизменны. [Общие комментарии автору](https://github.com/Znect-god/znect-all-plugins/issues/41).
