# Инвентаризация контрактов host/editor

## Назначение

Этот документ фиксирует baseline контрактов между `slider-charts-ms-office` host-слоем и `slider-charts-core` editor-слоем. Автотесты используют baseline как ранний drift detector: если product-side контракт меняется, изменение должно быть осознанно отражено в тестах и документации.

## Source files

| Репозиторий | Файл | Роль |
|---|---|---|
| `slider-charts-core` | `src/ms-office-specific/communication.ts` | TypeScript-типы сообщений, RPC и Office shape |
| `slider-charts-core` | `src/ms-office-specific/officeMediator.ts` | WebView2 bridge, `postMessage`, request/response |
| `slider-charts-core` | `src/ms-office-specific/rpcClient.ts` | RPC client |
| `slider-charts-core` | `src/ms-office-specific/rpcServer.ts` | RPC server |
| `slider-charts-ms-office` | `PowerPointAddIn4.ChartEditor/BrowserMessage.cs` | C# envelope для WebView2 сообщений |
| `slider-charts-ms-office` | `PowerPointAddIn4.ChartEditor/Service/WebCommunicationService.cs` | C# отправка сообщений в WebView2 и callbacks |

## Office mediator message types

- `loaded`
- `closingWindow`
- `paste`
- `error`
- `delete`
- `requestSheetFile`
- `requestSheetSelection`
- `requestSheetData`
- `linkChangeResponse`
- `chartStatusResponse`
- `ping`
- `focus`
- `fail`
- `commonStatus.changed`
- `charts.updated`
- `requestFile`
- `openUrl`
- `userInfo`
- `log`

## RPC commands

- `getAll`
- `updateAll`
- `checkAll`
- `update`
- `editPath`

## Правило обновления baseline

Baseline обновляется только вместе с evidence:

- какая revision product repo изменила контракт;
- какой message type или RPC command добавлен/удален;
- какие test cases и fixtures затронуты;
- нужен ли временный `SKIP(reason)` или ручной пробел покрытия.

Текущий automated coverage:

- `tests/inventory/communication-contract.spec.ts`
- `tests/contract/browser-message.spec.ts`
- `tests/contract/rpc.spec.ts`
- `tests/contract/office-shape.spec.ts`
