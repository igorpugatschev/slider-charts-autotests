# План реализации тестового фреймворка Slider Diagram

> **Для agentic workers:** ОБЯЗАТЕЛЬНЫЙ SUB-SKILL: используйте `superpowers:subagent-driven-development` или `superpowers:executing-plans` для выполнения этого плана по задачам. Шаги оформлены checkbox-синтаксисом (`- [ ]`) для трекинга.

**Цель:** построить TypeScript/Node/Playwright фреймворк автотестов Slider Diagram в `C:\work\slider\charts-autotests`, начиная с дешевых contract/static проверок и постепенно расширяя покрытие до Playwright WebView2 smoke и Windows/Office E2E.

**Архитектура:** фреймворк делится на независимые слои: `inventory` для контроля read-only исходников, `contract` для host/editor протоколов, `webview` для Playwright smoke с mock `window.chrome.webview`, `editor-ui` для Page Object/Component Object и `desktop-office` для будущих Windows-only сценариев. Базовая архитектура fixture-first: общие контексты, тестовые данные и adapters живут в `src/`, тесты в `tests/`, отчеты и runtime artifacts не коммитятся.

**Tech Stack:** Node.js 20+, TypeScript, `@playwright/test`, npm, ESLint, Zod, Playwright HTML/JUnit reporter; Allure и Windows/Office driver добавляются после стабилизации первых слоев.

---

## 1. Исходные ограничения

- Рабочая ветка проекта автотестов: `main-charts`.
- Проект автотестов: `C:\work\slider\charts-autotests`.
- Product repositories только read-only/update-only:
  - `C:\work\slider\slider-charts-core`;
  - `C:\work\slider\slider-charts-ms-office`.
- Запрещено читать и выводить значения `.env`, `.env.local`, `auth.json`, token/key/secret-файлов.
- Все пользовательские документы, отчеты и agent-facing инструкции создаются на русском языке.
- Каждый завершенный этап должен оставлять product repositories в clean status.
- Коммиты и push выполняются только в `main-charts`.

## 2. Целевая структура файлов

```text
C:\work\slider\charts-autotests
|-- package.json
|-- package-lock.json
|-- tsconfig.json
|-- playwright.config.ts
|-- eslint.config.js
|-- .gitignore
|-- .env.example
|-- README.md
|-- docs
|   |-- README.md
|   |-- qa
|   |   |-- framework-implementation-plan.md
|   |   |-- automation-backlog.md
|   |   |-- implementation-plan.md
|   |   |-- traceability
|   |       |-- matrix.md
|   |-- dev_guide
|       |-- tech_stack.md
|       |-- writing_tests.md
|       |-- troubleshooting.md
|-- src
|   |-- config
|   |   |-- paths.ts
|   |   |-- test-options.ts
|   |-- guards
|   |   |-- git-status.ts
|   |   |-- product-repos.ts
|   |-- inventory
|   |   |-- source-files.ts
|   |   |-- communication-contract.ts
|   |-- contracts
|   |   |-- browser-message.ts
|   |   |-- office-bridge.ts
|   |   |-- rpc.ts
|   |   |-- office-shape.ts
|   |-- fixtures
|   |   |-- base-fixtures.ts
|   |   |-- webview-fixtures.ts
|   |-- adapters
|   |   |-- source-repo-reader.ts
|   |   |-- webview-bridge-mock.ts
|   |   |-- desktop-office-adapter.ts
|   |-- pages
|   |   |-- chart-editor-page.ts
|   |-- components
|   |   |-- chart-canvas-component.ts
|   |-- assertions
|   |   |-- no-unexpected-console-errors.ts
|   |   |-- product-repos-clean.ts
|   |-- reporters
|       |-- environment-summary.ts
|-- tests
|   |-- inventory
|   |   |-- source-files.spec.ts
|   |   |-- communication-contract.spec.ts
|   |-- contract
|   |   |-- browser-message.spec.ts
|   |   |-- rpc.spec.ts
|   |   |-- office-shape.spec.ts
|   |-- webview
|   |   |-- editor-bootstrap.spec.ts
|   |   |-- error-forwarding.spec.ts
|   |-- desktop-office
|       |-- power-point-launch.spec.ts
|-- test-data
|   |-- contracts
|   |   |-- browser-message.loaded.json
|   |   |-- rpc.get-all.request.json
|   |   |-- office-shape.basic.json
|   |-- editor
|       |-- minimal-chart.json
|-- scripts
|   |-- qa-inventory.ts
|   |-- qa-guard.ts
|   |-- print-environment.ts
```

## 3. Команды целевого проекта

```powershell
npm ci
npm run lint
npm run typecheck
npm test
npm run test:inventory
npm run test:contract
npm run test:webview
npm run test:desktop
npm run qa:inventory
npm run qa:guard
```

`test:desktop` на первом этапе должен возвращать `SKIP(reason)` при отсутствии подтвержденного Windows/Office runner, а не падать из-за недоступной инфраструктуры.

## 4. Этапы и задачи реализации

### Task 1: Инициализация TypeScript/Node проекта

**Files:**

- Create: `package.json`
- Create: `tsconfig.json`
- Create: `eslint.config.js`
- Create: `.gitignore`
- Create: `.env.example`
- Modify: `README.md`
- Modify: `docs/dev_guide/tech_stack.md`

- [ ] **Step 1: Проверить ветку и чистоту дерева**

```powershell
git status --short --branch
```

Expected:

```text
## main-charts...origin/main-charts
```

В выводе не должно быть unstaged/untracked файлов, кроме файлов текущей задачи.

- [ ] **Step 2: Создать npm manifest**

`package.json`:

```json
{
  "name": "charts-autotests",
  "version": "0.1.0",
  "private": true,
  "description": "QA/SDET automation framework for Slider Diagram",
  "type": "module",
  "scripts": {
    "lint": "eslint .",
    "typecheck": "tsc --noEmit",
    "test": "playwright test",
    "test:inventory": "playwright test tests/inventory",
    "test:contract": "playwright test tests/contract",
    "test:webview": "playwright test tests/webview",
    "test:desktop": "playwright test tests/desktop-office",
    "qa:inventory": "tsx scripts/qa-inventory.ts",
    "qa:guard": "tsx scripts/qa-guard.ts",
    "qa:env": "tsx scripts/print-environment.ts"
  },
  "devDependencies": {
    "@eslint/js": "^9.0.0",
    "@playwright/test": "^1.0.0",
    "eslint": "^9.0.0",
    "fast-glob": "^3.3.0",
    "tsx": "^4.0.0",
    "typescript": "^5.0.0",
    "typescript-eslint": "^8.0.0",
    "zod": "^3.0.0"
  }
}
```

