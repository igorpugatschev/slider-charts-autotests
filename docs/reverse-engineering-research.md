# Исследование установленного payload

## Пилот Windows 16.11.2026: задачи 29056, 29114, 29196

Выполнен статический анализ трёх файлов из Downloads (пакеты 12.0.2).
Установщики и извлечённые компоненты не исполнялись. Product host/build runtime:
NOT_RUN. Версия пакета сама по себе не подтверждает source binding.

| Пакет | SHA-256 |
| --- | --- |
| EXE | `25c640dfaca61e77f45dc459ab6223cd947667635bf1daad401e2fe5d6213e6f` |
| DEB | `8d48e43e413a897eb5ac207c26558ba2f9396f5240f8ff3b96591e50613db1cb` |
| RPM | `cfbc0c7cbbba7b18927b799568294ccbf14f1bd6bddc73b899e28d39b6769dfd` |

DEB/RPM содержат одинаковый slider.plugin (SHA-256
`94ca6182c17bd5e86ddccba64f1c05de5ea611130f94fbe663cc801a0d13c2a6`).
Все 33 JS/JSON-файла из этого плагина побайтно совпадают с файлами,
извлечёнными из EXE → Burn CAB → MSI → embedded cab1.cab.
MSI читался через WindowsInstaller OpenDatabase mode 0; custom actions не запускались.

29196: в общем plugin-loader.js подтверждены `http://localhost:49254` и
`ws://localhost:49255`. В Windows MSI есть `CA_RemoveLegacySliderCA`, target
`RemoveSliderRootCertificate`. DEB preinst и RPM prein содержат удаление старого
CA; DEB postrm и RPM postun — очистку при удалении. Это наличие кода, а не
подтверждённая очистка системного хранилища. Bind сервера, успешность upgrade,
привязка открытого файла и сохранение HTTPS в MS Office — NOT_RUN.

29114: DEB postinst и RPM posttrans вычисляют REAL_GROUP через
`/usr/bin/id -gn "$REAL_USER"`. Runtime установки и проверки владельцев на
Debian/RedOS/Alt — NOT_RUN; доступность Linux-хоста не подтверждена.

29056: установлено несоответствие состава пакетов ожидаемому ретесту.
В общем scripts/662.js recovered makeEditable (`h0`) не содержит scaleFactor:
font-size выводится как `${part.font.size}px` без scaleFactor. Ветвь исправления
Backspace также прежняя: `if(n&&!n.isSameNode(e))`, без проверки parent DIV.
Это противоположно точным source diff `eaafa6c5` и `4f637685`.
Два обязательных исправления отсутствуют во всех трёх пакетах. Наличие всех
остальных пяти исправлений отдельно не доказано; полный fixed-build verdict
29056 не выставляется. Source feed `86643718`, Graphify CURRENT/PARTIAL,
реальный scoped query makeEditable/richLabelTextUtils выполнен.

Статические assertions: 4 PASS (равенство Linux-плагинов, 33 Windows-файла,
HTTP и WS URL), 2 FAIL (наличие scaleFactor и DIV guard).
Evidence и диагностические скрипты находятся в ignored
`.reports/pilot-packages/`, `.reports/inspect-pilot-packages.cjs`,
`.reports/read-pilot-msi.ps1`, `.reports/pilot-package-checks.cjs`.
Это проверки состава пакетов; продуктовые runtime FAIL из них не выводились.

Следующий шаг: получить общую сборку с исправлениями 29056 либо явно провести
на текущей сборке baseline-воспроизведение. Для 29114/29196 продолжить отдельные
платформенные install/upgrade/uninstall и функциональные проверки после
подготовки соответствующего host. Отчёт в Bitrix публикуется после ревью.

`npm run qa:reverse-engineering` выполняет только статический read-only осмотр
одного явно указанного файла. Он не запускает payload, не устанавливает
декомпиляторы и не изменяет продуктовую папку. Evidence попадает только в
ignored `.reports`.

```powershell
npm run qa:reverse-engineering -- --adapter javascript-bundle-static --payload C:\approved\installed.bundle.js --evidence-root .reports\reverse-engineering --selector label
```

`javascript-bundle-static` даёт только inventory потенциально опасных DOM
signals; это не доказательство достижимости. Для `.NET` режим
`dotnet-ilspy-json` вызывает только явно заданный локальный read-only adapter
и именованные методы; его установка, поиск через PATH и запуск payload не
входят в штатный CI.

```powershell
npm run qa:reverse-engineering -- --adapter dotnet-ilspy-json --tool C:\tools\ilspy.exe --payload C:\approved\SliderDiagram.dll --evidence-root .reports\reverse-engineering --selector SliderDiagram.Editor.Save
```

Перед тест-дизайном результат связывается с Graphify и record алгоритма:
`input → transformation → state → output → independent oracle`. Для каждого
input обязательны positive/negative/equivalence/boundary проверки; для чисел —
`NaN`, infinities, слишком малые/большие значения; для text, достижимого в
WebView/HTML/URL/CSS sink, — XSS obligations. Неизвестный expected остаётся
`ORACLE_REQUIRED`, а payload без source binding —
`PAYLOAD_ANALYZED_SOURCE_UNBOUND`.
