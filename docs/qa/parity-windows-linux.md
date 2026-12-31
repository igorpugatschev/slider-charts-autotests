# Сверка исходных вариантов #2 · Windows, 24.12.2026

На `8da988a` собрали [матрицу](parity-windows-linux.json) из `scenarios.json`.
`windowsR7Presentations` содержит 445 выбранных вариантов, `other` — остальные
419. Для каждой пары `caseId`, `variant` указаны исходные `legacyIds`.
Позиции строки `profiles` соответствуют массиву профилей в начале файла:
`S` — SELECTED, `G` — TESTABILITY_GAP, `N` — NOT_RUN. Это снимок выбора
команд. Применимость и исполнение на хосте по нему не подтверждаются.

Из 445 тех же пар в Р‑7 Презентациях macOS выбраны 303, на каждой Linux — 5,
в Excel Windows — 2. В прочих профилях пересечение пустое, включая Р‑7
Таблицы Windows с 11 собственными вариантами. Совпадение по смыслу при
разных ID требует проверки шагов, входов и ожидаемого результата.

Всего 870 исходных идентификаторов соответствуют 864 парам. 524 пары
выбраны хотя бы раз, 340 требуют разбора. Относительно `aef1426` добавлен
диалог языка (`80c4621ed02bc7f7cef1-06c77837cf8c7babfe63:default`, редактор).
Обе `BUG-R7-BAR-023` сохранены отдельно: округление процентов и лицензия
после перезапуска. Контрольные выборки all/windows/macos: 469 → 470,
426 → 427, 90 → 91; ни один исходный ID не потерян.

Воспроизведение на исходной ревизии:

```text
node --import tsx scripts/run-test-suite.ts --scope all --collect-only
node --import tsx scripts/check-shared-scope.ts <каталог-сборки>
node --import tsx scripts/run-test-suite.ts --suite product --platform all --native --collect-only
```

Для последней команды повторить с `windows` и `macos`. Каталог сборки —
папка первого файла из `summaries`. Сравнить пары и `legacyIds` в
`scenarios.json`, каждую позицию матрицы с `profiles[имя].status`.
`inventory.json` хранит исходные тесты; `configs/scenario-sources.json`
и `configs/scenario-baseline.json` доступны в Git на `8da988a`.
