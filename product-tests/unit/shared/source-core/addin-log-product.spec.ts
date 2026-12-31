import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { Script, createContext } from "node:vm";
import { expect, test } from "@playwright/test";
import ts from "typescript";

// Ревизия release-ветки 12.1 на момент анализа: содержит правило product в логах.
// Номер задачи не участвует: oracle ниже задан требованием, не карточкой.
const releaseRevision = "d9bd6e0aae3d84801505cfdd71bc752285a1602f";
const core = process.env.SLIDER_CORE_ROOT ?? path.resolve("../slider-charts-core");

function readSource(file: string): string {
  return execFileSync("git", ["-C", core, "show", `${releaseRevision}:${file}`], { encoding: "utf8" });
}

function revisionAvailable(): boolean {
  if (!existsSync(core)) return false;
  try {
    execFileSync("git", ["-C", core, "cat-file", "-e", `${releaseRevision}^{commit}`], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

type FetchCall = { url: string; body: string };
type Capture = { logUserAction: (message: string) => void; flush: () => Promise<void> };
type Installed = (component: string) => Capture;

function loadCapture(): { install: Installed; window: { Asc?: { plugin: { info: { editorType?: string } } } }; calls: FetchCall[] } {
  const calls: FetchCall[] = [];
  const info: { editorType?: string } = {};
  const window = {
    addEventListener: () => {},
    removeEventListener: () => {},
    Asc: { plugin: { info } },
  };
  const localFetch = async (url: string, init?: { body?: string }) => {
    calls.push({ url, body: String(init?.body ?? "") });
    return { ok: true, json: async () => ({ schemaVersion: 1, accepted: [] }) } as unknown as Response;
  };
  const scope: Record<string, unknown> = {
    LOCAL_SERVER_URL: "http://127.0.0.1:0",
    window,
    navigator: {},
    console: { log: () => {}, warn: () => {}, error: () => {} },
    fetch: localFetch,
    TextEncoder,
    AbortController,
    setTimeout: () => 0,
    clearTimeout: () => {},
  };
  const source = readSource("src/diagnostics/addinLogCapture.ts").replace(/^import .*$/m, "");
  const output = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const exports: Record<string, unknown> = {};
  new Script(output).runInContext(createContext({ ...scope, exports }), { timeout: 1000 });
  return { install: exports.installR7AddinLogCapture as Installed, window, calls };
}

test("B10: событие лога надстройки R7 содержит продукт на момент захвата", async () => {
  test.skip(!revisionAvailable(), `Нет core source или Git SHA ${releaseRevision}`);

  const { install, window, calls } = loadCapture();
  const capture = install("main");
  capture.logUserAction("before editor initialization");
  window.Asc!.plugin.info.editorType = "slide";
  capture.logUserAction("open in presentations");
  window.Asc!.plugin.info.editorType = "cell";
  capture.logUserAction("open in spreadsheets");
  await capture.flush();

  expect(calls).toHaveLength(1);
  const { events } = JSON.parse(calls[0]!.body) as { events: Array<{ message: string; product?: string }> };
  expect(events).toHaveLength(3);
  expect(events[0]).not.toHaveProperty("product");
  expect(events[1]!.product).toBe("presentation");
  expect(events[2]!.product).toBe("spreadsheet");
});

test("B10: неизвестный редактор не добавляет продукт", async () => {
  test.skip(!revisionAvailable(), `Нет core source или Git SHA ${releaseRevision}`);

  const { install, window, calls } = loadCapture();
  const capture = install("main");
  window.Asc!.plugin.info.editorType = "document";
  capture.logUserAction("open in documents");
  await capture.flush();

  const { events } = JSON.parse(calls[0]!.body) as { events: Array<Record<string, unknown>> };
  expect(events[0]).not.toHaveProperty("product");
});
