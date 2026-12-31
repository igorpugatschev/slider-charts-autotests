# Identity установленного payload и source binding

## Назначение и границы

Модуль `src/payload/payload-source-binding.ts` реализует только общий fail-closed
контракт блока 1. Он не квалифицирует host, не запускает Office/Р-7, не выполняет
installer, не обращается к сети и не является file-oracle пользовательского
документа.

Контракт разделяет три класса сведений:

- `OBSERVED_BYTES` — SHA-256 фактически прочитанных установленных компонентов
  Slider Diagram (`plugin`, `core`, `service`);
- `DECLARED_METADATA` — заявленные target и сведения о vendor host; совпадение
  Р-7, PowerPoint или Excel не доказывает identity Slider Diagram;
- `VERIFIED_BINDING` — результат проверки observed component set по доверенному
  build provenance.

Hash installer/package и hashes установленных product-компонентов имеют разные
смыслы. Текущий provenance-контракт принимает только полный набор установленных
`plugin/core/service`; installer hash в него не подставляется.

## Trust model

`PayloadBuildProvenance` сам по себе не доверен. JSON со строкой commit и SHA-256
этого же JSON не создают provenance. `CONFIRMED` возможен только когда:

1. SHA-256 исходных bytes provenance точно совпал с digest, который отдельно
   закреплён в `configs/payload-build-trust.json`;
2. anchor содержит ссылку на проверяемое origin build evidence;
3. platform, payload kind, payload id и host совпали;
4. полный набор `plugin/core/service` и каждый component hash совпали;
5. schema не содержит неизвестных полей.

Production registry изначально пуст. Поэтому реальный запуск остаётся
`UNBOUND`, пока origin build evidence не проверен и его digest не добавлен
отдельным review. Положительный unit fixture закрепляет только fixture provenance
и не переносит доверие на реальную установку.

`sourceAndHost()` и `sourceIdentity()` qualification-скриптов описывают версию
framework и host metadata, а не source SHA продукта. `verifyMacPayload()` также
не аттестует payload → source commit; эти значения не используются как anchor.

## Безопасный capture

Capture читает только абсолютные component paths из request и не сканирует
каталоги. Отклоняются path escape, secret-like имена (`.env`, `auth.json`,
`*token*`, `*secret*`, `*.key`, `*.pem`), symlink/junction в цепочке пути,
hardlink, каталог/FIFO и иной необычный тип, отсутствующий файл, превышение
лимита и изменение файла во время чтения. Ошибка любого компонента прекращает
весь capture; частичный отчёт не записывается.

Проверка использует общий `readMacEvidenceFile()` как переносимый безопасный
reader. Название функции историческое; его contract работает без GUI и не
выдаёт Mac/native verdict.

## CLI

```powershell
npm run qa:payload:capture -- `
  --request <fixture-request.json> `
  --output <new-result.json> `
  [--provenance <fixture-provenance.json>]
```

Request содержит `schemaVersion`, `payloadId`, `payloadKind`, `platform`,
`host`, абсолютный `productRoot`, `vendorHost` и явный непустой список
`components` с `id`, `kind`, `path`. CLI не перезаписывает существующий output.
Exit codes: `0` — только `CONFIRMED`; `2` — корректный capture с `UNBOUND`;
`1` — schema/IO/safety failure без отчёта.

До отдельного review реальных путей CLI разрешено запускать только на
собственных временных fixtures. Команда не запускает binary для получения
версии, приложение, GUI, installer или сетевой build.

## Платформенные границы текущей проверки

Windows unit выполняет junction rejection и deterministic file-change control.
Фактическое выполнение file-symlink control на macOS/Linux в Windows-сессии —
`NOT_RUN`; оно не считается Mac/Linux PASS. Общий контракт и synthetic fixture
не заменяют установленный payload или native runtime evidence.
