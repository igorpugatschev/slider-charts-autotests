# Проверка cohort number-format

Штатный consumer проверяет сохранённый artifact матрицы форматов независимо от
GUI-прогона:

```powershell
npm run qa:number-format-cohort -- --artifact <artifact.json> --binding <binding.json> --output <result.json>
```

Consumer читает binding только из явно указанного файла. Он не подставляет SHA,
время, документ или target из текущего checkout. Выходной файл не
перезаписывается. Коды завершения: `0` — `SUPPORTED_CONTRACT`, `2` —
`INCOMPLETE`, `1` — неверные аргументы, JSON или форма входа.

Artifact и binding читаются общим bounded/stable metadata reader с лимитом
4 MiB. До JSON parser отклоняются secret-like имена, junction/symlink,
hardlink, каталог и изменение файла во время чтения. Ошибка CLI печатает только
стабильный content-free код класса `READ_FAILURE`, `JSON_INVALID`, `INVALID`,
`INPUT_UNSAFE`, `INPUT_TOO_LARGE` или `INPUT_SECRET_PATH`; path, JSON content и
текст неожиданного exception в stderr не попадают.

Semantic artifact обязан содержать для каждого из 12 cases:

- `caseId`, `expectedFormat`, `runId`, `documentId`, `payloadSha256`,
  `observedAt`;
- три phases с теми же provenance fields и raw `cells`;
- `observedAt` case и phases внутри `startedAt..completedAt` binding.

Raw cells проверяются общим `inspectBarXlsxCells` contract. Поля
`importedModelFormat` и `ooxmlModelFormat` остаются diagnostics. Legacy artifact
без binding/raw readback читается совместимо, но получает `INCOMPLETE`.
Перед вызовом общего oracle cohort boundary требует уникальные координаты
`row:column` и конечные числовые значения. Duplicate coordinate получает
`NUMBER_FORMAT_PHASE_CELL_DUPLICATE`, `NaN`/`Infinity` —
`NUMBER_FORMAT_PHASE_READBACK_INVALID`; общий oracle и остальные callers не
изменяются.

Physical producer добавляет фактические `runId`, путь документа и timestamps.
Qualified outer binding появляется только когда до GUI-запуска явно заданы все
переменные:

- `SLIDER_NUMBER_FORMAT_SCENARIO_ID`;
- `SLIDER_NUMBER_FORMAT_VARIANT_ID`;
- `SLIDER_NUMBER_FORMAT_PROFILE_ID`;
- `SLIDER_NUMBER_FORMAT_MANIFEST_REVISION`;
- `SLIDER_NUMBER_FORMAT_PAYLOAD_SHA256`.

Отсутствующие target fields не выводятся из окружения косвенно: artifact
остаётся совместимым legacy input и не квалифицируется автоматически.
