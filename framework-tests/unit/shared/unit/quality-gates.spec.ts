import { expect, test } from "@playwright/test";

import {
  buildC8Args,
  buildCrapperArgs,
  buildCrapperCoverageArgs,
  buildDryerArgs,
  coverageEnv,
  parseCrapperReport,
  parseDryerReport,
  resolveQualityGateConfig
} from "../../../../src/quality/gates.js";

const repoRoot = "C:\\repo\\charts-autotests";

test("На границе допустим CC, а CRAP уже учитывается как нарушение", async () => {
  const rows = ["low mod 9 90% 9", "edge mod 10 80% 10", "high mod 11 70% 11"];
  for (const lines of [rows, [...rows].reverse()]) {
    const result = parseCrapperReport(lines.join("\r\n"), 10, 10);
    expect(result).toMatchObject({ functions: 3, overLimit: 1, overCrap: 2 });
    expect(result.top.map(item => item.name)).toEqual(["mod.high", "mod.edge", "mod.low"]);
  }
});

test("пути инструментов и питон берутся из окружения и остаются переносимыми", () => {
  const config = resolveQualityGateConfig({
    repoRoot,
    env: { UB_TOOLS_DIR: "D:\\tools\\ub" },
    platform: "win32"
  });

  expect(config.toolsDir).toBe("D:\\tools\\ub");
  expect(config.pythonFor("crapper")).toBe(
    "D:\\tools\\ub\\crapper\\.venv\\Scripts\\python.exe"
  );
  expect(config.pythonFor("dryer")).toBe(
    "D:\\tools\\ub\\dryer\\.venv\\Scripts\\python.exe"
  );
});

test("без переменной окружения каталог инструментов берётся рядом с репозиторием", () => {
  const config = resolveQualityGateConfig({
    repoRoot,
    env: {},
    platform: "linux"
  });

  // Исторический title/ID сохранён; текущий канон находится внутри checkout.
  expect(config.toolsDir.endsWith("tools/quality")).toBe(true);
  expect(config.pythonFor("crapper")).toContain("/.venv/bin/python");
});

test("область анализа по умолчанию ограничена продуктовым кодом", () => {
  const config = resolveQualityGateConfig({ repoRoot, env: {}, platform: "win32" });

  expect(config.scope).toEqual(["src", "shared-tests", "scripts"]);
});

test("аргументы crapper в базовом режиме меряют сложность без покрытия", () => {
  const config = resolveQualityGateConfig({ repoRoot, env: {}, platform: "win32" });

  const args = buildCrapperArgs(config, "baseline");

  expect(args).toContain("--no-coverage");
  expect(args).not.toContain("--changed");
  expect(args).toEqual(expect.arrayContaining(["src", "shared-tests", "scripts"]));
});

test("аргументы crapper в режиме изменённых файлов ограничивают scope", () => {
  const config = resolveQualityGateConfig({ repoRoot, env: {}, platform: "win32" });

  const args = buildCrapperArgs(config, "changed");

  expect(args).toContain("--changed");
  expect(args).toContain("--no-coverage");
  expect(args).not.toContain("src");
});

test("аргументы dryer всегда несут порог сходства", () => {
  const config = resolveQualityGateConfig({ repoRoot, env: {}, platform: "win32" });

  const args = buildDryerArgs(config, "baseline");

  expect(args).toContain("--threshold");
  expect(args[args.indexOf("--threshold") + 1]).toBe("0.8");
  expect(args).toEqual(expect.arrayContaining(["src", "shared-tests", "scripts"]));
});

test("отчёт crapper разбирается в функции и сложность", () => {
  const report = [
    "CRAP Report",
    "===========",
    "Languages: typescript",
    "",
    "Function                       Namespace                             CC    Cov%     CRAP",
    "----------------------------------------------------------------------------------------",
    "classifyInventory              config.test-architecture              51   N/A       N/A",
    "selectArchitectureNodes        config.test-architecture              34   N/A       N/A",
    "runSubprocess                  config.async-subprocess               30   N/A       N/A",
    ""
  ].join("\n");

  const parsed = parseCrapperReport(report, 15);

  expect(parsed.functions).toBe(3);
  expect(parsed.overLimit).toBe(3);
  expect(parsed.top[0]).toEqual({
    name: "config.test-architecture.classifyInventory",
    complexity: 51,
    coverage: null,
    crap: null
  });
});