Перед фактической установкой нужно дать npm выбрать актуальные совместимые patch/minor версии через `npm install`.

- [ ] **Step 3: Установить зависимости**

```powershell
npm install
```

Expected:

```text
added ...
found 0 vulnerabilities
```

Если `npm audit` сообщает moderate/high issue в транзитивных зависимостях, зафиксировать в отчете задачи и не менять стек без отдельного решения.

- [ ] **Step 4: Создать TypeScript config**

`tsconfig.json`:

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "lib": ["ES2022", "DOM"],
    "strict": true,
    "esModuleInterop": true,
    "forceConsistentCasingInFileNames": true,
    "skipLibCheck": true,
    "resolveJsonModule": true,
    "noUncheckedIndexedAccess": true,
    "types": ["node"]
  },
  "include": ["playwright.config.ts", "src/**/*.ts", "tests/**/*.ts", "scripts/**/*.ts"]
}
```

- [ ] **Step 5: Создать ESLint config**

`eslint.config.js`:

```js
import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default [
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
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/consistent-type-imports": "error"
    }
  }
];
```

- [ ] **Step 6: Создать `.gitignore`**

`.gitignore`:

```gitignore
node_modules/
test-results/
playwright-report/
allure-results/
allure-report/
coverage/
.env
.env.*
!.env.example
*.log
```

- [ ] **Step 7: Создать `.env.example` без секретов**

`.env.example`:

```dotenv
SLIDER_CHARTS_CORE_PATH=C:\work\slider\slider-charts-core
SLIDER_CHARTS_MS_OFFICE_PATH=C:\work\slider\slider-charts-ms-office
SLIDER_EDITOR_BASE_URL=http://127.0.0.1:5173
SLIDER_OFFICE_RUNNER_ENABLED=false
```

- [ ] **Step 8: Проверить базовую конфигурацию**

```powershell
npm run typecheck
npm run lint
```

Expected: обе команды завершаются с exit code `0`.

- [ ] **Step 9: Commit**

```powershell
git add package.json package-lock.json tsconfig.json eslint.config.js .gitignore .env.example README.md docs/dev_guide/tech_stack.md
git commit -m "chore: создать typescript каркас автотестов"
git push origin main-charts
```

### Task 2: Базовая Playwright конфигурация и smoke-проверка runner

**Files:**

- Create: `playwright.config.ts`
- Create: `tests/smoke/runner.spec.ts`
- Modify: `package.json`
- Modify: `docs/dev_guide/writing_tests.md`

- [ ] **Step 1: Создать Playwright config**

`playwright.config.ts`:

```ts
import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "tests",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: [
    ["list"],
    ["html", { outputFolder: "playwright-report", open: "never" }],
    ["junit", { outputFile: "test-results/junit.xml" }]
  ],
  use: {
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure"
  },
  projects: [
    {
      name: "inventory",
      testMatch: /tests\/inventory\/.*\.spec\.ts/
    },
    {
      name: "contract",
      testMatch: /tests\/contract\/.*\.spec\.ts/
    },
    {
      name: "webview-chromium",
      testMatch: /tests\/webview\/.*\.spec\.ts/,
      use: { ...devices["Desktop Chrome"] }
    },
    {
      name: "desktop-office",
      testMatch: /tests\/desktop-office\/.*\.spec\.ts/
    },
    {
      name: "smoke",
      testMatch: /tests\/smoke\/.*\.spec\.ts/
    }
  ]
});
```

- [ ] **Step 2: Создать smoke test runner**

`tests/smoke/runner.spec.ts`:

```ts
import { expect, test } from "@playwright/test";

test("runner executes TypeScript tests", async () => {
  expect(process.version).toMatch(/^v20\.|^v22\.|^v24\./);
});
```

- [ ] **Step 3: Запустить smoke**

```powershell
npm test -- --project=smoke
```

Expected:

```text
1 passed
```

- [ ] **Step 4: Запустить качество**

```powershell
npm run typecheck
npm run lint
```

Expected: exit code `0`.

- [ ] **Step 5: Commit**

```powershell
git add playwright.config.ts tests/smoke/runner.spec.ts package.json docs/dev_guide/writing_tests.md
git commit -m "test: добавить базовый playwright runner"
git push origin main-charts
```

### Task 3: Конфигурация путей к product repositories

**Files:**

- Create: `src/config/paths.ts`
- Create: `src/config/test-options.ts`
- Create: `tests/config/paths.spec.ts`
- Modify: `.env.example`
- Modify: `docs/dev_guide/troubleshooting.md`

- [ ] **Step 1: Написать failing tests для путей**

`tests/config/paths.spec.ts`:

```ts
import { expect, test } from "@playwright/test";
import { getWorkspacePaths } from "../../src/config/paths";

test("default workspace paths point to local slider directories", () => {
  const paths = getWorkspacePaths({});

  expect(paths.sliderChartsCore).toContain("slider-charts-core");
  expect(paths.sliderChartsMsOffice).toContain("slider-charts-ms-office");
});

test("environment variables override default workspace paths", () => {
  const paths = getWorkspacePaths({
    SLIDER_CHARTS_CORE_PATH: "D:\\work\\core",
    SLIDER_CHARTS_MS_OFFICE_PATH: "D:\\work\\office"
  });

  expect(paths.sliderChartsCore).toBe("D:\\work\\core");
  expect(paths.sliderChartsMsOffice).toBe("D:\\work\\office");
});
```

- [ ] **Step 2: Запустить tests и убедиться, что они падают из-за отсутствующего модуля**

```powershell
npm test -- tests/config/paths.spec.ts
```

Expected: FAIL с ошибкой импорта `../../src/config/paths`.

- [ ] **Step 3: Реализовать paths config**

`src/config/paths.ts`:

```ts
export type WorkspaceEnv = Partial<Record<string, string | undefined>>;

export type WorkspacePaths = {
  sliderChartsCore: string;
  sliderChartsMsOffice: string;
  editorBaseUrl: string;
};

const defaultRoot = "C:\\Users\\qa\\slider";

