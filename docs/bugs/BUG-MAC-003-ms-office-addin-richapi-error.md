# BUG-MAC-003: надстройка MS Office на Mac падает с ошибкой office-shim `RichApi.richApiMessageManager.register`

## Краткое описание

В Microsoft Excel и PowerPoint для Mac при работе с надстройкой Slider Diagram
открывается окно `Slider Diagram` с кнопками «Повторить»/«Отмена» и сообщением об
ошибке надстройки. В логах повторяется необработанная ошибка office-shim:
`undefined is not an object (evaluating 'OSF.DDA.RichApi.richApiMessageManager.register')`.
Использовать надстройку (создать диаграмму/редактор) не удаётся.

## Классификация

| Поле | Значение |
| --- | --- |
| Компонент | Slider Diagram / Office.js bridge (Mac) |
| Платформа | macOS 27.2.1 arm64 |
| Office | Microsoft Excel и PowerPoint для Mac `16.115.1129.3` |
| Build | Slider Diagram `12.1.0-rc.3`, runtime build `64f707c1-8a24-4429-8303-d47cb6f952db` |
| Тип | Crash/blocker of add-in session |
| Severity | Major (надстройка неработоспособна в MS Office) |
| Priority | High |
| Статус | Documented runtime finding; причина локализована в коде надстройки (dialog mode) |

## Причина (source-level)

В поставляемом с надстройкой office-shim (`runtime/vendor/office/excel-mac-16.00.js`,
`powerpoint-mac-16.00.js`) менеджер сообщений создаётся только вне dialog-контекста:

```js
e.get_isDialog()||(OSF.DDA.RichApi.richApiMessageManager=new OfficeExt.RichApiMessageManager)
```

Но обработчик события RichApiMessage регистрируется без проверки:

```js
case 5:return OSF.DDA.RichApi.richApiMessageManager.register(n);
```

Когда надстройка работает в dialog-режиме (`_host_Info=...$isDialog$`), менеджера
нет, и `.register()` падает с `undefined is not an object`. Это дефект кода
надстройки/шима, а не установки: переустановка пакета его не устраняет.

## Шаги воспроизведения

1. Открыть Excel или PowerPoint для Mac с активированной надстройкой.
2. Открыть вкладку «Слайдер Диаграммы».
3. Нажать «Создать диаграмму» (или открыть редактор существующей диаграммы).
4. Наблюдать окно `Slider Diagram` с кнопками «Повторить»/«Отмена».

## Ожидаемый результат

Редактор открывается, диаграмма создаётся/редактируется.

## Фактический результат

Показано окно ошибки; в логах:

```
undefined is not an object (evaluating 'OSF.DDA.RichApi.richApiMessageManager.register')
  at https://localhost:49252/vendor/office/excel-mac-16.00.js:23:358955
```

```
appInfo: {"host":"PowerPoint","version":"16.115.1129.3","platform":"Mac"}
```

## Evidence

- `~/Library/Logs/SliderDiagram/addinLogs/11-12-2026.log`, запись
  `2026-12-11T05:51:46.961Z`, `component: account`, host Excel.
- `~/Library/Logs/SliderDiagram/launcher.log`: ошибки с
  `appInfo {"host":"PowerPoint"|"Excel","version":"16.115.1129.3","platform":"Mac"}`.
- Диагностический пакет для разработчика:
  `charts-autotests/.reports/desktop-qa/29182-next-build/ms-addin-diagnostics-2026-12-11.zip`
  (39 файлов: addinLogs, launcher/info/errors/trace, serverLogs, installLogs,
  выдержка `/var/log/install.log`, wef-манифесты, registration plist,
  environment.txt; SHA-256 `04ac4e2d95fec42c75c17327e5c3f6fdedc59653c70dd684c376e814064fb558`).
- FDA-переключатель для Slider Diagram в настройках включён, но приложение
  после перезапуска всё равно пишет `accessGranted=false` (процесс надстройки
  запускается x64 через Rosetta). Ошибка `richApiMessageManager` встречается
  24 раза в сохранённых errors/info/trace (02.12.2026).
- По запросу разработчика 11.12.2026 выполнены `log show` и `codesign`:
  `Slider Diagram registration result: 1 <private>` (4 записи) и
  `code object is not signed at all`. Полный вывод:
  `ms-addin-diagnostics/developer-request-2026-12-11.txt`. Скрытую часть
  `<private>` можно раскрыть только с `sudo log config --mode "private_data:on"`.
- AX-окно `Slider Diagram` в PowerPoint (PID 10642) и Excel (PID 10685) с
  кнопками «Повторить»/«Отмена»; текст ошибки внутри webview через AX не читается.
- Прежний `errors`-лог содержит ту же ошибку от 02.12.2026 с Office `16.115.1122.2`.

## Влияние и границы

- Блокирует MS Office Mac live smoke и нативные проверки MS-хостов на этой машине.
- Две переменные изменились одновременно: сборка надстройки (rc.2 → rc.3) и
  версия Office (16.115.3 → 16.115.1129.3). По имеющимся данным приписать ошибку
  именно rc.3 нельзя: та же запись встречалась 02.12 на Office 16.115.1122.2.
- R7-хосты этой ошибкой не затронуты (Р7 использует другой runtime).
- Кнопка «Повторить» автоматически не проверялась: native guard отказал
  (`OFFICE_DOCUMENT_PATH_NOT_OWNED`), потому что открытым документом владеет
  пользовательская сессия, а не helper. Нужен ручной повтор пользователем.
- После обновления `wef`-манифеста на build `64f707c1` и переноса кэша WebKit в
  бэкап повторный вызов не выполнен: запись надстройки в панели «Надстройки» не
  обнаружена через AX. Причина ошибки установлена по коду и от кэша не зависит.
- Полное удаление/переустановка не выполнялись: причина не в установке, а для
  `installer`/`sudo` нужен пароль администратора, который пользователь вводит сам.

## Открытые вопросы

1. Воспроизводится ли на прежней версии Office (16.115.3) с rc.3 и на rc.2 с
   Office 16.115.1129.3? Это разделит переменные.
2. Есть ли штатное обновление office-shim в следующих сборках надстройки?
3. Восстанавливает ли работу «Повторить» или повторное открытие документа?