test("отчёт crapper с покрытием разбирается в CRAP", () => {
  const report = [
    "CRAP Report",
    "===========",
    "Languages: typescript",
    "",
    "Function                       Namespace                             CC    Cov%     CRAP",
    "----------------------------------------------------------------------------------------",
    "resolveQualityGateConfig       quality.gates                         6   100.0%    6.0",
    "openPresentation               r7.macos.r7-application              70   0.5%      4893.0",
    ""
  ].join("\n");

  const parsed = parseCrapperReport(report, 15);

  expect(parsed.functions).toBe(2);
  // Сортировка отчёта — по убыванию сложности.
  expect(parsed.top[0]).toEqual({
    name: "r7.macos.r7-application.openPresentation",
    complexity: 70,
    coverage: 0.5,
    crap: 4893
  });
  expect(parsed.top[1]).toEqual({
    name: "quality.gates.resolveQualityGateConfig",
    complexity: 6,
    coverage: 100,
    crap: 6
  });
});

test("длинное имя функции не склеивается с соседней колонкой", () => {
  // crapper выравнивает колонки одиночным пробелом: длинное имя выходит за
  // ширину колонки и разделять отчёт по двум пробелам нельзя.
  const report = [
    "Function                                          Namespace                                   CC    Cov%     CRAP",
    "aVeryLongFunctionNameThatOverflowsTheColumnWidth  quality.gates.someVeryLongNamespaceValue    12   80.0%    12.3",
    "shortName                                        quality.gates                              4   100.0%   4.0",
    ""
  ].join("\n");

  const parsed = parseCrapperReport(report, 15);

  expect(parsed.functions).toBe(2);
  expect(parsed.top[0]).toEqual({
    name: "quality.gates.someVeryLongNamespaceValue.aVeryLongFunctionNameThatOverflowsTheColumnWidth",
    complexity: 12,
    coverage: 80,
    crap: 12.3
  });
  expect(parsed.overCrap).toBe(1);
});

test("покрытие собирается в каталог внутри репозитория, а не наружу", () => {
  const env = coverageEnv("C:\\repo\\charts-autotests");

  expect(env.NODE_V8_COVERAGE).toContain("coverage");
  expect(env.NODE_V8_COVERAGE).toContain("raw");
});

test("аргументы c8 собирают lcov по нужным каталогам", () => {
  const args = buildC8Args("C:\\repo\\charts-autotests", "D:\\tools\\ub");

  expect(args).toContain("--reporter=lcov");
  expect(args).toContain("--all");
  expect(args).toEqual(
    expect.arrayContaining([
      "src/**",
      "shared-tests/**",
      "scripts/**"
    ])
  );
  expect(args.join(" ")).toContain("coverage");
});

test("crapper в режиме покрытия читает готовый отчёт", () => {
  const config = resolveQualityGateConfig({ repoRoot, env: {}, platform: "win32" });

  const args = buildCrapperCoverageArgs(config, "baseline");

  expect(args).toContain("--use-existing-coverage");
  expect(args).not.toContain("--no-coverage");
  expect(args).toEqual(expect.arrayContaining(["src", "shared-tests", "scripts"]));
});

test("отчёт crapper без строк функций даёт нули, а не исключение", () => {
  const parsed = parseCrapperReport("CRAP Report\n===========\n", 15);

  expect(parsed.functions).toBe(0);
  expect(parsed.overLimit).toBe(0);
  expect(parsed.top).toEqual([]);
});

test("отчёт dryer разбирается в пары дублирования", () => {
  const report = [
    "DUPLICATE score=1.00",
    "  scripts/a.ts:57-66",
    "  scripts/b.ts:95-104",
    "",
    "DUPLICATE score=0.83",
    "  src/c.ts:10-20",
    "  src/d.ts:30-40",
    ""
  ].join("\n");

  const parsed = parseDryerReport(report);

  expect(parsed.candidates).toBe(2);
  expect(parsed.exactDuplicates).toBe(1);
  expect(parsed.top[0]).toEqual({
    score: 1,
    left: "scripts/a.ts:57-66",
    right: "scripts/b.ts:95-104"
  });
});

test("пустой отчёт dryer даёт нули", () => {
  const parsed = parseDryerReport("");

  expect(parsed.candidates).toBe(0);
  expect(parsed.exactDuplicates).toBe(0);
});