export function getWorkspacePaths(env: WorkspaceEnv = process.env): WorkspacePaths {
  return {
    sliderChartsCore: env.SLIDER_CHARTS_CORE_PATH ?? `${defaultRoot}\\slider-charts-core`,
    sliderChartsMsOffice:
      env.SLIDER_CHARTS_MS_OFFICE_PATH ?? `${defaultRoot}\\slider-charts-ms-office`,
    editorBaseUrl: env.SLIDER_EDITOR_BASE_URL ?? "http://127.0.0.1:5173"
  };
}
```

`src/config/test-options.ts`:

```ts
export function isDesktopOfficeEnabled(env: Partial<Record<string, string | undefined>> = process.env): boolean {
  return env.SLIDER_OFFICE_RUNNER_ENABLED === "true";
}
```

- [ ] **Step 4: Проверить**

```powershell
npm test -- tests/config/paths.spec.ts
npm run typecheck
npm run lint
```

Expected: все команды завершаются с exit code `0`.

- [ ] **Step 5: Commit**

```powershell
git add src/config tests/config .env.example docs/dev_guide/troubleshooting.md
git commit -m "feat: добавить конфигурацию путей workspace"
git push origin main-charts
```

### Task 4: Read-only guard для product repositories

**Files:**

- Create: `src/guards/git-status.ts`
- Create: `src/guards/product-repos.ts`
- Create: `src/assertions/product-repos-clean.ts`
- Create: `scripts/qa-guard.ts`
- Create: `tests/inventory/product-repos-guard.spec.ts`
- Modify: `package.json`
- Modify: `docs/qa/automation-backlog.md`

- [ ] **Step 1: Написать tests для парсинга git status**

`tests/inventory/product-repos-guard.spec.ts`:

```ts
import { expect, test } from "@playwright/test";
import { parseGitPorcelainStatus } from "../../src/guards/git-status";

test("empty porcelain status is clean", () => {
  expect(parseGitPorcelainStatus("")).toEqual({ clean: true, entries: [] });
});

test("non-empty porcelain status is dirty", () => {
  expect(parseGitPorcelainStatus(" M src/file.ts\n?? temp.txt\n")).toEqual({
    clean: false,
    entries: ["M src/file.ts", "?? temp.txt"]
  });
});
```

- [ ] **Step 2: Запустить failing test**

```powershell
npm test -- tests/inventory/product-repos-guard.spec.ts
```

Expected: FAIL с ошибкой импорта `../../src/guards/git-status`.

- [ ] **Step 3: Реализовать git status parser и guard**

`src/guards/git-status.ts`:

```ts
import { execFileSync } from "node:child_process";

export type GitStatusResult = {
  clean: boolean;
  entries: string[];
};

export function parseGitPorcelainStatus(output: string): GitStatusResult {
  const entries = output
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .filter((line) => line.length > 0);

  return {
    clean: entries.length === 0,
    entries
  };
}

export function getGitPorcelainStatus(cwd: string): GitStatusResult {
  const output = execFileSync("git", ["status", "--porcelain"], {
    cwd,
    encoding: "utf8"
  });

  return parseGitPorcelainStatus(output);
}
```

`src/guards/product-repos.ts`:

```ts
import { getWorkspacePaths } from "../config/paths";
import { getGitPorcelainStatus, type GitStatusResult } from "./git-status";

export type ProductRepoStatus = {
  name: "slider-charts-core" | "slider-charts-ms-office";
  path: string;
  status: GitStatusResult;
};

export function getProductRepoStatuses(): ProductRepoStatus[] {
  const paths = getWorkspacePaths();

  return [
    {
      name: "slider-charts-core",
      path: paths.sliderChartsCore,
      status: getGitPorcelainStatus(paths.sliderChartsCore)
    },
    {
      name: "slider-charts-ms-office",
      path: paths.sliderChartsMsOffice,
      status: getGitPorcelainStatus(paths.sliderChartsMsOffice)
    }
  ];
}
```

`src/assertions/product-repos-clean.ts`:

```ts
import { expect } from "@playwright/test";
import { getProductRepoStatuses } from "../guards/product-repos";

export function expectProductReposClean(): void {
  const statuses = getProductRepoStatuses();
  const dirty = statuses.filter((repo) => !repo.status.clean);

  expect(
    dirty,
    dirty
      .map((repo) => `${repo.name} has changes: ${repo.status.entries.join(", ")}`)
      .join("\n")
  ).toEqual([]);
}
```

`scripts/qa-guard.ts`:

```ts
import { getProductRepoStatuses } from "../src/guards/product-repos";

const statuses = getProductRepoStatuses();
const dirty = statuses.filter((repo) => !repo.status.clean);

for (const repo of statuses) {
  console.log(`${repo.name}: ${repo.status.clean ? "clean" : "dirty"} (${repo.path})`);
}

if (dirty.length > 0) {
  process.exitCode = 1;
}
```

- [ ] **Step 4: Проверить guard**

```powershell
npm test -- tests/inventory/product-repos-guard.spec.ts
npm run qa:guard
```

Expected:

```text
slider-charts-core: clean (...)
slider-charts-ms-office: clean (...)
```

- [ ] **Step 5: Обновить backlog**

В `docs/qa/automation-backlog.md` перевести `QA-0003` из `READY` в `DONE`.

- [ ] **Step 6: Commit**

```powershell
git add src/guards src/assertions scripts/qa-guard.ts tests/inventory/product-repos-guard.spec.ts package.json docs/qa/automation-backlog.md
git commit -m "feat: добавить guard read-only исходников"
git push origin main-charts
```

### Task 5: Source inventory check

**Files:**

- Create: `src/inventory/source-files.ts`
- Create: `scripts/qa-inventory.ts`
- Create: `tests/inventory/source-files.spec.ts`
- Modify: `docs/qa/source-inventory.md`
- Modify: `docs/qa/automation-backlog.md`

- [ ] **Step 1: Написать inventory tests**

`tests/inventory/source-files.spec.ts`:

```ts
import { expect, test } from "@playwright/test";
import { getRequiredSourceFiles } from "../../src/inventory/source-files";

test("required Slider Diagram source files are declared", () => {
  const files = getRequiredSourceFiles();

  expect(files.map((file) => file.relativePath)).toContain("src/ms-office-specific/communication.ts");
  expect(files.map((file) => file.relativePath)).toContain("PowerPointAddIn4.ChartEditor/BrowserMessage.cs");
});
```

- [ ] **Step 2: Запустить failing test**

```powershell
npm test -- tests/inventory/source-files.spec.ts
```

Expected: FAIL с ошибкой импорта `../../src/inventory/source-files`.

- [ ] **Step 3: Реализовать inventory**

`src/inventory/source-files.ts`:

```ts
import { existsSync } from "node:fs";
import { join } from "node:path";
import { getWorkspacePaths } from "../config/paths";

