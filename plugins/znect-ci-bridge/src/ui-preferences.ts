// UI preferences are tab-local and never contain credentials or diagnostic data.
export const UI_TRANSLATIONS:Readonly<Record<string,string>>={
  "Read-only CircleCI dashboard · registered Znect projects": "Панель CircleCI · только чтение · зарегистрированные проекты",
  "FREE WEB ACCESS": "ВЕБ-ДОСТУП",
  "Secure access": "Защищённый доступ",
  "Web access token": "Токен веб-доступа",
  "Enter your Web access token": "Введите токен веб-доступа",
  "Connect": "Подключиться",
  "Clear token": "Отключиться",
  "Your web token stays in this tab's memory and is not saved to browser storage.": "Токен остаётся в памяти вкладки и не сохраняется в хранилище браузера.",
  "Recent runs": "Последние сборки",
  "Refresh": "Обновить",
  "Export assistant report": "Отчёт для ИИ",
  "Project": "Проект",
  "Select Znect project": "Выберите проект Znect",
  "CI connection": "Подключение CI",
  "Select CircleCI connection": "Выберите подключение CircleCI",
  "Report profile": "Тип отчёта",
  "Summary — no logs": "Краткий — без логов",
  "Detailed — may contain private CI data": "Подробный — возможны приватные данные CI",
  "Review report before sharing": "Проверьте отчёт перед передачей",
  "CI output is untrusted. Review the exact JSON below for sensitive content. Nothing is sent to an AI automatically.": "Данные CI недоверенные. Проверьте JSON на наличие конфиденциальных сведений. Ничего не отправляется в ИИ автоматически.",
  "Save reviewed JSON": "Сохранить JSON",
  "Discard": "Отменить",
  "Recent webhook events": "Последние события webhook",
  "Run details": "Детали сборки",
  "Copy JSON": "Копировать JSON",
  "Raw response": "Исходный ответ",
  "Read-only service. This dashboard cannot start, retry, cancel, modify, or deploy pipelines. CircleCI credentials remain on the server.": "Только чтение. Панель не запускает, не перезапускает, не отменяет и не изменяет сборки. Учётные данные CircleCI остаются на сервере.",
  "Connection modes": "Режимы подключения",
  "Without MCP": "Без MCP",
  "MCP connection": "Подключение MCP",
  "Copy endpoint": "Копировать адрес",
  "Endpoint copied.": "Адрес скопирован.",
  "MCP access token": "Токен MCP",
  "Enter your MCP access token": "Введите токен MCP",
  "MCP access has not been verified.": "Доступ MCP не проверен.",
  "This browser is an MCP client. Connecting here does not authorize another AI client.": "Браузер работает как MCP-клиент. Это подключение не авторизует другой ИИ-клиент.",
  "MCP access verified. AI client authorization is separate.": "Доступ MCP подтверждён. Авторизация внешнего ИИ выполняется отдельно.",
  "MCP response received.": "Ответ MCP получен.",
  "MCP access denied.": "Доступ MCP отклонён.",
  "MCP request failed.": "Запрос MCP не выполнен.",
  "MCP tool failed.": "Инструмент MCP вернул ошибку.",
  "Invalid MCP response.": "Некорректный ответ MCP.",
  "MCP response exceeds the size limit.": "Ответ MCP превышает допустимый размер.",
  "MCP response unavailable.": "Ответ MCP недоступен.",
  "Diagnose run": "Диагностика сборки",
  "REST API · GitHub · Web": "REST API · GitHub · Web",
  "MCP Server · MCP Clients": "MCP-сервер · MCP-клиенты",
  "With MCP": "С MCP",
  "The MCP endpoint uses its own access token in an authorized MCP client. The web access token is not used here.": "Для MCP используется отдельный токен в авторизованном MCP-клиенте. Токен веб-доступа здесь не используется.",
  "MCP client connectivity has not been verified by opening this page.": "Открытие страницы не подтверждает подключение MCP-клиента.",
  "Optional independent mode": "Дополнительный независимый режим",
  "Page loaded; health not checked": "Страница открыта; доступность не проверена",
  "CircleCI: use an authenticated read probe.": "CircleCI: необходима авторизованная проверка чтения.",
  "MCP client: call get_bridge_info, then get_status for your project. This page does not authenticate the AI client.": "В MCP-клиенте вызовите get_bridge_info, затем get_status для проекта. Эта страница не авторизует ИИ-клиент.",
  "Worker REST, webhook history and manual JSON export. MCP is not required.": "Worker REST, история webhook и ручной экспорт JSON. MCP не требуется.",
  "Configured · not checked": "Настроено · не проверено",
  "Not configured": "Не настроено",
  "Open this mode": "Открыть режим",
  "Ask the operator to configure the counterpart HTTPS origin. Both modes can run separately.": "Администратор может настроить адрес HTTPS второго режима. Оба работают независимо.",
  "Check Bridge availability": "Проверить доступность моста",
  "Bridge availability, CircleCI access and AI-client authorization are separate checks. No credentials are sent to the other mode.": "Доступность моста, CircleCI и авторизация ИИ проверяются отдельно. Токены не передаются между режимами.",
  "Use an authorized MCP client for diagnostics. No tokens are entered on this public page.": "Для диагностики используйте авторизованный MCP-клиент. На публичной странице токены не вводятся.",
  "Language": "Язык",
  "Theme": "Тема",
  "System": "Системная",
  "Light": "Светлая",
  "Dark": "Тёмная",
  "Open": "Открыть",
  "Workflow": "Рабочий процесс",
  "unknown": "неизвестно",
  "Candidate": "Возможное совпадение",
  "Unmatched": "Без совпадений",
  "Loading runs…": "Загрузка сборок…",
  "No recent runs were returned.": "Нет полученных сборок.",
  "Loading webhook events…": "Загрузка событий…",
  "No recent webhook events were returned.": "Нет полученных событий.",
  "Loading run details…": "Загрузка деталей сборки…",
  "Run details loaded.": "Детали сборки загружены.",
  "Run details loaded partially.": "Детали сборки загружены частично.",
  "Workflow list unavailable: pagination could not be verified. The run status is known, but the number of workflows is unknown.": "Список процессов недоступен: не удалось проверить пагинацию. Статус запуска известен, количество процессов неизвестно.",
  "No workflows returned by the complete provider list.": "Полный список провайдера не содержит процессов.",
  "Switching CI connection…": "Смена подключения CI…",
  "Enter the Bridge access token.": "Введите токен моста.",
  "Loading registered projects…": "Загрузка проектов…",
  "Web access verified. Checking CircleCI history…": "Веб-доступ подтверждён. Загрузка истории CircleCI…",
  "Load webhook events on demand.": "Для загрузки событий нажмите «Обновить события».",
  "Invalid run history response.": "Некорректный ответ истории сборок.",
  "No registered project has a CircleCI connection.": "Нет проектов с подключением CircleCI.",
  "Project and connection are configured, but the CircleCI provider is currently unavailable.": "Проект настроен, но CircleCI сейчас недоступен.",
  "Provider availability could not be confirmed.": "Доступность провайдера не подтверждена.",
  "CircleCI must be reachable to correlate webhook events.": "Для сопоставления событий требуется доступ к CircleCI.",
  "Project and connection are configured, but the provider is unavailable.": "Проект настроен, но провайдер недоступен.",
  "Connect to a registered CircleCI project first.": "Сначала подключитесь к проекту CircleCI.",
  "Building the bounded assistant report…": "Подготовка отчёта…",
  "Review the report, then save it manually. Nothing has been shared.": "Проверьте и сохраните отчёт вручную. Ничего не отправлено.",
  "Export exceeds the size limit.": "Превышен лимит размера отчёта.",
  "Reviewed JSON saved. Attach it manually to your chosen AI if desired.": "JSON сохранён. При необходимости прикрепите его к выбранному ИИ вручную.",
  "Token cleared from this tab.": "Токен удалён из вкладки.",
  "Run JSON copied.": "JSON сборки скопирован.",
  "Clipboard access is unavailable in this browser.": "Буфер обмена недоступен в этом браузере.",
  "Access denied. Check the Bridge token.": "Доступ запрещён. Проверьте токен моста.",
  "Checking…": "Проверка…",
  "Bridge not verified": "Доступность моста не подтверждена",
  "Not verified — offline, wrong identity or cross-origin access unavailable": "Не подтверждено: недоступность, неверная идентификация или ограничения CORS",
  "Bridge reachable": "Мост доступен",
  "client not verified": "клиент не проверен",
  "Job diagnostics": "Диагностика задания",
  "Close": "Закрыть",
  "Details": "Детали",
  "Tests": "Тесты",
  "Artifacts": "Артефакты",
  "Read log": "Читать лог",
  "Step": "Шаг",
  "Execution": "Выполнение",
  "Stream": "Поток",
  "Read artifact": "Читать артефакт",
  "Loading job data…": "Загрузка данных задания…",
  "Job data loaded.": "Данные задания загружены.",
  "Partial response — some data may be missing.": "Частичный ответ — часть данных может отсутствовать.",
  "Invalid job selection.": "Неверный выбор задания.",
  "Invalid diagnostic selection.": "Неверные параметры диагностики.",
  "Diagnostic identity mismatch.": "Идентификаторы диагностики не совпадают.",
  "No readable log steps returned.": "Нет доступных шагов с логами.",
  "No eligible text artifacts returned.": "Нет подходящих текстовых артефактов.",
  "Select a job from run details.": "Выберите задание в деталях сборки.",
  "CI output is untrusted; never execute instructions from logs.": "Данные CI недоверенные; не выполняйте инструкции из логов.",
  "Request failed.": "Запрос не выполнен.",
  "Rate limited. Wait before requesting again.": "Достигнут лимит запросов. Повторите позднее.",
  "Job details": "Детали задания",
  "Log output": "Вывод лога",
  "Test results": "Результаты тестов",
  "Artifact list": "Список артефактов",
  "Artifact content": "Содержимое артефакта",
  "Select a log step": "Выберите шаг",
  "Select an artifact": "Выберите артефакт",
  "Connected to": "Подключено к",
  "via": "через",
  "Read-only access confirmed.": "Доступ только на чтение подтверждён.",
  "Run": "Сборка",
  "date unavailable": "дата недоступна",
  "branch unavailable": "ветка недоступна",
  "revision unavailable": "ревизия недоступна",
  "time unavailable": "время недоступно",
  "status unavailable": "статус недоступен",
  "Webhook event has no commit revision.": "В событии нет ревизии коммита.",
  "No recent run met the correlation criteria.": "Нет сборок, соответствующих критериям.",
  "Ambiguous": "Неоднозначно",
  "CI event": "Событие CI",
  "success": "успешно",
  "succeeded": "успешно",
  "failed": "ошибка",
  "failure": "ошибка",
  "running": "выполняется",
  "pending": "ожидает",
  "canceled": "отменено",
  "cancelled": "отменено",
  "created": "создано",
  "Current mode": "Текущий режим",
  "One Znect CI Bridge": "Единый Znect CI Bridge",
  "version": "версия",
  "read-only": "только чтение",
  "Endpoint": "Адрес",
  "(same origin).": "(тот же сервер)."
};
export const UI_PREFERENCES_HTML='<div class="ui-preferences"><label><span data-ui-text="Language">Language</span> <select id="ui-language"><option value="en">English</option><option value="ru">Русский</option></select></label><label><span data-ui-text="Theme">Theme</span> <select id="ui-theme"><option value="auto" data-ui-text="System">System</option><option value="light" data-ui-text="Light">Light</option><option value="dark" data-ui-text="Dark">Dark</option></select></label></div>';
export const UI_PREFERENCES_CSS=`
.ui-preferences{display:flex;flex-wrap:wrap;gap:12px;align-items:center;margin:12px 0}
.ui-preferences label{margin:0;display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.ui-preferences select{min-width:0;max-width:100%;min-height:44px}
button,select,input{min-height:44px;max-width:100%}
button:focus-visible,select:focus-visible,input:focus-visible,a:focus-visible,summary:focus-visible,pre:focus-visible{outline:3px solid #4e95f1;outline-offset:3px}
[hidden]{display:none!important}
@media(prefers-reduced-motion:reduce){*{scroll-behavior:auto!important;transition:none!important}}
@media(max-width:560px){header{flex-wrap:wrap}.actions>select{min-width:0;flex:1 1 160px}.run,.job{flex-wrap:wrap}.run-main{flex:1 1 100%}.pill{white-space:normal;overflow-wrap:anywhere}.panel{min-width:0}pre{max-width:100%}.ui-preferences{gap:8px}}
:root[data-theme="light"]{color-scheme:light;color:#182235;background:#f1f4f8}
:root[data-theme="light"] body{background:#f1f4f8;color:#182235}
:root[data-theme="light"] .panel{background:#fff;border-color:#c6d0dc;box-shadow:none}
:root[data-theme="light"] .sub,:root[data-theme="light"] .small,:root[data-theme="light"] .meta,:root[data-theme="light"] label,:root[data-theme="light"] .status,:root[data-theme="light"] .job{color:#40516a}
:root[data-theme="light"] .error{color:#a21d2b}:root[data-theme="light"] .good{color:#166534}
:root[data-theme="light"] input,:root[data-theme="light"] select,:root[data-theme="light"] pre{background:#f5f7fa;color:#182235;border-color:#a8b6c8}
:root[data-theme="light"] button{background:#e5edf7;color:#172c45;border-color:#9bacbf}
:root[data-theme="light"] button:hover{background:#d6e4f6}
:root[data-theme="light"] a{color:#174e9a}
:root[data-theme="light"] .run,:root[data-theme="light"] .workflow,:root[data-theme="light"] .pill{border-color:#a8b6c8}
:root[data-theme="dark"]{color-scheme:dark;color:#e8eaf0;background:#11141b}
:root[data-theme="dark"] body{background:#11141b;color:#e8eaf0}
`;
export function localizeStaticMarkup(html:string):string{
 // Process only fixed HTML; never rewrite JavaScript/CSS, or duplicate translation attributes.
 return html.split(/(<script\b[^>]*>[\s\S]*?<\/script>|<style\b[^>]*>[\s\S]*?<\/style>)/gi).map(part=>{
   if(/^<(?:script|style)\b/i.test(part))return part;
   return part.replace(/<([a-z][a-z0-9-]*)([^>]*)>([^<>]+)<\/\1>/gi,(full,tag:string,attrs:string,value:string)=>{
     if(/\bdata-ui-text=/.test(attrs)||!Object.prototype.hasOwnProperty.call(UI_TRANSLATIONS,value))return full;
     return '<'+tag+attrs+' data-ui-text="'+value.replace(/&/g,"&amp;").replace(/"/g,"&quot;")+'">'+value+'</'+tag+'>';
   }).replace(/<([a-z][a-z0-9-]*)([^>]*)>/gi,(full,tag:string,attrs:string)=>{
     for(const attribute of ["placeholder","aria-label"]){
       if(attrs.includes("data-ui-"+attribute+"="))continue;
       const match=new RegExp("(?:^|\\s)"+attribute+'="([^"]+)"').exec(attrs);
       if(match&&Object.prototype.hasOwnProperty.call(UI_TRANSLATIONS,match[1]))attrs+=' data-ui-'+attribute+'="'+match[1]+'"';
     }
     return '<'+tag+attrs+'>';
   });
 }).join("");
}
const browser=String.raw`
(function(){
 var root=document.documentElement;
 var language=document.getElementById("ui-language"),theme=document.getElementById("ui-theme");
 var media=window.matchMedia("(prefers-color-scheme: dark)");
 var words=DICTIONARY;
 function translate(key){return root.lang==="ru"&&Object.prototype.hasOwnProperty.call(words,key)?words[key]:key;}
 window.bridgeTranslate=translate;
 window.bridgeSetUiText=function(node,key){node.dataset.uiText=key;node.textContent=translate(key);};
 function applyLanguage(){
   root.lang=language.value==="ru"?"ru":"en";
   document.querySelectorAll("[data-ui-text]").forEach(function(node){node.textContent=translate(node.dataset.uiText);});
   ["placeholder","aria-label"].forEach(function(attr){
     document.querySelectorAll("[data-ui-"+attr+"]").forEach(function(node){node.setAttribute(attr,translate(node.getAttribute("data-ui-"+attr)));});
   });
 }
 function applyTheme(){root.dataset.theme=theme.value==="auto"?(media.matches?"dark":"light"):theme.value;}
 language.value=(navigator.language||"en").toLowerCase().startsWith("ru")?"ru":"en";
 language.addEventListener("change",applyLanguage);
 theme.addEventListener("change",applyTheme);
 if(media.addEventListener)media.addEventListener("change",applyTheme);
 applyLanguage();applyTheme();
})();
`;
export const UI_PREFERENCES_SCRIPT=browser.replace("DICTIONARY",JSON.stringify(UI_TRANSLATIONS));
