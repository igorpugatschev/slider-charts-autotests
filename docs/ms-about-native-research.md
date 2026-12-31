# MS Office: информация о программе — native research15.10.2026

## Basis и применимость28834

Свежая [карточка28834](https://tracker.example.internal/workgroups/group/16/tasks/task/view/28834/) прочитана root через IAB15.10.2026 в17:30. Mapping28834→окно «Информация о программе» теперь **CONFIRMED**; прежний UNKNOWN относился к неполному контексту и снят. Клиентский дефект относится к Windows MS Office, основания считать его Mac-only нет.

Подтверждённый customer/developer basis:

- 08.10 поддержка сообщила: в11.0.1 окно «Информация о программе», нужное для активации ключа, не загружается на физическом АРМ. Переустановка Office2016→2021, WebView2 и надстройки не помогла.
- 08.10 в20:44 разработчик увидел, что startup-обработка лицензии не начинается; обещал error log и спросил, PowerPoint это или Excel и затронут ли один ПК. Причина этим сообщением не установлена.
- Предложение переименовать `%appdata%/SA` и удалить `EBWebView` — только troubleshooting suggestion. Это не разрешение на действия; здесь их не выполнять, профили/лицензии/реестр не менять.
- 13.10 в17:19 появился второй клиент: PowerPoint16.0.14334.20918, SliderК7.11.0.1.1033, новые logs; в17:22 разработчик ответил «тут поинтереснее логи». Содержимое raw logs этим исследованием не прочитано, ключи не извлекались.
- 15.10 в02:52 в основной28554 обещаны правки завтра. На момент проверки root нового Windows MSI после14.10 в14:45 не видно. Обещание не является доказательством исправления установленной сборки.

Далее сохраняется независимый Windows About regression. Его smoke проверяет видимую поверхность окна и возврат в редактор, но **не закрывает клиентский startup license failure**. Приёмка28834 требует воспроизводимого соответствующего startup-состояния и подтверждения разработчика/клиента на исправленной сборке. Такие состояния нельзя создавать изменением лицензии или системного профиля в рамках этого smoke.

Все native проверки ниже **NOT_RUN** автором. Результаты PP/Excel/Р7 друг друга
не заменяют. В Битрикс ничего не отправлять. Login/logout/активация/ключи/лицензии
не входят в этот узкий smoke; их не менять ради проверки окна.

## SocratiCode evidence

Desktop2855c8374574c6d5cff44056a25d521ee457d851; core8270b9b2ae181bb92824be79118b83e2f4cc76ed.
Payload→commit UNKNOWN. FreshhealthDocker/Qdrant/nativeOllama/modelGREEN;
desktop2434chunks/194files268edges/watcheractive.
Contextquery `28834 Норникель Информация о программе About` вернул общие
методологические/прочие релизные документы, не exact28834 basis: NO_CONTEXT_HIT на момент source research. Позднейшее прямое чтение карточки root дало CONFIRMED basis выше; это обновление требований, а не новый результат semantic search.
Linkedsourcequery `About information program Ribbon menu Информация о программе 28834`
выполнен; ранжирование было неточным, exactstringsискалисьrg дляverification.

SymbolsqueryGetAccountController→NO_SYMBOL. FlowOpen_version_form(PP148)
показалтолькоLogger, неfactorycallback; exactsourceзакрываетпропущенныеedges.
GraphAccountWindowController.cs importsразрешенысомнительно(namespacecandidates),
impactdepth2=0 противоречитявнымfactorycalls; это ограничениеC#AST, не отсутствие
runtimeuse. NativeRibbon/COM/WebViewmessages/callbacks — DYNAMIC_RUNTIME.

## Подтверждённые пути Windows

PowerPoint:
`Ribbon1.Designer.cs:189 update_btn.Click` →
`Ribbon1.cs:148 Open_version_form` →
`ChartEditorControllerFabric.GetAccountController(callback).Open()`.

Excel:
`Ribbon1.Designer.cs:143 update_btn.Click` →
`Ribbon1.cs:54 update_btn_Click` → тотжеfactory.Open.
Локализация обеихкнопок — «Информация о программе»; ExcelRibbon1.ru.resx142,
PPRibbon1.ru.resx209. Это actualnativeentry, не вызовribbonhandlerизтеста.

Factory `ChartEditorControllerFabric.cs:60` создаёт AccountWindowController,
EditorConfigTypeAccount, ChartEditorForm(Account), Initialize; подписывает
UserDataReceivedcallback и отписываетего приClosed. NativeChartEditorForm
разрешаетaccount.html через Utils.GetEditorPage. ПриAccount constructor задаёт
начальныеwidth/height0; видимостьготовогоокна должнаподтверждаться runtime,
одногоFormhandleнедостаточно.

`Controllers/AccountWindowController.cs:22` передаёт config.version из
Utils.GetVersion (DLLProductVersion). Browser`src/ms-office-specific/account.ts`
получаетconfiguration/userInfo, создаёт actualAppInfo.svelte и передаётversion.
`window.slider_globals.save/delete` здесьпустые; onLogin/onLogout публикуют
userInfo, callbackвRibbon вызываетSetUserData. AppInfoсоздаётсясallowLogouttrue.
Следовательно, About содержитучётныевозможности, а не толькостатичныйтекст.
СсылкиopenUrl могутзапускатьвнешнийбраузер; онивнепроверкиopen/close.

НормальныйnativeX закрываетсвоюform иfactoryотписываетcallback. Подтверждённого
контрактаEscape→close не найдено: Escapeтолькоcharacterization, неFAILесли
окнонепредусматриваеттакогозакрытия. Не закрыватьPowerPoint/Excel вместоAbout.

## Узкий native checklist

Для каждогоhost — отдельныйownedдокумент и собственное окно редактора. До About
записатьзначениеконтрольнойячейки/метки, charttype и serializedmodelhash,
видимостьредактора и nativehostPID; не записыватьemail/ключи/учётныеданные.

| Случай | Действия | Ожидаемое и статус |
| --- | --- | --- |
| A1 | Из ribbonhost безоткрытогоредактора открыть «Информация о программе» | Окно видимо/читаемо, реальныйAppInfoконтент и version, а не пустойplaceholder; NOT_RUN |
| A2 | ЗакрытьAbout штатнымX, native открыть редакторсобственнойдиаграммы | Hostжив, диаграмма редактируется, модельнеизменна; NOT_RUN |
| A3 | С открытымредакторомпроверитьдоступностьnativeAboutentry; еслидоступна, открытьAbout и закрытьX | Возвращаетсятотжеeditor, контрольныйтекст/данныеостались; blockednativebutton фиксироватькакrouteavailability, не вызываяhandlerобходом; NOT_RUN |
| A4 | Дваждыпоследовательноopen→X→open→X | Нет зависшегоoverlay/потериввода; обаокнадоступны, исходныйeditorработает; NOT_RUN |
| A5 | ВAboutнажатьEscapeбезкаких-либодругихкнопок | Записатьcharacterization; еслиостаётся, закрытьX. Данные/учётноесостояниенеизменны; NOT_RUN |
| A6 | ВернувшисьизAbout, изменитьконтрольныйтекстсобственнойдиаграммы и обычносохранить | NativeSaveChart/hostSave/reopenдоказываютработоспособностьпоследующегоeditorflow; этоотдельныйpersistenceконтроль,NOT_RUN |
| A7 | PPAbout иExcelAbout открытьпоследовательно, не одновременноинструментироватьразнымиWebViewoptionsобщийUDF | Каждыйhostоткрываетсвойконтент/версию, закрытиеодногонеубиваетдругой; NOT_RUN |

ВерсиюсравниватьсустановленнойDLLProductVersion, а неcorebranch/имяMSI без
проверкиmetadata. СтрокаUIможетиметьдругоеформатирование; контрактnumericidentity
уточнитьприразличияхrc/buildsuffix, не объявлятьошибкуизформатирования.

## Пять техник и достаточность

- Эквивалентность: PP/Excel; editorзакрыт/открыт; первое/повторноеAbout; X/Escape.
- Домен: nativehost→ribbon→Accountform→WebViewconfiguration→AppInfo→close→editor.
  Accountwindowотделён отEditorwindowиBackgroundAccountService.
- Границы:0/1/2последовательныхоткрытия, переходactiveeditor/host, первыйclose.
- Позитивные: видимыйконтент/version, normalX, возврат и обычнаяработаредактора.
- Негативные: Escape/noactionнеизменяютданные; нетзависшегоoverlay, чужойeditor
  не закрыт. CredentialactionsиexternalURLне выполняются.

МинимальнонужныA1/A2/A3/A4отдельноPP/Excel, сохранностьконтрольноймодели и
возвратactualinput. A5неимеетстрогогоcloseoracle. A6проверяетlifecycleзаAbout,
нонепринимаетвесьрелиз. Невозможностьнажатькнопкуприподлинномmodaleditor
отмечатьTESTABILITY_GAP/routeavailability; не подменятьnativeвызовомAPI.
Даже при подтверждённом mapping28834→About WindowsAboutsmokePASS не становится task28834PASS: клиентский startup license failure требует отдельного доказательства исправления.


## Разделение рисков и допустимые проверки

Все строки ниже — **NOT_RUN** автором. Не смешивать среду WebView2, запуск лицензионного background service и поверхность About в один вердикт.

| Домен / класс | Условие без изменения конфигурации | Проверка и независимый oracle | Граница вывода |
| --- | --- | --- | --- |
| Healthy | Уже работающий PP, отдельно Excel, существующее штатное состояние лицензии | A1–A4: видимый AppInfo/version, X, повторное открытие и возврат к своей модели | PASS только healthy About surface; не воспроизведение клиентского startup failure |
| Uninitialized license background | Только естественно наблюдаемое состояние, где штатная startup-обработка не начинается | Зафиксировать host/version, время и доступный диагностический статус без секретов; окно About не должно оставаться без содержимого без объяснения. Сопоставить с developer error log, когда он доступен | Нельзя объявлять ту же причину лишь по белому окну; не отключать/не сбрасывать лицензию для опыта. При недоступном состоянии NOT_RUN/TESTABILITY_GAP |
| Protected View | Только уже имеющийся документ в штатном Protected View; не менять Trust Center/zone policies | Записать доступность native ribbon/About и сообщения host. Если entry заблокирована Office, фиксировать route availability, не обходить её API | Поддержка About внутри Protected View пока UNKNOWN; блокировка host не автоматический product FAIL |
| Large input | Только существующий собственный большой документ/диаграмма, без системной нагрузки и без изменения лицензии | Те же A1/A2/A4 и сохранность контрольных данных; отдельно измерить время до видимого контента и работоспособность после закрытия | Числовой timeout/SLA не задан: измерение characterization, не произвольный FAIL. Большие значения/строки не вводить в activation/key fields |

Негативные проверки ограничены отменой/закрытием и сохранностью данных; ввод неверных ключей, logout/login, изменение AccountService, очистка SA/EBWebView и любые попытки обойти активацию исключены. Наблюдаемое предупреждение «требуется WebView2» отдельно расследовать по фактическому исключению и process options: generic сообщение само по себе не доказывает отсутствие runtime или повтор28834. Параллельная GUI-сессия root и её запуск не считаются выполнением этого чек-листа.


## Native Excel healthy smoke — 15.10.2026

Root выполнил A1/A2/A4 на уже работающем Excel PID31000: штатная лента →
«Информация о программе» → видимое содержимое с12.0.0.0 → X → повторное
открытие → X → native «Изменить диаграмму». Версия совпала с ProductVersion
установленного PowerPointAddIn4.ChartEditor.dll. После возврата ID своей
диаграммы и все значения трёх рядов сохранились: **PASS ограниченного healthy
smoke**. Raw receipts в ignored artifacts/ms-about-excel-*.json. Исходный hash
открытой книги до опыта не получен из-за sharing: byte-identical не заявляется.

PowerPoint этот smoke ещё не прошёл. A3/Protected View/естественный
uninitialized startup/large input — NOT_RUN. Клиентский28834 остаётся
не принят: здоровая локальная среда не воспроизводит описанный startup failure.
