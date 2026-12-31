# File-oracle закрытого PPTX

## Область

Новый API даёт неграфическое supporting evidence по одному стабильному снимку
PPTX. Он не запускает host, не закрывает процесс и не доказывает normal close,
forced cleanup, save barrier или reopen. Результат fixture не меняет migration,
product oracle, qualification либо production trust registry.

Старые `inspectSliderShapes(path)` и
`inspectSlideImageFingerprints(path)` сохраняют сигнатуры и permissive-поведение.
Строгие ZIP/OOXML-проверки включаются только через additive API:

```ts
const snapshot = await createPptxSnapshot(file, limits);
const shapes = inspectSliderShapesFromSnapshot(snapshot);
const images = inspectSlideImageFingerprintsFromSnapshot(snapshot);
const observation = await observePptxFile(file, { limits, lockPaths });
```

`observePptxFile()` создаёт ровно один snapshot. Byte hash, shapes, модели и
images читаются из его приватного archive. `entryNames` immutable, а чтение
entry возвращает копию buffer; mutable archive наружу не передаётся.

## Стабильность source

Reader открывает regular file read-only, сверяет identity path/handle, size и
mtime до и после чтения и фактически прочитанный размер. Подмена либо изменение
даёт `PPTX_SNAPSHOT_CHANGED`. Snapshot остаётся неизменным после последующей
замены source path. Это доказывает согласованность байтов одного observation,
но не штатное закрытие приложения.

## Strict ZIP/OOXML bounds

Defaults `DEFAULT_PPTX_SNAPSHOT_LIMITS`:

| Параметр | Значение |
| --- | ---: |
| `maxInputBytes` | 128 MiB |
| `maxEntries` | 4096 |
| `maxEntryUncompressedBytes` | 64 MiB |
| `maxTotalUncompressedBytes` | 512 MiB |
| `maxCompressionRatio` | 100 |

Каждый параметр можно уменьшить или увеличить явным `limits`. Значения должны
быть положительными safe integers. Preflight до extraction проверяет EOCD,
central/local headers, CRC, declared sizes, методы store/deflate, имена,
duplicates/aliases и ranges. Multi-disk, ZIP64, encryption, unsafe names и
неподдержанные features отклоняются. После `fflate.unzip` повторно проверяются
фактические entry set, размеры, общий объём и CRC. Собственный unzip backend не
реализуется.

Минимально обязательны `[Content_Types].xml`, `_rels/.rels`,
`ppt/presentation.xml` и `ppt/_rels/presentation.xml.rels`. Поэтому корректный
package без Slider shapes даёт counts 0, а повреждённый ZIP, неполный OOXML,
malformed relationships либо отсутствующий OLE/image target — ошибку, не пустой
PASS.

## Observation schema V1

- `source.byteSha256` — точные bytes ZIP, включая ZIP metadata;
- `shapes.modelSha256` — ordered-массив полных Slider models;
- `shapes.datasetSha256` — ordered-проекции data-bearing полей `categories`,
  `data`, `dataLabels`, `datasets` и `series` с сохранением отсутствующих полей;
- `images.ordered[].sha256` — bytes конкретного image target;
- `images.imageSha256` — ordered-массив image observations.

Эти hashes не взаимозаменяемы. Object keys сортируются, но значимые массивы,
shape order и duplicates сохраняются. `number`, `string`, `boolean`, `null` и
отсутствующее поле различаются; `undefined`, non-finite number и non-JSON object
отклоняются. Перепаковка может изменить byte hash при неизменных model/dataset/
image hashes. Сценарий byte invariance всё равно сравнивает `byteSha256`.

Counts имеют разные смыслы:

- `sliderShapeCount` — распознанные Slider legacy и Slider OLE shapes;
- `sliderOleShapeCount` — только распознанные Slider OLE shapes;
- `legacySliderShapeCount` — только распознанные legacy Slider shapes;
- `packageOleRelationshipCount` — все OOXML relationships типа `oleObject`,
  включая не-Slider OLE;
- `packageEmbeddingEntryCount` — все package entries под `ppt/embeddings/`.

## Locks

Проверяются только явно переданные `lockPaths`. Статусы: `PRESENT`, `ABSENT`,
`UNREADABLE`. Reader не удаляет и не переименовывает locks или документы.
`ABSENT` и поле `lifecycle: NOT_PROVEN` не означают normal close либо successful
cleanup. Lifecycle adapters этим API не изменяются.

## Первая волна

`WAVE_1_FILE_ORACLE_TRACEABILITY` закрепляет семь scenario IDs. Пять строк имеют
только `SUPPORTING_FILE_ORACLE` и всё равно требуют native evidence. UI-only
`0cf264d3dfa69cccec24-29291f2a4b1283c77138` и
`aaa6829716ad120aad66-d7a8e0a442e0dce6ae3d` остаются `ORACLE_REQUIRED`.
