import { readFile } from "node:fs/promises";
import { URL, fileURLToPath } from "node:url";
import { blockingRule } from "./scripts/eslint/async-safety.mjs";
const repoRoot = fileURLToPath(new URL(".", import.meta.url));
const blockingBaseline = JSON.parse(await readFile(new URL("./configs/async-blocking-baseline.json", import.meta.url), "utf8"));
const migrationMap = JSON.parse(await readFile(new URL("./configs/test-migration-map.json", import.meta.url), "utf8"));
const mixedAsyncFiles = migrationMap.moves.filter(move => move.additionalFiles?.length)
  .flatMap(move => [move.legacyFile, move.physicalFile, ...move.additionalFiles]);
const asyncStrictFiles = [
  "scripts/run-core-headless.ts",
  "src/research/core-headless/**/*.ts", "product-tests/unit/shared/source-core/**/*.ts",
  "scripts/qa/task-phase.ts", "tests/unit/qa-task-phase.spec.ts",
  "src/desktop-office/windows-owned-updater.ts",
  "scripts/qualify-r7-windows-default.ts",
  "src/r7/windows/registration-notice.ts", "src/r7/windows/r7-application.ts",
  "scripts/linux/**/*.ts",
  "tests/webview/project-regression-ui.spec.ts",
  "scripts/windows/**/*.ts", "scripts/qualify-r7-linux-host.ts", "src/scenarios/windows-owned-host-qualification.ts",
  "scripts/run-r7-enterprise-session.ts", "scripts/run-r7-percent-enterprise-session.ts", "scripts/run-r7-license-expiry-session.ts", "scripts/run-r7-percent-license-expiry-session.ts", "scripts/run-r7-grouped-bar-label-style-layout.ts", "scripts/run-r7-grouped-bar-labels-external-legend.ts", "scripts/lib/license-activation-proof.ts", "scripts/lib/wait-r7-idle.ts", "src/r7/windows/process-backend.ts", "scripts/qualify-owned-windows-host.ts",
  "tests/unit/windows-native-host-ui.spec.ts", "scripts/check-executor-independence.ts", "scripts/research-context.ts",
  "scripts/run-r7-axis-label-layout.ts", "scripts/run-r7-column-style-reuse.ts", "scripts/run-r7-crash-recovery.ts", "scripts/run-r7-fill-persistence.ts", "scripts/run-r7-fill-pixel-oracle.ts", "scripts/run-r7-formula-language-matrix.ts", "scripts/run-r7-formulas.ts", "scripts/run-r7-grouped-bar-annotation-transitions.ts", "scripts/run-r7-grouped-bar-axes.ts", "scripts/run-r7-grouped-bar-column-style.ts", "scripts/run-r7-grouped-bar-core.ts", "scripts/run-r7-grouped-bar-creation.ts", "scripts/run-r7-grouped-bar-data-structure.ts", "scripts/run-r7-grouped-bar-data-transitions.ts", "scripts/run-r7-grouped-bar-fill.ts", "scripts/run-r7-grouped-bar-labels-legend-table.ts", "scripts/run-r7-grouped-bar-manual-formulas.ts", "scripts/run-r7-grouped-bar-sorting-annotations.ts", "scripts/run-r7-grouped-bar-xlsx-conditional.ts", "scripts/run-r7-grouped-bar-xlsx-formats-formulas.ts", "scripts/run-r7-grouped-bar-xlsx-inputs-update.ts", "scripts/run-r7-grouped-bar-xlsx-path-recovery.ts", "scripts/run-r7-label-collision.ts", "scripts/run-r7-license-deactivation.ts", "scripts/run-r7-license-expiry.ts", "scripts/run-r7-license-invalid-key.ts", "scripts/run-r7-license-role-probe.ts", "scripts/run-r7-license-transitions.ts", "scripts/run-r7-microsoft-excel-copy-paste.ts", "scripts/run-r7-opened-microsoft-excel-workbook.ts", "scripts/run-r7-opened-workbook.ts", "scripts/run-r7-rounding-selection.ts", "scripts/run-r7-rounding.ts", "scripts/run-r7-scale-break-decision.ts", "scripts/run-r7-stack-rules.ts", "scripts/run-r7-transitions.ts", "scripts/run-r7-visual-regression.ts", "scripts/run-r7-xlsx-color-hash.ts", "scripts/run-r7-xlsx-conditional.ts", "scripts/run-r7-xlsx-formats.ts", "scripts/run-r7-xlsx-formulas.ts", "scripts/run-r7-xlsx-number-boundaries.ts", "scripts/run-r7-xlsx-number-matrix.ts",
  "src/desktop-office/windows-native-host-ui.ts", "src/r7/linux/**/*.ts", "scripts/run-r7-linux-chart-types.ts", "scripts/run-owned-windows-host.ts", "scripts/run-regression-plan.ts", "scripts/open-test-ui.ts", "scripts/setup-quality-tools.ts",
  ...mixedAsyncFiles,
  "src/config/**/*.ts", "tests/unit/async-*.spec.ts", "tests/unit/fast-regression-runner.spec.ts",
  "scripts/run-fast-regression.ts",
  "scripts/run-test-suite.ts", "scripts/migrate-test-layout.ts",
  "framework-tests/**/async-*.spec.ts",
  "shared-tests/**/async-*.support.ts", "src/r7/macos/windows-candidate-bundle.ts",
  "framework-tests/**/fast-regression-runner.spec.ts",
  "src/r7/license-run-lock.ts", "framework-tests/**/license-run-lock.spec.ts",
  "scripts/run-r7-regression.ts",
  ...["formulas", "invalid-key", "opened-workbook", "visual", "xlsx-color-hash", "xlsx-format-matrix", "xlsx-formulas", "xlsx-local-link", "xlsx-path-change"].map(name => `scripts/run-r7-percent-${name}.ts`),
  ...["close-without-save", "data-undo-redo", "crash-recovery", "free-watermark", "xlsx-break-restore"].map(name => `scripts/run-r7-percent-${name}.ts`),
  ...["core", "label-format", "label-layout", "scale-range", "xlsx-lifecycle"].map(name => `scripts/run-r7-percent-${name}.ts`),
  ...["grid", "axis-visibility", "legend", "legend-item", "data-table", "external-legend", "annotation-lines", "annotation-edit", "annotation-delete", "gap-connector"].map(name => `scripts/run-r7-percent-${name}.ts`)

];
import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default [
  {
    ignores: [
      "node_modules/",
      ".local/python-ms-cf/",
      ".local/shared-ledger-preserved/",
      "test-results/",
      "playwright-report/",
      ".reports/",
      "allure-results/",
      "allure-report/",
      "tools/quality/", "coverage/", "artifacts/", "dist/", "build/"
    ]
  },
  {
    files: ["src/**/*.ts", "scripts/**/*.ts", "tests/unit/qa-task-phase.spec.ts", "product-tests/unit/shared/source-core/**/*.ts"],
    plugins: { "async-safety": { rules: { "no-blocking-io": blockingRule(blockingBaseline, repoRoot) } } },
    rules: { "async-safety/no-blocking-io": "error" }
  },
  {
    files: ["scripts/**/*.mjs"],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "module",
      // .mjs-хелперы выполняют код и в Node, и в браузерном контексте страницы (CDP).
      globals: {
        document: "readonly",
        window: "readonly",
        console: "readonly",
        process: "readonly",
        fetch: "readonly",
        setTimeout: "readonly",
        requestAnimationFrame: "readonly"
      }
    }
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["**/*.ts"],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname
      }
    },
    rules: {
      "@typescript-eslint/consistent-type-imports": "error",
      "@typescript-eslint/no-explicit-any": "error"
    }
  },
  {
    files: asyncStrictFiles,
    rules: {
      "@typescript-eslint/no-floating-promises": ["error", { ignoreVoid: false }],
      "@typescript-eslint/no-misused-promises": "error",
      "@typescript-eslint/await-thenable": "error"
    }
  }
];