export type RequiredSourceFile = {
  repo: "slider-charts-core" | "slider-charts-ms-office";
  relativePath: string;
  purpose: string;
};

export function getRequiredSourceFiles(): RequiredSourceFile[] {
  return [
    {
      repo: "slider-charts-core",
      relativePath: "src/ms-office-specific/communication.ts",
      purpose: "Host/editor message and RPC contracts"
    },
    {
      repo: "slider-charts-core",
      relativePath: "src/ms-office-specific/officeMediator.ts",
      purpose: "WebView2 bridge implementation"
    },
    {
      repo: "slider-charts-core",
      relativePath: "src/ms-office-specific/rpcClient.ts",
      purpose: "RPC client over BroadcastChannel"
    },
    {
      repo: "slider-charts-core",
      relativePath: "src/ms-office-specific/rpcServer.ts",
      purpose: "RPC server over BroadcastChannel"
    },
    {
      repo: "slider-charts-ms-office",
      relativePath: "PowerPointAddIn4.ChartEditor/BrowserMessage.cs",
      purpose: "C# WebView2 message envelope"
    },
    {
      repo: "slider-charts-ms-office",
      relativePath: "PowerPointAddIn4.ChartEditor/WebCommunicationService.cs",
      purpose: "C# WebView2 postMessage/callback service"
    },
    {
      repo: "slider-charts-ms-office",
      relativePath: "PowerPointAddIn4/Controller/ChartEditorController.cs",
      purpose: "PowerPoint chart editor orchestration"
    }
  ];
}

export function resolveRequiredSourceFile(file: RequiredSourceFile): string {
  const paths = getWorkspacePaths();
  const repoRoot =
    file.repo === "slider-charts-core" ? paths.sliderChartsCore : paths.sliderChartsMsOffice;

  return join(repoRoot, file.relativePath);
}

export function getMissingRequiredSourceFiles(): RequiredSourceFile[] {
  return getRequiredSourceFiles().filter((file) => !existsSync(resolveRequiredSourceFile(file)));
}
```

`scripts/qa-inventory.ts`:

```ts
import { getMissingRequiredSourceFiles, getRequiredSourceFiles, resolveRequiredSourceFile } from "../src/inventory/source-files";

const files = getRequiredSourceFiles();
const missing = getMissingRequiredSourceFiles();

for (const file of files) {
  console.log(`${file.repo}: ${file.relativePath} -> ${resolveRequiredSourceFile(file)}`);
}

if (missing.length > 0) {
  console.error("Missing required source files:");
  for (const file of missing) {
    console.error(`- ${file.repo}: ${file.relativePath}`);
  }
  process.exitCode = 1;
}
```

- [ ] **Step 4: Проверить inventory**

```powershell
npm test -- tests/inventory/source-files.spec.ts
npm run qa:inventory
```

Expected: required source files printed, exit code `0`.

- [ ] **Step 5: Обновить backlog**

В `docs/qa/automation-backlog.md` перевести `QA-0002` из `READY` в `DONE`.

- [ ] **Step 6: Commit**

```powershell
git add src/inventory scripts/qa-inventory.ts tests/inventory/source-files.spec.ts docs/qa/source-inventory.md docs/qa/automation-backlog.md
git commit -m "feat: добавить source inventory check"
git push origin main-charts
```

### Task 6: Runtime-схемы контрактов BrowserMessage и RPC

**Files:**

- Create: `src/contracts/browser-message.ts`
- Create: `src/contracts/rpc.ts`
- Create: `data/contracts/browser-message.loaded.json`
- Create: `data/contracts/rpc.get-all.request.json`
- Create: `tests/contract/browser-message.spec.ts`
- Create: `tests/contract/rpc.spec.ts`
- Modify: `docs/qa/traceability/matrix.md`

- [ ] **Step 1: Создать fixtures**

`data/contracts/browser-message.loaded.json`:

```json
{
  "Id": "test-message-1",
  "Type": "loaded",
  "Data": null
}
```

`data/contracts/rpc.get-all.request.json`:

```json
{
  "cmd": "getAll",
  "id": "rpc-1"
}
```

- [ ] **Step 2: Написать contract tests**

`tests/contract/browser-message.spec.ts`:

```ts
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { BrowserMessageSchema } from "../../src/contracts/browser-message";

test("valid BrowserMessage fixture matches schema", () => {
  const payload = JSON.parse(readFileSync("data/contracts/browser-message.loaded.json", "utf8"));
  const result = BrowserMessageSchema.safeParse(payload);

  expect(result.success).toBe(true);
});

test("BrowserMessage rejects missing Type", () => {
  const result = BrowserMessageSchema.safeParse({ Id: "1", Data: null });

  expect(result.success).toBe(false);
});
```

`tests/contract/rpc.spec.ts`:

```ts
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { RpcCommandSchema } from "../../src/contracts/rpc";

test("valid RPC command fixture matches schema", () => {
  const payload = JSON.parse(readFileSync("data/contracts/rpc.get-all.request.json", "utf8"));
  const result = RpcCommandSchema.safeParse(payload);

  expect(result.success).toBe(true);
});

test("RPC command rejects unknown command", () => {
  const result = RpcCommandSchema.safeParse({ cmd: "unknown", id: "rpc-1" });

  expect(result.success).toBe(false);
});
```

- [ ] **Step 3: Запустить failing tests**

```powershell
npm run test:contract
```

Expected: FAIL с ошибками импорта contract modules.

- [ ] **Step 4: Реализовать схемы**

`src/contracts/browser-message.ts`:

```ts
import { z } from "zod";

export const BrowserMessageTypeSchema = z.enum([
  "loaded",
  "closingWindow",
  "paste",
  "error",
  "delete",
  "requestSheetFile",
  "requestSheetSelection",
  "requestSheetData",
  "linkChangeResponse",
  "chartStatusResponse",
  "ping",
  "focus",
  "fail",
  "commonStatus.changed",
  "charts.updated",
  "requestFile",
  "openUrl",
  "userInfo",
  "log"
]);

