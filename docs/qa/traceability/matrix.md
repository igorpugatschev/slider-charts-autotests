# Матрица трассировки

| TC | Checklist ID | Risk | Automation target | Status |
|---|---|---|---|---|
| TC-SRC-001 | FD-SEC-001 | Product source mutation | `tests/inventory/product-repos-guard.spec.ts`, `npm run qa:guard` | automated |
| TC-SRC-002 | FD-BLD-001..003 | Source drift | `tests/inventory/source-files.spec.ts`, `npm run qa:inventory` | automated |
| TC-CON-001 | FD-BRIDGE-001..005 | Message schema drift | `tests/inventory/communication-contract.spec.ts` | automated |
| TC-CON-002 | FD-BRIDGE-004 | BrowserMessage mismatch | `tests/contract/browser-message.spec.ts` | automated |
| TC-CON-003 | FD-BRIDGE-004 | Request id lost | `tests/contract/rpc.spec.ts` | automated |
| TC-CON-004 | FD-LINK-006 | RPC callback mismatch | TS unit | planned |
| TC-GEO-001 | FD-GEO-001..002 | Wrong size conversion | `tests/contract/office-shape.spec.ts` | automated |
| TC-GEO-002 | FD-GEO-003..004 | Bad paste geometry | `tests/contract/office-shape.spec.ts` | partial |
| TC-LINK-001 | FD-LINK-001..002 | Excel selection contract drift | adapter unit | planned |
| TC-LINK-002 | FD-LINK-003 | Cell type conversion broken | adapter unit | planned |
| TC-LINK-003 | FD-LINK-004 | Link status not returned | contract/browser | planned |
| TC-LINK-004 | FD-LINK-006 | Failed updates hidden | `tests/contract/rpc.spec.ts` | partial |
| TC-DIAG-001 | FD-DIAG-001 | Waterfall values/totals broken | Future chart payload fixture + render smoke | planned |
| TC-DIAG-002 | FD-DIAG-002 | Axis/date settings render wrong labels | Future Playwright editor smoke | planned |
| TC-DIAG-003 | FD-LINK-001..006 | Linked Excel update loses status/data | Future linked data contract + Desktop E2E | planned |
| TC-DIAG-004 | FD-DIAG-003 | Chart style settings are not persisted | Future serialization/visual smoke | planned |
| TC-DIAG-005 | FD-AI-001 | AI-created chart loses source data | Manual charter until deterministic AI strategy | manual |
| TC-WEBVIEW-001 | FD-BRIDGE-001..005 | WebView bridge unavailable | `tests/webview/webview-bridge-mock.spec.ts` | automated |
| TC-UI-001 | FD-BRIDGE-001..002 | Editor bootstrap fails | `tests/webview/editor-bootstrap.spec.ts` | controlled `SKIP(reason)` until editor target is running |
| TC-UI-002 | FD-OBS-001 | JS errors hidden | `tests/webview/error-forwarding.spec.ts` | automated |
| TC-OFFICE-001 | FD-HOST-001 | Add-in startup failure | `tests/desktop-office/power-point-launch.spec.ts` | controlled `SKIP(reason)` until runner |
| TC-OFFICE-002 | FD-E2E-001 | Insert chart broken | Desktop E2E | blocked until runner |
| TC-OFFICE-003 | FD-E2E-004 | Linked update broken | Desktop E2E | blocked until runner |

## Связь backlog ID с foundation tests

| Backlog ID | Автоматизация | Статус |
|---|---|---|
| QA-0002 | `tests/inventory/source-files.spec.ts`, `scripts/qa-inventory.ts` | DONE |
| QA-0003 | `tests/inventory/product-repos-guard.spec.ts`, `scripts/qa-guard.ts` | DONE |
| QA-0101 | `tests/inventory/communication-contract.spec.ts` | DONE |
| QA-0102 | `tests/webview/webview-bridge-mock.spec.ts` | DONE |
| QA-0202 | `tests/webview/editor-bootstrap.spec.ts` | DONE с controlled `SKIP(reason)` при недоступном editor target |
| QA-0501 | `docs/qa/diagrams-product-qa.md` | DONE |
| QA-0502 | Future chart fixtures | READY |
| QA-0503 | Future chart payload contract tests | READY |
| QA-0504 | Future linked data contract tests | READY |
