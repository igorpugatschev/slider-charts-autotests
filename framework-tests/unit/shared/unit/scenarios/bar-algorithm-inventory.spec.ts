import { expect,test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import path from "node:path";
import {
BAR_ALGORITHM_RULES,
BAR_SOURCE_SCOPE,
BAR_TEST_CLAIMS,
buildBarAlgorithmInventoryV3
} from "../../../../../src/scenarios/bar/bar-algorithm-inventory.js";

export function register001() {
test("v3 задаёт закрытый Windows/R7/Гистограмма с накоплением scope", async () => {
  const inventory = await buildBarAlgorithmInventoryV3();
  expect(inventory.scope.chartType).toBe("stacked-bar");
  expect(inventory.scope.roles).toEqual(["FREE", "ENTERPRISE"]);
  expect(inventory.scope.excludedBacklog).toEqual([
    "другие типы диаграмм", "Microsoft PowerPoint", "macOS", "Бабочка"
  ]);
  expect(inventory.scope.completenessDefinition).toContain("source-derived");
});
}

export function register002() {
test("каждое правило атомарно трассируется к исходникам и oracle", () => {
  expect(BAR_ALGORITHM_RULES.length).toBeGreaterThan(70);
  expect(new Set(BAR_ALGORITHM_RULES.map(rule => rule.id)).size)
    .toBe(BAR_ALGORITHM_RULES.length);
  for (const rule of BAR_ALGORITHM_RULES) {
    expect(rule.behavior.length, rule.id).toBeGreaterThan(10);
    expect(rule.inputClasses.length, rule.id).toBeGreaterThan(0);
    expect(rule.expectedResult.length, rule.id).toBeGreaterThan(10);
    expect(rule.requiredCriteria.length, rule.id).toBeGreaterThan(0);
    expect(rule.requiredOracles.length, rule.id).toBeGreaterThan(0);
    expect(rule.sourceEvidence.length, rule.id).toBeGreaterThan(0);
  }
});
}

export function register003() {
test("весь заявленный source scope используется правилами", () => {
  const referenced = new Set(BAR_ALGORITHM_RULES.flatMap(rule =>
    rule.sourceEvidence.map(item => `${item.file}::${item.symbol}`)
  ));
  for (const item of BAR_SOURCE_SCOPE) {
    expect(referenced.has(`${item.file}::${item.symbol}`), item.id).toBe(true);
  }
});
}

export function register005() {
test("автоматический matcher проверяет test file и точный marker", async () => {
  const inventory = await buildBarAlgorithmInventoryV3();
  expect(inventory.testClaims).toHaveLength(BAR_TEST_CLAIMS.length);
  const inactive = inventory.testClaims.filter(claim => !claim.active);
  expect(inactive, inactive.map(claim => claim.missingReason).join("\n"))
    .toEqual([]);
});
}

export function register006() {
test("source-only правило без независимого oracle не считается covered", async () => {
  const inventory = await buildBarAlgorithmInventoryV3();
  for (const rule of inventory.rules.filter(item =>
    item.expectedBasis === "source-characterization" &&
    item.activeTestClaims.length === 0
  )) {
    expect(rule.status, rule.id).toBe("oracle-required");
  }
});
}

export function register007() {
test("успешный ретест открытой таблицы Р-7 закрывает decision/runtime/negative", async () => {
  const inventory = await buildBarAlgorithmInventoryV3();
  const openedWorkbook = inventory.rules.find(rule => rule.id === "BAR-A101");
  expect(openedWorkbook?.status).toBe("covered");
  expect(openedWorkbook?.coveredCriteria).toEqual([
    "decision", "runtime", "negative"
  ]);
});
}

export function register008() {
test("утверждённый ENTERPRISE visual review закрывает три visual rules", async () => {
  const inventory = await buildBarAlgorithmInventoryV3();
  for (const id of ["BAR-A064", "BAR-A140", "BAR-A141", "BAR-A142"]) {
    expect(inventory.rules.find(rule => rule.id === id)?.status, id)
      .toBe("covered");
  }
  for (const id of ["BAR-A143", "BAR-A144", "BAR-A145"]) {
    expect(inventory.rules.find(rule => rule.id === id)?.status, id)
      .toBe("covered");
  }
});
}

export function register009() {
test("authentic expiry закрыт runtime и restart evidence", async () => {
  const inventory = await buildBarAlgorithmInventoryV3();
  const expiry = inventory.rules.find(rule => rule.id === "BAR-A134");
  expect(BAR_TEST_CLAIMS).toEqual(expect.arrayContaining([
    expect.objectContaining({
      id: "license-expiry-runtime",
      verification: "verified"
    })
  ]));
  expect(expiry?.status).toBe("covered");
  for (const criterion of ["runtime", "restart"] as const) {
    expect(inventory.obligations.find(item =>
      item.id === `BAR-A134:${criterion}`
    )?.automationVerdict).toBe("PASS");
  }
});
}

export function register010() {
test("каждый criterion образует отдельное уникальное obligation", async () => {
  const inventory = await buildBarAlgorithmInventoryV3();
  const expected = inventory.rules.reduce(
    (total, rule) => total + rule.requiredCriteria.length, 0
  );
  expect(inventory.obligations).toHaveLength(expected);
  expect(new Set(inventory.obligations.map(item => item.id)).size).toBe(expected);
});
}

export function register011() {
test("известные дефекты не маскируются соседними PASS claims", async () => {
  const inventory = await buildBarAlgorithmInventoryV3();
  const expectedFailures = new Set([
    "BAR-A055:decision", "BAR-A055:runtime", "BAR-A055:persistence",
    "BAR-A055:restart",
    "BAR-A113:negative",
    "BAR-A113:persistence", "BAR-A113:restart", "BAR-A117:persistence",
    "BAR-A117:restart", "BAR-A116:runtime", "BAR-A042:persistence",
    "BAR-A042:migration", "BAR-A124:persistence", "BAR-A124:migration",
    "BAR-A146:decision", "BAR-A146:runtime", "BAR-A146:persistence",
    "BAR-A146:restart", "BAR-A146:visual", "BAR-A115:runtime",
    "BAR-A115:persistence", "BAR-A115:restart"
  ]);
  const actual = new Set(inventory.obligations
    .filter(item => item.productVerdict === "EXPECTED_FAILURE")
    .map(item => item.id));
  expect(actual).toEqual(expectedFailures);
  for (const id of ["BAR-A112:decision", "BAR-A112:runtime"]) {
    expect(inventory.obligations.find(item => item.id === id)?.productVerdict).toBe("NOT_RUN");
  }
  expect(inventory.coverageMetrics.expectedFailureCount)
    .toBe(expectedFailures.size);
  expect(inventory.coverageMetrics.productPassRate)
    .toBeLessThan(inventory.coverageMetrics.automationCoverage);
});
}

export function register012() {
test("изолированная активация закрывает persistence лицензии", async () => {
  const inventory = await buildBarAlgorithmInventoryV3();
  const rule = inventory.rules.find(item => item.id === "BAR-A135");
  expect(rule).toMatchObject({
    family: "license",
    status: "covered",
    requiredCriteria: ["runtime", "persistence", "restart", "role"]
  });
  expect(inventory.obligations.filter(item => item.ruleId === "BAR-A135")
    .every(item => item.productVerdict === "PASS")).toBe(true);
});
}

export function register013() {
test("невалидный ключ имеет изолированный FREE restart contract", async () => {
  const inventory = await buildBarAlgorithmInventoryV3();
  const rule = inventory.rules.find(item => item.id === "BAR-A136");
  expect(rule).toMatchObject({
    family: "license",
    status: "covered",
    requiredCriteria: [
      "decision", "runtime", "negative", "persistence", "restart", "role"
    ]
  });
  expect(inventory.obligations.filter(item => item.ruleId === "BAR-A136"))
    .toHaveLength(6);
});
}

export function register014() {
test("integer PASS не маскирует decimal persistence defect", async () => {
  const inventory = await buildBarAlgorithmInventoryV3();
  expect(inventory.rules.find(item => item.id === "BAR-A114")).toMatchObject({
    status: "covered",
    inputClasses: ["#,##0", "OLE reopen", "process restart"]
  });
  expect(inventory.rules.find(item => item.id === "BAR-A117")).toMatchObject({
    status: "blocked-by-bug",
    inputClasses: ["#,##0.00", "OLE reopen", "process restart"]
  });
});
}

export function register015() {
test("потеря raw percent оформлена независимым expected failure", async () => {
  const inventory = await buildBarAlgorithmInventoryV3();
  const obligations = inventory.obligations.filter(item =>
    item.ruleId === "BAR-A115"
  );
  expect(obligations).toHaveLength(3);
  expect(obligations.every(item =>
    item.productVerdict === "EXPECTED_FAILURE"
  )).toBe(true);
});
}

export function register016() {
test("color hash выделен как самостоятельный known failure", async () => {
  const inventory = await buildBarAlgorithmInventoryV3();
  expect(inventory.rules.find(item => item.id === "BAR-A102")?.status)
    .toBe("covered");
  const colorHash = inventory.obligations.filter(item =>
    item.ruleId === "BAR-A116"
  );
  expect(colorHash).toHaveLength(4);
  expect(Object.fromEntries(colorHash.map(item => [
    item.criterion, item.productVerdict
  ]))).toEqual({
    decision: "PASS",
    runtime: "EXPECTED_FAILURE",
    persistence: "PASS",
    restart: "PASS"
  });
});
}

export function register017() {
test("миграция скругления разделяет runtime PASS и durable expected failure", async () => {
  const inventory = await buildBarAlgorithmInventoryV3();
  for (const id of [
    "BAR-A042:persistence", "BAR-A042:migration",
    "BAR-A124:persistence", "BAR-A124:migration"
  ]) {
    expect(inventory.obligations.find(item => item.id === id)?.productVerdict)
      .toBe("EXPECTED_FAILURE");
  }
  for (const id of [
    "BAR-A042:runtime", "BAR-A042:visual",
    "BAR-A124:runtime", "BAR-A124:visual"
  ]) {
    expect(inventory.obligations.find(item => item.id === id)?.productVerdict)
      .toBe("PASS");
  }
});
}

export function register018() {
test("committed JSON синхронен с исполняемой v3 моделью", async () => {
  const committed = JSON.parse(await readFile(
    path.resolve("docs/qa/bar-algorithm-inventory-v3.json"), "utf8"
  ));
  expect(committed).toEqual(await buildBarAlgorithmInventoryV3());
});
}