export const BrowserMessageSchema = z.object({
  Id: z.string().optional().nullable(),
  Type: BrowserMessageTypeSchema,
  Data: z.unknown().optional().nullable()
});

export type BrowserMessage = z.infer<typeof BrowserMessageSchema>;
```

`src/contracts/rpc.ts`:

```ts
import { z } from "zod";

export const RpcCommandNameSchema = z.enum(["getAll", "updateAll", "checkAll", "update", "editPath"]);

export const RpcCommandSchema = z.object({
  cmd: RpcCommandNameSchema,
  id: z.string(),
  data: z.unknown().optional()
});

export const RpcResponseSchema = z.object({
  id: z.string(),
  data: z.unknown().optional(),
  error: z.unknown().optional()
});

export type RpcCommand = z.infer<typeof RpcCommandSchema>;
export type RpcResponse = z.infer<typeof RpcResponseSchema>;
```

- [ ] **Step 5: Проверить**

```powershell
npm run test:contract
npm run typecheck
npm run lint
```

Expected: exit code `0`.

- [ ] **Step 6: Обновить traceability**

В `docs/qa/traceability/matrix.md` добавить строки покрытия для BrowserMessage и RPC fixtures.

- [ ] **Step 7: Commit**

```powershell
git add src/contracts data/contracts tests/contract docs/qa/traceability/matrix.md
git commit -m "test: добавить runtime схемы host editor контрактов"
git push origin main-charts
```

### Task 7: Контракты OfficeShape и geometry conversions

**Files:**

- Create: `src/contracts/office-shape.ts`
- Create: `data/contracts/office-shape.basic.json`
- Create: `tests/contract/office-shape.spec.ts`
- Modify: `docs/QA_Test_Cases_And_Data.md`

- [ ] **Step 1: Создать OfficeShape fixture**

`data/contracts/office-shape.basic.json`:

```json
{
  "id": "shape-1",
  "name": "Slider Diagram 1",
  "left": 10,
  "top": 20,
  "width": 300,
  "height": 200
}
```

- [ ] **Step 2: Написать tests**

`tests/contract/office-shape.spec.ts`:

```ts
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { OfficeShapeSchema, officeToPx, pxToOffice } from "../../src/contracts/office-shape";

test("valid OfficeShape fixture matches schema", () => {
  const payload = JSON.parse(readFileSync("data/contracts/office-shape.basic.json", "utf8"));
  const result = OfficeShapeSchema.safeParse(payload);

  expect(result.success).toBe(true);
});

test("office to px conversion uses known coefficient", () => {
  expect(officeToPx(10)).toBe(15);
});

test("px to office conversion uses known coefficient", () => {
  expect(pxToOffice(15)).toBe(10);
});
```

- [ ] **Step 3: Запустить failing test**

```powershell
npm test -- tests/contract/office-shape.spec.ts
```

Expected: FAIL с ошибкой импорта `office-shape`.

- [ ] **Step 4: Реализовать contract module**

`src/contracts/office-shape.ts`:

```ts
import { z } from "zod";

const officeToPxCoefficient = 1.5;

export const OfficeShapeSchema = z.object({
  id: z.string(),
  name: z.string().optional(),
  left: z.number(),
  top: z.number(),
  width: z.number().positive(),
  height: z.number().positive()
});

export type OfficeShape = z.infer<typeof OfficeShapeSchema>;

export function officeToPx(value: number): number {
  return value * officeToPxCoefficient;
}

export function pxToOffice(value: number): number {
  return value / officeToPxCoefficient;
}
```

- [ ] **Step 5: Проверить**

```powershell
npm test -- tests/contract/office-shape.spec.ts
npm run typecheck
npm run lint
```

Expected: exit code `0`.

- [ ] **Step 6: Commit**

```powershell
git add src/contracts/office-shape.ts data/contracts/office-shape.basic.json tests/contract/office-shape.spec.ts docs/QA_Test_Cases_And_Data.md
git commit -m "test: покрыть контракт office shape"
git push origin main-charts
```

### Task 8: Mock `window.chrome.webview`

**Files:**

- Create: `src/adapters/webview-bridge-mock.ts`
- Create: `src/fixtures/webview-fixtures.ts`
- Create: `tests/webview/webview-bridge-mock.spec.ts`
- Modify: `docs/UI_Automation_Plan.md`

- [ ] **Step 1: Написать tests для mock bridge**

`tests/webview/webview-bridge-mock.spec.ts`:

```ts
import { expect, test } from "@playwright/test";

test("mock webview captures postMessage payloads", async ({ page }) => {
  await page.addInitScript(() => {
    const postedMessages: unknown[] = [];
    Reflect.set(window, "__postedWebViewMessages", postedMessages);
    Reflect.set(window, "chrome", {
      webview: {
        postMessage: (message: unknown) => postedMessages.push(message),
        addEventListener: () => undefined,
        removeEventListener: () => undefined
      }
    });
  });

  await page.goto("data:text/html,<script>window.chrome.webview.postMessage({Type:'loaded'})</script>");

  const messages = await page.evaluate(() => Reflect.get(window, "__postedWebViewMessages"));
  expect(messages).toEqual([{ Type: "loaded" }]);
});
```

- [ ] **Step 2: Запустить test**

```powershell
npm test -- tests/webview/webview-bridge-mock.spec.ts
```

Expected: PASS. Этот test пока доказывает саму технику mock до вынесения helper.

- [ ] **Step 3: Вынести mock в adapter**

`src/adapters/webview-bridge-mock.ts`:

```ts
import type { Page } from "@playwright/test";

export async function installWebViewBridgeMock(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const postedMessages: unknown[] = [];
    const listeners: Array<(event: MessageEvent) => void> = [];

    Reflect.set(window, "__postedWebViewMessages", postedMessages);
    Reflect.set(window, "__dispatchWebViewMessage", (data: unknown) => {
      const event = new MessageEvent("message", { data });
      for (const listener of listeners) {
        listener(event);
      }
    });

    Reflect.set(window, "chrome", {
      webview: {
        postMessage: (message: unknown) => postedMessages.push(message),
        addEventListener: (_type: string, listener: (event: MessageEvent) => void) => {
          listeners.push(listener);
        },
        removeEventListener: (_type: string, listener: (event: MessageEvent) => void) => {
          const index = listeners.indexOf(listener);
          if (index >= 0) {
            listeners.splice(index, 1);
          }
        }
      }
    });
  });
}

