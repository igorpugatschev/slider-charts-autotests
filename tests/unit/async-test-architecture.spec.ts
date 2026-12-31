import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { ESLint } from "eslint";
import { expect, test } from "@playwright/test";
import { classifyInventory, loadArchitectureRules, selectArchitectureNodes, type FileRule } from "../../src/config/test-architecture.js";

const rule = (values: Partial<FileRule> = {}): FileRule => ({ file: "tests/unit/a.spec.ts", suite: "framework", layer: "unit", platforms: ["windows", "macos"], hosts: ["none"], component: null, lifecycle: "accepted_regression", evidence: "synthetic", reason: "Синтетический независимый control", ...values });
function report(title = "проверка", file = "unit/a.spec.ts", id = "stable-id"): unknown {
  return { config: { rootDir: "C:/workspace/tests" }, suites: [{ title: file.replaceAll("/", "\\"), file, line: 0, suites: [{ title: "группа", line: 8, specs: [{ title, file, id, tests: [{ projectName: "unit" }] }] }] }] };
}

test("классификация сохраняет ID, project и describe titlePath", () => {
  const [node] = classifyInventory(report(), [rule()]);
  expect(node).toMatchObject({ id: "stable-id", project: "unit", legacyFile: "tests/unit/a.spec.ts", file: "tests/unit/a.spec.ts", title: "проверка", titlePath: ["группа", "проверка"], suite: "framework" });
});
test("baseline сохраняет legacyFile после физического переноса", () => {
  const [node] = classifyInventory(report("проверка", "framework-tests/unit/shared/a.spec.ts"), [rule()], [{ id: "stable-id", legacyFile: "tests/unit/a.spec.ts" }]);
  expect(node?.file).toBe("framework-tests/unit/shared/a.spec.ts"); expect(node?.legacyFile).toBe("tests/unit/a.spec.ts");
});

test("новый physical body классифицируется через явный entrypoint без изменения baseline", () => {
  const physicalFile="framework-tests/unit/shared/new.spec.ts";
  const [node]=classifyInventory(report("проверка",physicalFile,"new-id"),[rule({physicalFile})]);
  expect(node).toMatchObject({id:"new-id",file:physicalFile,legacyFile:"tests/unit/a.spec.ts"});
  expect(()=>classifyInventory(report(),[rule({physicalFile:"../outside.ts"})])).toThrow();
  expect(()=>classifyInventory(report(),[rule({physicalFile})])).toThrow("Physical mapping mismatch");
});

test("typed guards защищают реальные перенесённые async и fast bodies", async () => {
  const eslint=new ESLint({cwd:process.cwd()});
  for(const file of ["framework-tests/unit/shared/unit/async-safety.spec.ts","framework-tests/component-integration/shared/unit/fast-regression-runner.spec.ts"]){
    const bad=await eslint.lintText("Promise.resolve(1);",{filePath:path.resolve(file)});
    expect(bad.flatMap(result=>result.messages).some(message=>message.ruleId==="@typescript-eslint/no-floating-promises")).toBe(true);
    const good=await eslint.lintText("await Promise.resolve(1);",{filePath:path.resolve(file)});
    expect(good.flatMap(result=>result.messages)).toEqual([]);
  }
});
test("product unit не смешивается с framework", () => {
  const product = rule({ suite: "product", component: "license", lifecycle: "release_delta", evidence: "source-execution" });
  const nodes = classifyInventory(report(), [product]);
  expect(selectArchitectureNodes(nodes, { suite: "product" })).toHaveLength(1);
  expect(() => selectArchitectureNodes(nodes, { suite: "framework" })).toThrow("Пустая");
});
test("точный override отделяет смешанный узел", () => {
  const mixed = rule({ overrides: [{ title: "проверка", suite: "product", component: "chart", lifecycle: "release_delta", evidence: "source-execution", reason: "Реальный source unit" }] });
  expect(classifyInventory(report(), [mixed])[0]?.suite).toBe("product");
});

test("mixed title выбирает свою physical часть, не соседний слой", () => {
  const unit = "framework-tests/unit/shared/a.spec.ts", integration = "framework-tests/component-integration/shared/a.spec.ts";
  const mixed = rule({ physicalFile: unit, overrides: [{ title: "проверка", physicalFile: integration, layer: "component-integration", reason: "Реальный subprocess" }] });
  const [node] = classifyInventory(report("проверка", integration), [mixed], [{ id: "stable-id", legacyFile: mixed.file }]);
  expect(node).toMatchObject({ legacyFile: mixed.file, file: integration, layer: "component-integration" });
  expect(node).not.toHaveProperty("physicalFile");
  expect(classifyInventory(report("проверка", integration, "new-id"), [mixed])[0]?.legacyFile).toBe(mixed.file);
  expect(() => classifyInventory(report("проверка", unit), [mixed])).toThrow("Physical mapping mismatch");
});

test("mixed mapping запрещает unsafe и чужие повторные части", () => {
  const physicalFile = "framework-tests/unit/shared/a.spec.ts";
  const mixed = rule({ overrides: [{ title: "проверка", physicalFile, reason: "отдельная часть" }] });
  expect(() => classifyInventory(report(), [mixed, rule({ file: "tests/unit/b.spec.ts", physicalFile })])).toThrow("duplicate physicalFile");
  expect(() => classifyInventory(report(), [rule({ overrides: [{ title: "проверка", physicalFile: "../outside.ts", reason: "unsafe" }] })])).toThrow();
});

