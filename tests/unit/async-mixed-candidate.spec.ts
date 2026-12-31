import { createHash } from "node:crypto";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { runSubprocess } from "../../src/config/async-subprocess.js";
import { frameworkEnvironment } from "../../src/config/framework-isolation.js";
import { prepareWindowsCandidateSources } from "../../src/r7/macos/windows-candidate-bundle.js";
import { transformWindowsCandidate } from "../../src/r7/macos/windows-candidate-source.js";
import { macResumeTitleGrep } from "../../src/r7/macos/candidate-resume-plan.js";

const repository = process.cwd();
const legacy = "tests/r7-desktop/example.spec.ts";
const first = "product-tests/ui/windows/r7-desktop/example.spec.ts";
const second = "product-tests/e2e/windows/r7-desktop/example.spec.ts";
const support = "shared-tests/windows/r7-desktop/example.support.ts";
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
async function put(root: string, file: string, text: string) {
  const target = path.join(root, file);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, text);
  return target;
}
async function temporary(action: (root: string) => Promise<void>) {
  const parent = path.join(repository, "artifacts", "mixed-candidate-controls");
  await mkdir(parent, { recursive: true });
  const root = await mkdtemp(path.join(parent, "слои с пробелами-"));
  try { await put(root, "package.json", '{"type":"module"}'); await action(root); }
  finally { await rm(root, { recursive: true, force: true }); }
}
async function setup(root: string, multipart = false) {
  const adapter = await put(root, "src/r7/macos/windows-candidate-application.ts",
    "export function saveMacPresentation(){throw Error('NATIVE_EXECUTION_FORBIDDEN');}\n" +
    "export function recordWindowsExpectedFailure(){throw Error('NATIVE_EXECUTION_FORBIDDEN');}\n" +
    "export function macPreselectedContextClick(){throw Error('NATIVE_EXECUTION_FORBIDDEN');}\n");
  await put(root, "src/fixtures/macos-gui-fixtures.ts", `export { test, expect } from ${JSON.stringify(path.join(repository, "node_modules/@playwright/test/index.mjs"))};\n`);
  const fixture = await put(root, "generated/r7-fixtures.ts", "export {};\n");
  const body = 'import {test,expect} from "@playwright/test";\ntest("single",async()=>{test.fail(true,"Windows");expect(2).toBe(2);throw Error("BODY_MUST_NOT_RUN");});\n';
  await put(root, "configs/test-migration-map.json", JSON.stringify({ version: 1, moves: multipart ? [{ legacyFile: legacy, physicalFile: first, additionalFiles: [second, support] }] : [] }));
  if (!multipart) await put(root, legacy, body);
  else {
    await put(root, legacy, '// TEST_MIGRATION_COMPAT_ENTRY\nimport {registerUi} from "../../product-tests/ui/windows/r7-desktop/example.spec.js";\nimport {registerE2e} from "../../product-tests/e2e/windows/r7-desktop/example.spec.js";\nregisterUi("first");\nregisterE2e("middle");\nregisterUi("last");\n');
    await put(root, first, 'import {test,expect} from "@playwright/test";\nimport {value} from "../../../../shared-tests/windows/r7-desktop/example.support.js";\nexport function registerUi(title:string){\n test(title,async()=>{expect(value).toBe(3);throw Error("BODY_MUST_NOT_RUN");});\n}\n');
    await put(root, second, 'import {test,expect} from "@playwright/test";\nexport {value} from "../../../../shared-tests/windows/r7-desktop/example.support.js";\nexport function registerE2e(title:string){\n test(title,async()=>{const {value}=await import("../../../../shared-tests/windows/r7-desktop/example.support.js");expect(value).toBe(3);throw Error("BODY_MUST_NOT_RUN");});\n}\n');
    await put(root, support, "export const value=3;\n");
  }
  return { root, legacyOriginal: path.join(root, legacy), output: path.join(root, "generated"), adapter, fixtures: fixture };
}
type Collected = { title: string; file: string; line: number };
type Suite = { specs?: Array<Collected & { tests: unknown[] }>; suites?: Suite[] };
async function collect(config: string, args: string[] = []): Promise<Collected[]> {
  const env=frameworkEnvironment(process.env);
  for(const key of ["PLAYWRIGHT_JSON_OUTPUT_NAME","PLAYWRIGHT_JSON_OUTPUT_DIR","PLAYWRIGHT_JSON_OUTPUT_FILE"])delete env[key];
  const result = await runSubprocess(process.execPath, [path.join(repository, "node_modules/@playwright/test/cli.js"), "test", "--config", config, ...args, "--list", "--reporter=json"],
    { cwd: repository, env, maxOutputBytes: 4 * 1024 * 1024 });
  expect(result.truncated).toBe(false);
  expect(result.code, result.stderr + result.stdout).toBe(0);
  const report = JSON.parse(result.stdout) as Suite & { errors: unknown[] };
  expect(report.errors).toEqual([]);
  const nodes: Collected[] = [];
  function walk(suite: Suite) {
    for (const spec of suite.specs ?? []) for (const _test of spec.tests) { void _test; nodes.push({ title: spec.title, file: spec.file, line: spec.line }); }
    for (const child of suite.suites ?? []) walk(child);
  }
  walk(report); return nodes;
}