export async function getPostedWebViewMessages(page: Page): Promise<unknown[]> {
  return page.evaluate(() => Reflect.get(window, "__postedWebViewMessages") as unknown[]);
}
```

`src/fixtures/webview-fixtures.ts`:

```ts
import { test as base } from "@playwright/test";
import { installWebViewBridgeMock } from "../adapters/webview-bridge-mock";

export const test = base.extend({
  page: async ({ page }, use) => {
    await installWebViewBridgeMock(page);
    await use(page);
  }
});

export { expect } from "@playwright/test";
```

- [ ] **Step 4: Переписать test на adapter**

`tests/webview/webview-bridge-mock.spec.ts`:

```ts
import { getPostedWebViewMessages } from "../../src/adapters/webview-bridge-mock";
import { expect, test } from "../../src/fixtures/webview-fixtures";

test("mock webview captures postMessage payloads", async ({ page }) => {
  await page.goto("data:text/html,<script>window.chrome.webview.postMessage({Type:'loaded'})</script>");

  await expect.poll(async () => getPostedWebViewMessages(page)).toEqual([{ Type: "loaded" }]);
});
```

- [ ] **Step 5: Проверить**

```powershell
npm run test:webview
npm run typecheck
npm run lint
```

Expected: exit code `0`.

- [ ] **Step 6: Commit**

```powershell
git add src/adapters/webview-bridge-mock.ts src/fixtures/webview-fixtures.ts tests/webview/webview-bridge-mock.spec.ts docs/UI_Automation_Plan.md
git commit -m "test: добавить mock webview bridge"
git push origin main-charts
```

### Task 9: Editor target smoke через Playwright

**Files:**

- Create: `src/pages/chart-editor-page.ts`
- Create: `src/assertions/no-unexpected-console-errors.ts`
- Create: `tests/webview/editor-bootstrap.spec.ts`
- Create: `tests/webview/error-forwarding.spec.ts`
- Modify: `docs/dev_guide/writing_tests.md`
- Modify: `docs/qa/automation-backlog.md`

- [ ] **Step 1: Создать Page Object**

`src/pages/chart-editor-page.ts`:

```ts
import type { Page } from "@playwright/test";
import { getWorkspacePaths } from "../config/paths";

export class ChartEditorPage {
  constructor(private readonly page: Page) {}

  async open(): Promise<void> {
    await this.page.goto(getWorkspacePaths().editorBaseUrl);
  }

  async waitForDocumentReady(): Promise<void> {
    await this.page.waitForLoadState("domcontentloaded");
  }
}
```

- [ ] **Step 2: Создать console assertion helper**

`src/assertions/no-unexpected-console-errors.ts`:

```ts
import type { ConsoleMessage, Page } from "@playwright/test";
import { expect } from "@playwright/test";

export async function collectConsoleErrors<T>(page: Page, action: () => Promise<T>): Promise<ConsoleMessage[]> {
  const errors: ConsoleMessage[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") {
      errors.push(message);
    }
  });

  await action();
  return errors;
}

export function expectNoUnexpectedConsoleErrors(errors: ConsoleMessage[]): void {
  expect(errors.map((message) => message.text())).toEqual([]);
}
```

- [ ] **Step 3: Создать bootstrap smoke**

`tests/webview/editor-bootstrap.spec.ts`:

```ts
import { expectNoUnexpectedConsoleErrors, collectConsoleErrors } from "../../src/assertions/no-unexpected-console-errors";
import { ChartEditorPage } from "../../src/pages/chart-editor-page";
import { expect, test } from "../../src/fixtures/webview-fixtures";

test("editor target loads without unexpected console errors", async ({ page }) => {
  const editor = new ChartEditorPage(page);
  const errors = await collectConsoleErrors(page, async () => {
    await editor.open();
    await editor.waitForDocumentReady();
  });

  expect(page.url()).toContain("127.0.0.1");
  expectNoUnexpectedConsoleErrors(errors);
});
```

- [ ] **Step 4: Создать error forwarding smoke**

`tests/webview/error-forwarding.spec.ts`:

```ts
import { getPostedWebViewMessages } from "../../src/adapters/webview-bridge-mock";
import { expect, test } from "../../src/fixtures/webview-fixtures";

test("console error can be forwarded through webview bridge in harness page", async ({ page }) => {
  await page.goto(`data:text/html,<script>
    window.chrome.webview.postMessage({ Type: "error", Data: "test-error" });
  </script>`);

  await expect.poll(async () => getPostedWebViewMessages(page)).toEqual([
    { Type: "error", Data: "test-error" }
  ]);
});
```

- [ ] **Step 5: Запустить webview tests**

```powershell
npm run test:webview
```

Expected:

- `webview-bridge-mock.spec.ts` и `error-forwarding.spec.ts`: PASS.
- `editor-bootstrap.spec.ts`: PASS только если `SLIDER_EDITOR_BASE_URL` поднят; иначе оформить skip через `test.skip` с явной проверкой доступности URL.

- [ ] **Step 6: Если editor target недоступен, добавить явный skip**

В `ChartEditorPage` или test-level helper добавить проверку доступности `SLIDER_EDITOR_BASE_URL`. Skip reason:

```text
SKIP(reason: editor target is not running; start slider-charts-core dev server and set SLIDER_EDITOR_BASE_URL)
```

- [ ] **Step 7: Обновить backlog**

В `docs/qa/automation-backlog.md`:

- `QA-0102` -> `DONE`;
- `QA-0201` -> `READY` или оставить `BLOCKED` с уточненным reason;
- `QA-0202` -> `DONE`, если bootstrap реально проверен, иначе `READY`.

- [ ] **Step 8: Commit**

```powershell
git add src/pages src/assertions tests/webview docs/dev_guide/writing_tests.md docs/qa/automation-backlog.md
git commit -m "test: добавить webview editor smoke"
git push origin main-charts
```

### Task 10: Contract drift detection по `communication.ts`

**Files:**

- Create: `src/inventory/communication-contract.ts`
- Create: `tests/inventory/communication-contract.spec.ts`
- Create: `docs/qa/contract-inventory.md`
- Modify: `docs/qa/automation-backlog.md`

- [ ] **Step 1: Зафиксировать expected message types**

`src/inventory/communication-contract.ts`:

```ts
export const expectedOfficeMediatorMessageTypes = [
  "loaded",
  "closingWindow",
  "paste",
  "error",
  "delete",
  "requestSheetFile",
  "requestSheetSelection",
  "requestSheetData",
  "linkChangeResponse",
  "chartStatusResponse",
  "ping",
  "focus",
  "fail",
  "commonStatus.changed",
  "charts.updated",
  "requestFile",
  "openUrl",
  "userInfo",
  "log"
] as const;
```

- [ ] **Step 2: Написать drift test**

`tests/inventory/communication-contract.spec.ts`:

```ts
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { getWorkspacePaths } from "../../src/config/paths";
import { expectedOfficeMediatorMessageTypes } from "../../src/inventory/communication-contract";