test("known issue и quarantine требуют проверяемую metadata", () => {
  expect(() => classifyInventory(report(), [rule({ lifecycle: "known_issues" })])).toThrow("known_issues");
  expect(classifyInventory(report(), [rule({ lifecycle: "known_issues", issue: "BUG-1", strictExpectedFailure: true })])).toHaveLength(1);
  expect(() => classifyInventory(report(), [rule({ lifecycle: "quarantine", issue: "BUG-2" })])).toThrow("quarantine");
  expect(classifyInventory(report(), [rule({ lifecycle: "quarantine", issue: "BUG-2", owner: "QA", flakyEvidence: "artifacts/repeated.json", fixBy: "2026-11-01" })])).toHaveLength(1);
});
for (const [label, rules] of [
  ["missing classification", []],
  ["duplicate file", [rule(), rule()]],
  ["unknown enum", [rule({ layer: "invalid" as FileRule["layer"] })]],
  ["unknown field", [{ ...rule(), accidental: true } as FileRule]],
  ["empty platforms", [rule({ platforms: [] })]],
  ["none mixed host", [rule({ hosts: ["none", "excel"] })]],
  ["product missing component", [rule({ suite: "product" })]],
  ["duplicate override", [rule({ overrides: [{ title: "проверка", reason: "один" }, { title: "проверка", reason: "два" }] })]],
  ["unmatched override", [rule({ overrides: [{ title: "не найден", reason: "ошибка" }] })]]
] as Array<[string, FileRule[]]>) test(`registry отвергает ${label}`, () => { expect(() => classifyInventory(report(), rules)).toThrow(); });
test("duplicate collected ID и baseline ID отвергаются", () => {
  const data = report() as { suites: unknown[] }; data.suites.push(...data.suites);
  expect(() => classifyInventory(data, [rule()])).toThrow("Duplicate ID");
  expect(() => classifyInventory(report(), [rule()], [{ id: "a", legacyFile: "x" }, { id: "a", legacyFile: "y" }])).toThrow("Duplicate baseline");
});
test("пустой inventory и неполный project отвергаются", () => {
  expect(() => classifyInventory({ suites: [], errors: [{ message: "collection failed" }] }, [rule()])).toThrow("collection");
  expect(() => classifyInventory({ suites: [] }, [rule()])).toThrow("Пустой");
  expect(() => classifyInventory({ suites: [{ specs: [{ id: "a", title: "x", file: "unit/a.spec.ts", tests: [{}] }] }] }, [rule({ file: "unit/a.spec.ts" })])).toThrow("project");
});
test("layer/platform/host выбираются пересечением", () => {
  const nodes = classifyInventory(report(), [rule()]);
  expect(selectArchitectureNodes(nodes, { suite: "framework", layer: "unit", platform: "shared", host: "none" })).toHaveLength(1);
  expect(selectArchitectureNodes(nodes, { suite: "framework", platform: "macos" })).toHaveLength(1);
  expect(() => selectArchitectureNodes(nodes, { suite: "framework", layer: "e2e" })).toThrow("Пустая");
  expect(() => selectArchitectureNodes(classifyInventory(report(), [rule({ platforms: ["windows"] })]), { suite: "framework", platform: "macos" })).toThrow("Пустая");
});
test("native host и installed payload требуют явный opt-in", () => {
  const nodes = classifyInventory(report(), [rule({ suite: "product", component: "chart", hosts: ["excel"], evidence: "installed-payload" })]);
  expect(() => selectArchitectureNodes(nodes, { suite: "product", host: "excel" })).toThrow("native:true");
  expect(() => selectArchitectureNodes(nodes, { suite: "product" })).toThrow("Пустая");
  expect(selectArchitectureNodes(nodes, { suite: "product", host: "excel", native: true })).toHaveLength(1);
});
test("framework default не включает editor или source execution", () => {
  for (const values of [{ hosts: ["editor"] as FileRule["hosts"] }, { evidence: "source-execution" as const }]) {
    const nodes = classifyInventory(report(), [rule(values)]);
    expect(() => selectArchitectureNodes(nodes, { suite: "framework" })).toThrow("Пустая");
    expect(selectArchitectureNodes(nodes, { suite: "framework", native: true })).toHaveLength(1);
  }
});
test("неизвестные selector enums и отсутствие suite отвергаются", () => {
  const nodes = classifyInventory(report(), [rule()]);
  for (const values of [{}, { suite: "both" }, { suite: "framework", platform: "linux" }, { suite: "framework", host: "office" }, { suite: "framework", lifecycle: "anything" }, { suite: "framework", native: "true" }, { suite: "framework", components: "typo" }, { suite: "framework", component: "" }]) {
    expect(() => selectArchitectureNodes(nodes, values as Parameters<typeof selectArchitectureNodes>[1])).toThrow();
  }
});
test("async loader читает три независимых registry и проверяет version/duplicates", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "architecture-control-"));
  try {
    await mkdir(path.join(root, "configs"));
    await Promise.all(["unit", "native", "other"].map(async (name, index) => {
      await writeFile(path.join(root, "configs", `test-architecture-${name}.json`), JSON.stringify({ version: 1, files: [rule({ file: `tests/unit/${index}.spec.ts` })] }));
    }));
    expect(await loadArchitectureRules(root)).toHaveLength(3);
    await writeFile(path.join(root, "configs", "test-architecture-other.json"), JSON.stringify({ version: 2, files: [] }));
    await expect(loadArchitectureRules(root)).rejects.toThrow("registry");
  } finally { await rm(root, { recursive: true, force: true }); }
});
