# Перенос49CLI —29.10.2026

Основной маршрут и команды: [переносимое исполнение](portable-execution.md).
Общий transport — runSubprocess, shell:false/literal argv, close awaited.
Selectors/env/roles/worker settings/license lock labels сохранены; dependent
flows не распараллелены. Полный список:

| CLI | Перенос |
|---|---|
| `scripts/run-r7-axis-label-layout.ts` | Простой wrapper, async subprocess |
| `scripts/run-r7-column-style-reuse.ts` | Простой wrapper, async subprocess |
| `scripts/run-r7-crash-recovery.ts` | Простой wrapper, async subprocess |
| `scripts/run-r7-fill-persistence.ts` | Простой wrapper, async subprocess |
| `scripts/run-r7-fill-pixel-oracle.ts` | Простой wrapper, async subprocess |
| `scripts/run-r7-formula-language-matrix.ts` | Простой wrapper, async subprocess |
| `scripts/run-r7-formulas.ts` | Простой wrapper, async subprocess |
| `scripts/run-r7-grouped-bar-annotation-transitions.ts` | Простой wrapper, async subprocess |
| `scripts/run-r7-grouped-bar-axes.ts` | Простой wrapper, async subprocess |
| `scripts/run-r7-grouped-bar-column-style.ts` | Простой wrapper, async subprocess |
| `scripts/run-r7-grouped-bar-core.ts` | Простой wrapper, async subprocess |
| `scripts/run-r7-grouped-bar-creation.ts` | Простой wrapper, async subprocess |
| `scripts/run-r7-grouped-bar-data-structure.ts` | Простой wrapper, async subprocess |
| `scripts/run-r7-grouped-bar-data-transitions.ts` | Простой wrapper, async subprocess |
| `scripts/run-r7-grouped-bar-fill.ts` | Простой wrapper, async subprocess |
| `scripts/run-r7-grouped-bar-labels-legend-table.ts` | Простой wrapper, async subprocess |
| `scripts/run-r7-grouped-bar-manual-formulas.ts` | Простой wrapper, async subprocess |
| `scripts/run-r7-grouped-bar-sorting-annotations.ts` | Простой wrapper, async subprocess |
| `scripts/run-r7-grouped-bar-xlsx-conditional.ts` | Простой wrapper, async subprocess |
| `scripts/run-r7-grouped-bar-xlsx-formats-formulas.ts` | Простой wrapper, async subprocess |
| `scripts/run-r7-grouped-bar-xlsx-inputs-update.ts` | Простой wrapper, async subprocess |
| `scripts/run-r7-grouped-bar-xlsx-path-recovery.ts` | Простой wrapper, async subprocess |
| `scripts/run-r7-label-collision.ts` | Простой wrapper, async subprocess |
| `scripts/run-r7-license-deactivation.ts` | Простой wrapper, async subprocess |
| `scripts/run-r7-license-expiry.ts` | Простой wrapper, async subprocess |
| `scripts/run-r7-license-invalid-key.ts` | Простой wrapper, async subprocess |
| `scripts/run-r7-license-role-probe.ts` | Простой wrapper, async subprocess |
| `scripts/run-r7-license-transitions.ts` | Простой wrapper, async subprocess |
| `scripts/run-r7-microsoft-excel-copy-paste.ts` | Простой wrapper, async subprocess |
| `scripts/run-r7-opened-microsoft-excel-workbook.ts` | Простой wrapper, async subprocess |
| `scripts/run-r7-opened-workbook.ts` | Простой wrapper, async subprocess |
| `scripts/run-r7-rounding-selection.ts` | Простой wrapper, async subprocess |
| `scripts/run-r7-rounding.ts` | Простой wrapper, async subprocess |
| `scripts/run-r7-scale-break-decision.ts` | Простой wrapper, async subprocess |
| `scripts/run-r7-stack-rules.ts` | Простой wrapper, async subprocess |
| `scripts/run-r7-transitions.ts` | Простой wrapper, async subprocess |
| `scripts/run-r7-visual-regression.ts` | Простой wrapper, async subprocess |
| `scripts/run-r7-xlsx-color-hash.ts` | Простой wrapper, async subprocess |
| `scripts/run-r7-xlsx-conditional.ts` | Простой wrapper, async subprocess |
| `scripts/run-r7-xlsx-formats.ts` | Простой wrapper, async subprocess |
| `scripts/run-r7-xlsx-formulas.ts` | Простой wrapper, async subprocess |
| `scripts/run-r7-xlsx-number-boundaries.ts` | Простой wrapper, async subprocess |
| `scripts/run-r7-xlsx-number-matrix.ts` | Простой wrapper, async subprocess |
| `scripts/run-r7-enterprise-session.ts` | Ordered flow: async subprocess/FS, тот же порядок и locks |
| `scripts/run-r7-percent-enterprise-session.ts` | Ordered flow: async subprocess/FS, тот же порядок и locks |
| `scripts/run-r7-license-expiry-session.ts` | Ordered flow: async subprocess/FS, тот же порядок и locks |
| `scripts/run-r7-percent-license-expiry-session.ts` | Ordered flow: async subprocess/FS, тот же порядок и locks |
| `scripts/run-r7-grouped-bar-label-style-layout.ts` | Ordered flow: async subprocess/FS, тот же порядок и locks |
| `scripts/run-r7-grouped-bar-labels-external-legend.ts` | Ordered flow: async subprocess/FS, тот же порядок и locks |

В ordered sessions только новый activation report текущего scenario/roles/run
разрешает продолжение. Ошибки body/cleanup сохраняются вместе; lock releases
awaited. Два Atomics.wait заменены проверкой процессов/CDP/application locks
с deadline, включая late-free отрицательный control. Native process-tree
отмена через direct-child timeout не включена.

Typed guards защищают эти49CLI, два новых scripts/lib helpers, Windows process
backend и новые config/CLI/native adapters. Оставшиеся23blocking identities
в8модулях перечислены в configs/async-blocking-baseline.json; baseline не
регенерировался ради зелёного lint. Это legacy dev/archive/ZIP calls, не новые
разрешения добавлять Sync I/O.

Windows10.0.26220/Node22.22.0:145simple tests PASS31.568s/3workers; ordered
58×2=116PASS33.7s/2workers;0SKIP/flaky. Safe Node stub подтверждает literal args,
env, success/nonzero/ENOENT; настоящий ESLint API — positive/negative guards.
Эти результаты не являются native qualification соответствующих49GUI flows.
Native Mac и Linux CLI routes этих49wrappers NOT_RUN. Итоговый общий framework
и отдельная native qualification — в [статусе](../PROJECT_STATUS.md).