test("communication.ts still contains expected Office mediator message types", () => {
  const source = readFileSync(
    join(getWorkspacePaths().sliderChartsCore, "src/ms-office-specific/communication.ts"),
    "utf8"
  );

  for (const messageType of expectedOfficeMediatorMessageTypes) {
    expect(source, `Missing message type ${messageType}`).toContain(messageType);
  }
});
```

- [ ] **Step 3: Запустить drift test**

```powershell
npm test -- tests/inventory/communication-contract.spec.ts
```

Expected: PASS. Если FAIL, сначала проверить, что product repo обновлен и что изменение действительно является contract drift.

- [ ] **Step 4: Создать contract inventory doc**

`docs/qa/contract-inventory.md` должен содержать:

- список message types;
- список RPC commands;
- ссылку на source files;
- дату обновления;
- правило обновления baseline: менять expected list только вместе с объяснением product-side изменения.

- [ ] **Step 5: Обновить backlog**

В `docs/qa/automation-backlog.md` перевести `QA-0101` в `DONE`.

- [ ] **Step 6: Commit**

```powershell
git add src/inventory/communication-contract.ts tests/inventory/communication-contract.spec.ts docs/qa/contract-inventory.md docs/qa/automation-backlog.md
git commit -m "test: добавить drift проверку communication contract"
git push origin main-charts
```

### Task 11: Desktop Office layer как контролируемый skip

**Files:**

- Create: `src/adapters/desktop-office-adapter.ts`
- Create: `tests/desktop-office/power-point-launch.spec.ts`
- Modify: `docs/dev_guide/desktop_office_verification.md`
- Modify: `docs/qa/automation-backlog.md`

- [ ] **Step 1: Создать desktop adapter**

`src/adapters/desktop-office-adapter.ts`:

```ts
import { isDesktopOfficeEnabled } from "../config/test-options";

export function requireDesktopOfficeRunner(): void {
  if (!isDesktopOfficeEnabled()) {
    throw new Error(
      "SKIP(reason: SLIDER_OFFICE_RUNNER_ENABLED is not true; Windows/Office runner is not confirmed)"
    );
  }
}
```

- [ ] **Step 2: Создать skip-first desktop test**

`tests/desktop-office/power-point-launch.spec.ts`:

```ts
import { test } from "@playwright/test";
import { isDesktopOfficeEnabled } from "../../src/config/test-options";

test("PowerPoint add-in launch smoke", async () => {
  test.skip(
    !isDesktopOfficeEnabled(),
    "SKIP(reason: SLIDER_OFFICE_RUNNER_ENABLED is not true; Windows/Office runner is not confirmed)"
  );

  throw new Error("Desktop Office automation driver is not implemented yet");
});
```

- [ ] **Step 3: Проверить controlled skip**

```powershell
npm run test:desktop
```

Expected:

```text
1 skipped
```

- [ ] **Step 4: Обновить Desktop/Office guide**

В `docs/dev_guide/desktop_office_verification.md` зафиксировать:

- какие переменные включают слой;
- почему слой начинается с controlled skip;
- какие кандидаты driver остаются: COM, FlaUI, WinAppDriver, PowerShell/.NET harness;
- что выбор driver оформляется отдельным ADR.

- [ ] **Step 5: Commit**

```powershell
git add src/adapters/desktop-office-adapter.ts tests/desktop-office/power-point-launch.spec.ts docs/dev_guide/desktop_office_verification.md docs/qa/automation-backlog.md
git commit -m "test: оформить controlled skip для desktop office слоя"
git push origin main-charts
```

### Task 12: CI pipeline для foundation слоев

**Files:**

- Modify: `.gitlab-ci.yml`
- Modify: `docs/dev_guide/troubleshooting.md`
- Modify: `docs/qa/implementation-plan.md`

- [ ] **Step 1: Обновить `.gitlab-ci.yml`**

Базовая структура:

```yaml
stages:
  - quality
  - test

default:
  image: node:20
  cache:
    key:
      files:
        - package-lock.json
    paths:
      - .npm/
  before_script:
    - npm ci --cache .npm --prefer-offline

lint:
  stage: quality
  script:
    - npm run lint
    - npm run typecheck

inventory:
  stage: test
  script:
    - npm run test:inventory
    - npm run qa:inventory
    - npm run qa:guard
  artifacts:
    when: always
    paths:
      - test-results/
      - playwright-report/
    reports:
      junit: test-results/junit.xml

contract:
  stage: test
  script:
    - npm run test:contract
  artifacts:
    when: always
    paths:
      - test-results/
      - playwright-report/
    reports:
      junit: test-results/junit.xml
```

Важно: если CI runner не содержит соседние product repositories, job `inventory` должен быть помечен как manual или использовать предварительный checkout/update product repos по утвержденному GitLab workflow без секретов в логах.

- [ ] **Step 2: Проверить локально команды CI**

```powershell
npm ci
npm run lint
npm run typecheck
npm run test:inventory
npm run test:contract
npm run qa:inventory
npm run qa:guard
```

Expected: exit code `0`, если product repos доступны локально.

- [ ] **Step 3: Commit**

```powershell
git add .gitlab-ci.yml docs/dev_guide/troubleshooting.md docs/qa/implementation-plan.md
git commit -m "ci: добавить foundation проверки автотестов"
git push origin main-charts
```

### Task 13: Reporting baseline

**Files:**

- Create: `src/reporters/environment-summary.ts`
- Create: `scripts/print-environment.ts`
- Modify: `package.json`
- Modify: `docs/dev_guide/allure_reporting.md`

- [ ] **Step 1: Создать environment summary**

`src/reporters/environment-summary.ts`:

```ts
import { execFileSync } from "node:child_process";
import { getWorkspacePaths } from "../config/paths";

function getGitHead(cwd: string): string {
  return execFileSync("git", ["rev-parse", "--short", "HEAD"], {
    cwd,
    encoding: "utf8"
  }).trim();
}