test("candidate bundle одного файла сохраняет прежний hash и построчную трансформацию", async () => temporary(async root => {
  const options = await setup(root), source = await readFile(options.legacyOriginal, "utf8");
  const actual = await prepareWindowsCandidateSources(options);
  expect(actual.modules).toHaveLength(1);
  expect(actual.modules[0]!.generated).toBe(path.join(options.output, "example.spec.ts"));
  expect(actual.modules[0]!.text).toBe(transformWindowsCandidate(source, options.legacyOriginal, options.adapter, options.fixtures));
  expect(actual.sourceSha256).toBe(hash(source));
  expect(actual.generatedSha256).toBe(hash(actual.modules[0]!.text));
  expect(actual.windowsExpectedFailures).toBe(1);
  expect(actual.modules[0]!.text.split("\n")).toHaveLength(source.split("\n").length + 1);
}));

test("candidate split bundle перепривязывает import, export и dynamic import к созданным частям", async () => temporary(async root => {
  const options = await setup(root, true), actual = await prepareWindowsCandidateSources(options);
  expect(actual.modules.map(m => m.original)).toEqual([options.legacyOriginal, first, second, support].map((f, i) => i ? path.join(root, f) : f));
  const shared = actual.modules.find(m => m.original === path.join(root, support))!;
  for (const file of [first, second]) {
    const part = actual.modules.find(m => m.original === path.join(root, file))!;
    expect(part.text).toContain(JSON.stringify(shared.generated));
    expect(part.text).not.toContain(JSON.stringify(path.join(root, support)));
    expect(part.text.split("\n")).toHaveLength(part.source.split("\n").length + 1);
  }
  expect(actual.modules[0]!.text).toContain(JSON.stringify(actual.modules[1]!.generated));
  expect(actual.modules[0]!.text).toContain(JSON.stringify(actual.modules[2]!.generated));
  expect(actual.modules.flatMap(m => m.text.match(/expect\(value\)\.toBe\(3\)/g) ?? [])).toHaveLength(2);
}));

test("изменение общего support меняет candidate source hash, отсутствующая часть прекращает подготовку", async () => temporary(async root => {
  const options = await setup(root, true), before = await prepareWindowsCandidateSources(options);
  await put(root, support, "export const value=4;\n");
  const after = await prepareWindowsCandidateSources(options);
  expect(after.sourceSha256).not.toBe(before.sourceSha256);
  expect(after.generatedSha256).not.toBe(before.generatedSha256);
  await rm(path.join(root, support));
  await expect(prepareWindowsCandidateSources(options)).rejects.toMatchObject({ code: "ENOENT" });
}));

test("candidate подготовка на Windows перепривязывает native adapter и сохраняет строки", () => {
  const original = "C:\\repo\\tests\\r7-desktop\\example.spec.ts", adapter = "C:\\repo\\src\\r7\\macos\\windows-candidate-application.ts";
  const source = 'import {R7Application} from "../../src/r7/windows/r7-application.js";\nimport {loadR7Options} from "../../src/config/r7-options.js";\nimport {WindowsProcessBackend} from "../../src/r7/windows/process-backend.js";\nconst options=loadR7Options();';
  const result = transformWindowsCandidate(source, original, adapter, "C:\\generated\\r7-fixtures.ts");
  expect(result.split("\n")[1]).toContain(JSON.stringify(adapter));
  expect(result.split("\n")[2]).toContain(JSON.stringify(adapter));
  expect(result).toContain("candidate-process-backend.ts");
  expect(result).toContain("loadMacCandidateOptions()");
  expect(result.split("\n")).toHaveLength(source.split("\n").length + 1);
});

test("реальный Playwright collection split candidate сохраняет порядок, строки и точный resume selector", async () => temporary(async root => {
  test.setTimeout(90_000);
  const options = await setup(root, true), bundle = await prepareWindowsCandidateSources(options);
  await Promise.all(bundle.modules.map(item => put(root, path.relative(root, item.generated), item.text)));
  const configuration = (dir: string, ignored: boolean) => `import {defineConfig} from ${JSON.stringify(path.join(repository, "node_modules/@playwright/test/index.mjs"))};\nexport default defineConfig({testDir:${JSON.stringify(dir)},testMatch:/.*\\.spec\\.ts/,${ignored ? 'testIgnore:["**/parts/**"],' : ''}fullyParallel:false,workers:1,retries:0});\n`;
  const originalConfig = await put(root, "original.config.ts", configuration(path.join(root, "tests"), false));
  const generatedConfig = await put(root, "generated.config.ts", configuration(options.output, true));
  const [original, generated] = await Promise.all([collect(originalConfig), collect(generatedConfig)]);
  expect(original.map(n => n.title)).toEqual(["first", "middle", "last"]);
  expect(generated.map(n => n.title)).toEqual(original.map(n => n.title));
  expect(generated.map(n => `${path.basename(n.file)}:${n.line - 1}:${n.title}`)).toEqual(original.map(n => `${path.basename(n.file)}:${n.line}:${n.title}`));
  const selected = generated[2]!;
  const resume = await collect(generatedConfig, [`example.spec.ts:${selected.line}`, "--grep", macResumeTitleGrep(`example.spec.ts:${selected.line - 1}:${selected.title}`)]);
  expect(resume.map(n => n.title)).toEqual(["last"]);
}));
