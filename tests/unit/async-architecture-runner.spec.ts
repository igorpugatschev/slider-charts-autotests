import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { pathToFileURL } from "node:url";
import { expect, test } from "@playwright/test";
import { architectureTestList, assertArchitectureBaseline, defaultArchitecturePlatform, parseArchitectureArguments, runArchitectureSuite, type ArchitectureSpawn } from "../../src/config/architecture-runner.js";
import type { ArchitectureNode } from "../../src/config/test-architecture.js";
import * as runner from '../../src/config/architecture-runner.js';
import * as scope from '../../src/config/scenario-scope.js';
import {PARITY_PROFILES} from '../../src/config/platform-parity.js';

test('Новый общий вариант из любого хоста требует все маршруты, снятый пробел нельзя вернуть',()=>{
  for (const [platform,host] of [['windows','excel'],['macos','powerpoint'],['linux','r7-presentations']] as const) {
    const row={shared:true,caseId:'new',variant:'x',legacyIds:['new:x'],title:'Пример',
      sources:['source'],dataIds:[],gaps:[],platforms:[platform],hosts:[host]};
    for(const profile of PARITY_PROFILES) {
      const complete=scope.compareRoutes([row],profile,[row]);
      const missing=scope.compareRoutes([row],profile,[]);
      expect(complete.required).toEqual([['new','x']]);
      expect(()=>scope.checkRouteGaps(complete,[],[])).not.toThrow();
      expect(()=>scope.checkRouteGaps(missing,[],[])).toThrow(/new/);
      expect(()=>scope.checkRouteGaps(missing,[['new','x']],[])).not.toThrow();
      expect(()=>scope.checkRouteGaps(complete,[['new','x']],[])).toThrow(/new/);
      expect(()=>scope.checkRouteGaps(scope.compareRoutes([{...row,shared:false}],profile,[]),[],[])).toThrow(/new/);
    }
  }
});
test('Замена типа сохраняет текст проверки, проект и файл, другие тесты подменять нельзя',()=>{
  const original={...node,project:'r7-desktop',title:'Гистограмма с накоплением: сохранить',titlePath:['Гистограмма с накоплением: сохранить']};
  const variant={...original,id:'new',title:'Гистограмма с группировкой: сохранить',titlePath:['Гистограмма с группировкой: сохранить']};
  const change={type:'groupedBar',ids:[original.id]};
  expect(runner.chartVariantIds([variant],[original],change).get(original.id)).toBe('new');
  for(const changed of [{title:'Гистограмма с группировкой: удалить'},{project:'wrong'},{legacyFile:'other'}])
    expect(()=>runner.chartVariantIds([{...variant,...changed}],[original],change)).toThrow();
  expect(()=>runner.chartVariantIds([variant],[original],{...change,ids:[]})).toThrow();
});
test('ENTERPRISE разрешает только однозначную замену роли у визуальных эталонов',()=>{
  const original={...node,project:'r7-desktop',legacyFile:'tests/r7-desktop/bar-visual-baseline.spec.ts',
    title:'вид FREE после restart',titlePath:['вид FREE после restart']};
  const variant={...original,id:'new',title:'вид ENTERPRISE после restart',titlePath:['вид ENTERPRISE после restart']};
  expect(runner.enterpriseIds([variant],[original]).get(original.id)).toBe('new');
  for(const rows of [[],[variant,variant],[{...variant,title:'другой'}],[{...variant,legacyFile:'wrong'}]])
    expect(()=>runner.enterpriseIds(rows,[original])).toThrow();
  expect(()=>runner.enterpriseIds([variant],[node])).toThrow();
});
const node: ArchitectureNode = { id: "old-id", project: "unit", legacyFile: "tests/unit/control.spec.ts", file: "tests/unit/control.spec.ts", title: "проверка", titlePath: ["группа", "проверка"], suite: "framework", layer: "unit", platforms: ["windows", "macos"], hosts: ["none"], component: null, lifecycle: "accepted_regression", evidence: "synthetic", reason: "Синтетический control" };
function report(execution = false, id = node.id): unknown {
  return { config: { rootDir: "/workspace/tests" }, errors: [], suites: [{ title: "unit/control.spec.ts", line: 0, suites: [{ title: "группа", line: 5, specs: [{ id, title: node.title, file: "unit/control.spec.ts", tests: [{ projectName: "unit", expectedStatus: "passed", status: execution ? "expected" : "skipped", results: execution ? [{ status: "passed" }] : [] }] }] }] }], stats: { expected: 1, unexpected: 0, flaky: 0, skipped: 0 } };
}
async function fixture(run: (root: string) => Promise<void>): Promise<void> {
  const root = await mkdtemp(path.join(os.tmpdir(), "architecture-runner-"));
  try {
    await mkdir(path.join(root, "configs"));
    const { id, project, legacyFile, title, titlePath, file, ...axes } = node; void id; void project; void title; void titlePath;
    await Promise.all([
      ...["unit", "native", "other"].map(async name => { await writeFile(path.join(root, "configs", `test-architecture-${name}.json`), JSON.stringify({ version: 1, files: name === "unit" ? [{ file: legacyFile ?? file, ...axes }] : [] })); }),
      writeFile(path.join(root, "configs", "test-architecture-baseline.json"), JSON.stringify({ version: 1, baseCommit: "control", nodes: [node] }))
    ]);
    await run(root);
  } finally { await rm(root, { recursive: true, force: true }); }
}
function stub(transform?: (data: unknown, execution: boolean) => unknown, options?: { code?: number; missing?: boolean; reject?: boolean }): ArchitectureSpawn {
  return async (_command, args, config) => {
    if (options?.reject) throw Object.assign(Error("spawn ENOENT"), { code: "ENOENT" });
    const execution = !args.includes("--list");
    if (!options?.missing) await writeFile(config.env!.PLAYWRIGHT_JSON_OUTPUT_NAME!, JSON.stringify(transform ? transform(report(execution), execution) : report(execution)));
    return { code: options?.code ?? 0, signal: null, log: "stub" };
  };
}
test("framework по умолчанию очищает collect/run до импортов и проверяет точный PASS", async () => {
  await fixture(async root => {
    const calls: string[][] = []; const child = stub();
    const spawn: ArchitectureSpawn = async (command, args, config) => {
      calls.push([...args]);
      expect(args.slice(0, 2)).toEqual(["--import", pathToFileURL(path.join(root, "scripts/framework-isolation-preload.mjs")).href]);
      expect(args).not.toContain("tsx");
      expect(config.env).toMatchObject({ CHARTS_FRAMEWORK_ISOLATED: "true", CHARTS_FRAMEWORK_ROOT: root, SAFE_CONTROL: "yes" });
      expect(config.env).not.toHaveProperty("SLIDER_R7_ENABLED"); expect(config.env).not.toHaveProperty("AUTH_TOKEN");
      expect(config.timeoutMs).toBeUndefined(); expect(config.signal).toBeUndefined();
      return await child(command, args, config);
    };
    const result = await runArchitectureSuite({ root, env: { SAFE_CONTROL: "yes", SLIDER_R7_ENABLED: "true", AUTH_TOKEN: "synthetic" } }, spawn);
    expect(result).toMatchObject({ status: "PASS", exitCode: 0, selected: 1, ids: ["old-id"], platform: process.platform, nodeVersion: process.version }); expect(calls).toHaveLength(2);
    const list = await readFile(path.join(result.runRoot, "selected.test-list"), "utf8"); expect(list).toBe("[unit] › unit/control.spec.ts › группа › проверка\n");
  });
});
test("collect-only сохраняет неполный статус и не выполняет выбранные тесты", async () => {
  await fixture(async root => {
    let calls = 0; const child = stub();
    const result = await runArchitectureSuite({ root, collectOnly: true }, async (...args) => { calls++; return await child(...args); });
    expect(result.status).toBe("COLLECT_ONLY"); expect(calls).toBe(1);
  });
});
test("Профиль не запускает соседние проверки вместо отсутствующего ID", async () => {
  await fixture(async root => {
    const result = await runArchitectureSuite({root, collectOnly:true, nodeIds:['missing']},stub());
    expect(result.status).toBe('RUN_ERROR');
    expect(result.ids).toEqual([]);
    expect(result.error).toContain('missing');
  });
});
test("native opt-in сохраняет product env и принудительный single worker на stub", async () => {
  for (const platform of ["windows", "macos"] as const) await fixture(async root => {
    const native = { ...node, suite: "product", component: "chart", evidence: "native", hosts: ["excel"], platforms: [platform] };
    const { id, project, legacyFile, title, titlePath, ...rule } = native; void id; void project; void title; void titlePath;
    await writeFile(path.join(root, "configs", "test-architecture-unit.json"), JSON.stringify({ version: 1, files: [{ ...rule, file: legacyFile }] }));
    const child = stub(); let executed = false;
    const result = await runArchitectureSuite({ root, selection: { suite: "product", native: true, host: "excel", platform }, env: { SLIDER_TEST_CONTROL: "synthetic" } }, async (command, args, config) => {
      expect(args).not.toContain("--import"); expect(config.env).toHaveProperty("SLIDER_TEST_CONTROL", "synthetic");
      if (!args.includes("--list")) { expect(args).toContain("--workers=1"); executed = true; }
      return await child(command, args, config);
    });
    expect(result.status).toBe("PASS"); expect(executed).toBe(true);
  });
});
test("параллельные прогоны получают независимые UUID-каталоги", async () => {
  await fixture(async root => {
    const caches = new Set<string | undefined>();
    const collect: ArchitectureSpawn = async (command, args, config) => {
      caches.add(config.env?.PWTEST_CACHE_DIR);
      return stub()(command, args, config);
    };
    const results = await Promise.all([runArchitectureSuite({ root, collectOnly: true }, collect), runArchitectureSuite({ root, collectOnly: true }, collect)]);
    expect(caches).toEqual(new Set(results.map(item => path.join(item.runRoot, "transform-cache"))));
    expect(new Set(results.map(item => item.runRoot)).size).toBe(2); expect(results.every(item => item.status === "COLLECT_ONLY")).toBe(true);
  });
});
test("test-list загружает legacy entry и точно выбирает физическое тело", () => {
  const list = architectureTestList([{ ...node, file: "framework-tests/unit/shared/control.spec.ts" }], "marker");
  expect(list).toBe("[unit] › unit/control.spec.ts › __ARCHITECTURE_LOAD_ONLY_marker__\n[unit] › ../framework-tests/unit/shared/control.spec.ts › группа › проверка\n");
  expect(() => architectureTestList([{ ...node, titlePath: ["bad\nselector"] }])).toThrow("Небезопасный");
  for (const delta of [{ titlePath: ["bad › selector"] }, { project: "bad]project" }, { project: "bad›project" }, { file: "bad›file" }]) expect(() => architectureTestList([{ ...node, ...delta }])).toThrow("Небезопасный");
});
test("baseline требует исходные ID и совпадение project/title/describe", () => {
  for (const delta of [{ id: "new" }, { project: "other" }, { title: "changed" }, { titlePath: ["changed"] }]) expect(() => assertArchitectureBaseline([{ ...node, ...delta }], [node])).toThrow("identity");
  expect(() => assertArchitectureBaseline([node], [node, node])).toThrow("Duplicate");
  assertArchitectureBaseline([node, { ...node, id: "new-self-test" }], [node]);
});
for (const mode of ["skip", "expected-failure", "missing-id", "unknown-id", "duplicate-id", "report-error", "flaky", "missing-report", "nonzero", "spawn-error"] as const) test(`не получает PASS: ${mode}`, async () => {
  await fixture(async root => {
    const child = stub((data, execution) => {
      if (!execution) return data;
      const parsed = JSON.parse(JSON.stringify(data)) as { suites: Array<{ suites: Array<{ specs: Array<{ id: string; tests: Array<{ expectedStatus: string; status: string; results: Array<{ status: string }> }> }> }> }>; errors: unknown[]; stats: { flaky: number; skipped: number } };
      const specs = parsed.suites[0]!.suites[0]!.specs; const item = specs[0]!.tests[0]!;
      if (mode === "skip") { item.status = "skipped"; item.results[0]!.status = "skipped"; parsed.stats.skipped = 1; }
      if (mode === "expected-failure") { item.expectedStatus = "failed"; item.results[0]!.status = "failed"; }
      if (mode === "missing-id") specs.length = 0;
      if (mode === "unknown-id") specs[0]!.id = "unknown";
      if (mode === "duplicate-id") specs.push(specs[0]!);
      if (mode === "report-error") parsed.errors.push({ message: "control" });
      if (mode === "flaky") parsed.stats.flaky = 1;
      return parsed;
    });
    const spawn: ArchitectureSpawn = async (command, args, options) => {
      if (args.includes("--list")) return await child(command, args, options);
      if (mode === "spawn-error") throw Error("ENOENT");
      if (mode === "missing-report") return { code: 0, signal: null, log: "no report" };
      const result = await child(command, args, options); return mode === "nonzero" ? { ...result, code: 7 } : result;
    };
    const result = await runArchitectureSuite({ root }, spawn); expect(result.status).toBe("FAIL"); expect(result.exitCode).toBe(1);
  });
});
test("ошибки коллекции, отсутствующий отчёт и spawn failure дают RUN_ERROR", async () => {
  await fixture(async root => {
    for (const child of [stub(undefined, { missing: true }), stub(undefined, { reject: true }), stub(undefined, { code: 7 }), stub(() => report(false, "replaced-baseline-id"))]) {
      const result = await runArchitectureSuite({ root }, child); expect(result.status).toBe("RUN_ERROR"); expect(result.exitCode).toBe(1);
    }
  });
});
test("строгие флаги выбирают framework и отвергают неизвестные, дубли и native workers", async () => {
  expect(parseArchitectureArguments([])).toEqual({ selection: { suite: "framework", platform: defaultArchitecturePlatform() } });
  expect(parseArchitectureArguments(["--suite", "product", "--host", "excel", "--native", "--workers", "1"])).toEqual({ selection: { suite: "product", host: "excel", native: true, platform: defaultArchitecturePlatform() }, workers: 1 });
  expect(defaultArchitecturePlatform("win32")).toBe("windows"); expect(defaultArchitecturePlatform("darwin")).toBe("macos"); expect(defaultArchitecturePlatform("linux")).toBe("shared");
  expect(parseArchitectureArguments(["--platform", "all"]).selection?.platform).toBe("all");
  for (const flags of [["--unknown"], ["--suite"], ["--suite", "both"], ["--platform", "linux"], ["--workers", "0"], ["--suite", "framework", "--suite", "product"], ["--host", "excel"]]) expect(() => parseArchitectureArguments(flags)).toThrow();
  await expect(runArchitectureSuite({ root: os.tmpdir(), selection: { suite: "product", native: true }, workers: 2 }, stub())).rejects.toThrow("native");
});