export function printEnvironmentSummary(): void {
  const paths = getWorkspacePaths();

  console.log(`node=${process.version}`);
  console.log(`slider-charts-core=${paths.sliderChartsCore}#${getGitHead(paths.sliderChartsCore)}`);
  console.log(
    `slider-charts-ms-office=${paths.sliderChartsMsOffice}#${getGitHead(paths.sliderChartsMsOffice)}`
  );
}
```

`scripts/print-environment.ts`:

```ts
import { printEnvironmentSummary } from "../src/reporters/environment-summary";

printEnvironmentSummary();
```

- [ ] **Step 2: Проверить**

```powershell
npm run qa:env
```

Expected: выводит версии и commit hashes, но не выводит секреты и значения `.env`.

- [ ] **Step 3: Обновить reporting guide**

В `docs/dev_guide/allure_reporting.md` зафиксировать текущий baseline:

- Playwright HTML report включен;
- JUnit report включен для CI;
- Allure добавляется после появления multi-layer suite и стабильных categories.

- [ ] **Step 4: Commit**

```powershell
git add src/reporters/environment-summary.ts scripts/print-environment.ts package.json docs/dev_guide/allure_reporting.md
git commit -m "feat: добавить environment summary для отчетов"
git push origin main-charts
```

### Task 14: Обновление документации и traceability после foundation

**Files:**

- Modify: `docs/README.md`
- Modify: `docs/qa/automation-backlog.md`
- Modify: `docs/qa/implementation-plan.md`
- Modify: `docs/qa/traceability/matrix.md`
- Modify: `docs/CHANGELOG.md`
- Modify: `README.md`

- [ ] **Step 1: Обновить документационный индекс**

В `docs/README.md` добавить ссылки на:

- `docs/qa/framework-implementation-plan.md`;
- `docs/qa/contract-inventory.md`;
- `docs/qa/source-inventory.md`.

- [ ] **Step 2: Обновить project README**

В `README.md` добавить:

- quick start;
- команды проверки;
- правило read-only product repositories;
- правило ветки `main-charts`;
- краткую схему слоев тестирования.

- [ ] **Step 3: Обновить traceability**

В `docs/qa/traceability/matrix.md` связать:

- `QA-0002` -> `tests/inventory/source-files.spec.ts`;
- `QA-0003` -> `tests/inventory/product-repos-guard.spec.ts`;
- `QA-0101` -> `tests/inventory/communication-contract.spec.ts`;
- `QA-0102` -> `tests/webview/webview-bridge-mock.spec.ts`;
- `QA-0202` -> `tests/webview/editor-bootstrap.spec.ts` или `SKIP(reason)`.

- [ ] **Step 4: Обновить changelog**

В `docs/CHANGELOG.md` добавить раздел:

```markdown
## YYYY-MM-DD - Foundation фреймворка автотестов

### Добавлено

- TypeScript/Node/Playwright каркас.
- Guard read-only product repositories.
- Source inventory check.
- Runtime contract schemas.
- WebView2 mock bridge.
- Controlled skip для Desktop/Office слоя.

### Проверка

- `npm run lint`
- `npm run typecheck`
- `npm run test:inventory`
- `npm run test:contract`
- `npm run test:webview`
- `npm run qa:guard`
```

- [ ] **Step 5: Проверить документацию и diff**

```powershell
git diff --check
npm run lint
npm run typecheck
npm test
```

Expected: exit code `0`.

- [ ] **Step 6: Commit**

```powershell
git add README.md docs/README.md docs/qa/automation-backlog.md docs/qa/implementation-plan.md docs/qa/traceability/matrix.md docs/CHANGELOG.md
git commit -m "docs: обновить traceability foundation фреймворка"
git push origin main-charts
```

## 5. Definition of Done для первой версии фреймворка

- `main-charts` содержит npm/TypeScript/Playwright project.
- `npm ci` воспроизводимо устанавливает зависимости.
- `npm run lint`, `npm run typecheck`, `npm test` проходят локально.
- `npm run qa:inventory` подтверждает наличие ключевых source files.
- `npm run qa:guard` подтверждает clean status product repositories.
- Contract tests покрывают BrowserMessage, RPC, OfficeShape и базовый `communication.ts` drift.
- WebView2 bridge mock работает без реального Office.
- Desktop Office слой существует как controlled skip с понятным reason.
- CI содержит foundation jobs или явно документирует blocker для runner.
- Документация, backlog и traceability обновлены.
- Product repositories остаются clean.
- Все изменения запушены в `origin/main-charts`.

## 6. Рекомендуемый порядок выполнения

1. Task 1-3: создать воспроизводимый TypeScript/Playwright каркас.
2. Task 4-5: поставить guardrails, чтобы product repos оставались read-only.
3. Task 6-7: зафиксировать первые runtime contract schemas.
4. Task 8-10: добавить WebView2 mock и drift checks.
5. Task 11: оформить Desktop/Office как controlled skip.
6. Task 12-14: подключить CI/reporting/docs.

## 7. Риски и решения

| Риск | Как снижаем |
|---|---|
| Product repos недоступны в CI | Foundation CI делится на локальные guard checks и CI-safe contract tests; checkout/update product repos оформляется отдельным GitLab решением |
| Playwright не может покрыть полный Office UI | Playwright используется для editor/WebView2 smoke; Office UI E2E выделен в отдельный Windows-only слой |
| Contract schemas расходятся с TypeScript source | Drift test по `communication.ts` падает и требует явного baseline update |
| Секреты попадут в отчеты | `.env*` игнорируются; environment summary выводит только пути, версии и commit hashes |
| Desktop runner будет нестабилен | До подтверждения runner слой остается controlled skip с документированным reason |

## 8. Self-review плана

- Покрытие требований: план покрывает foundation, contract characterization, WebView2 mock, editor smoke, controlled Desktop/Office layer, CI, reporting и документацию.
- Placeholder scan: в задачах нет незаполненных маркеров; `SKIP(reason)` используется только как контролируемый runtime статус для внешних blocker-ов.
- Type consistency: имена модулей и функций согласованы между задачами: `getWorkspacePaths`, `getProductRepoStatuses`, `BrowserMessageSchema`, `RpcCommandSchema`, `OfficeShapeSchema`, `installWebViewBridgeMock`.
- Границы доступа: product repositories читаются только через inventory/guard; изменения планируются только в `charts-autotests`.
