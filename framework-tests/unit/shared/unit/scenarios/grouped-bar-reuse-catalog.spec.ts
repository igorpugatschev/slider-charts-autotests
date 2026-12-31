import { expect,test } from "@playwright/test";
import { BAR_ALGORITHM_RULES } from "../../../../../src/scenarios/bar/bar-algorithm-inventory.js";
import {
GROUPED_BAR_REUSE_ASSESSMENTS,
groupedBarFullCoverageSnapshot
} from "../../../../../src/scenarios/grouped-bar/grouped-bar-reuse-catalog.js";

export function register001() {
test("все исходные правила классифицированы для Гистограммы с группировкой", () => {
  expect(GROUPED_BAR_REUSE_ASSESSMENTS).toHaveLength(BAR_ALGORITHM_RULES.length);
  expect(new Set(GROUPED_BAR_REUSE_ASSESSMENTS.map(item => item.sourceRuleId)).size)
    .toBe(BAR_ALGORITHM_RULES.length);
});
}

export function register002() {
test("правила накопления, недостижимых масок и соединителя исключены явно", () => {
  expect(GROUPED_BAR_REUSE_ASSESSMENTS
    .filter(item => item.decision === "not-applicable")
    .map(item => item.sourceRuleId)).toEqual([
      "BAR-A020", "BAR-A021", "BAR-A022", "BAR-A023", "BAR-A030", "BAR-A032",
      "BAR-A033", "BAR-A034", "BAR-A035", "BAR-A040", "BAR-A041",
      "BAR-A060", "BAR-A092"
    ]);
});
}

export function register003() {
test("текущие волны не выдаются за полное покрытие groupedBar", () => {
  const snapshot = groupedBarFullCoverageSnapshot();
  expect(snapshot.inheritedRules).toBe(BAR_ALGORITHM_RULES.length);
  expect(snapshot.applicableInheritedRules).toBe(BAR_ALGORITHM_RULES.length - 13);
  expect(snapshot.specialRules).toBe(6);
  expect(snapshot.remainingObligations).toBeGreaterThan(0);
  expect(snapshot.automatedObligations).toBeLessThan(snapshot.totalObligations);
});
}

export function register004() {
test("сортировки и аннотации сопоставлены с отдельными groupedBar-oracle", () => {
  for (const id of ["BAR-A024", "BAR-A025", "BAR-A090", "BAR-A091"]) {
    const item = GROUPED_BAR_REUSE_ASSESSMENTS.find(candidate => candidate.sourceRuleId === id);
    expect(item).toMatchObject({ decision: "new-oracle" });
    expect(item?.automatedCriteria).toEqual(item?.requiredCriteria);
  }
});
}

export function register005() {
test("создание groupedBar проверяет направления, параметры, отмену и восстановление", () => {
  for (const id of ["BAR-A001", "BAR-A002", "BAR-A003", "BAR-A004"]) {
    const item = GROUPED_BAR_REUSE_ASSESSMENTS.find(candidate =>
      candidate.sourceRuleId === id
    );
    expect(item).toBeDefined();
    expect(item?.automatedCriteria).toEqual(item?.requiredCriteria);
  }
});
}

export function register006() {
test("структура листа groupedBar сохраняет смысл строк и столбцов", () => {
  for (const id of ["BAR-A013", "BAR-A014"]) {
    const item = GROUPED_BAR_REUSE_ASSESSMENTS.find(candidate =>
      candidate.sourceRuleId === id
    );
    expect(item).toBeDefined();
    expect(item?.automatedCriteria).toEqual(item?.requiredCriteria);
  }
});
}

export function register007() {
test("переходы данных groupedBar сохраняют независимость представления и скрытых данных", () => {
  for (const id of ["BAR-A015", "BAR-A016", "BAR-A017"]) {
    const item = GROUPED_BAR_REUSE_ASSESSMENTS.find(candidate =>
      candidate.sourceRuleId === id
    );
    expect(item).toBeDefined();
    expect(item?.automatedCriteria).toEqual(item?.requiredCriteria);
  }
});
}

export function register008() {
test("частичный выбор скругления groupedBar проверен геометрическим oracle", () => {
  const item = GROUPED_BAR_REUSE_ASSESSMENTS.find(candidate =>
    candidate.sourceRuleId === "BAR-A038"
  );
  expect(item?.automatedCriteria).toEqual(item?.requiredCriteria);
  expect(item?.knownFailureCriteria).toEqual([]);
});
}

export function register009() {
test("заливка groupedBar проверена по состояниям и устойчивым свойствам изображения", () => {
  for (const id of ["BAR-A050", "BAR-A051", "BAR-A052"]) {
    const item = GROUPED_BAR_REUSE_ASSESSMENTS.find(candidate =>
      candidate.sourceRuleId === id
    );
    expect(item).toMatchObject({ decision: "new-oracle" });
    expect(item?.automatedCriteria).toEqual(item?.requiredCriteria);
  }
});
}

export function register010() {
test("граница, тень и условные цвета groupedBar имеют проверки и доказанный результат", () => {
  for (const id of ["BAR-A053", "BAR-A054", "BAR-A055"]) {
    const item = GROUPED_BAR_REUSE_ASSESSMENTS.find(candidate =>
      candidate.sourceRuleId === id
    );
    expect(item).toMatchObject({ decision: "new-oracle" });
    expect(item?.automatedCriteria).toEqual(item?.requiredCriteria);
  }
  expect(GROUPED_BAR_REUSE_ASSESSMENTS.find(candidate =>
    candidate.sourceRuleId === "BAR-A055"
  )?.knownFailureCriteria).toEqual([
    "decision", "runtime", "persistence", "restart"
  ]);
});
}

export function register011() {
test("ширина и положение подписи проходят, составной формат сохраняет дефект", () => {
  for (const id of ["BAR-A056", "BAR-A062", "BAR-A063"]) {
    const item = GROUPED_BAR_REUSE_ASSESSMENTS.find(candidate =>
      candidate.sourceRuleId === id
    );
    expect(item).toMatchObject({ decision: "new-oracle" });
    expect(item?.automatedCriteria).toEqual(item?.requiredCriteria);
  }
  expect(GROUPED_BAR_REUSE_ASSESSMENTS.find(candidate =>
    candidate.sourceRuleId === "BAR-A062"
  )?.knownFailureCriteria).toEqual(["decision", "runtime", "persistence"]);
});
}

export function register012() {
test("границы подписей и внешняя легенда проходят, скрытие группы сохраняет дефект", () => {
  for (const id of ["BAR-A064", "BAR-A065"]) {
    const item = GROUPED_BAR_REUSE_ASSESSMENTS.find(candidate =>
      candidate.sourceRuleId === id
    );
    expect(item).toMatchObject({ decision: "new-oracle" });
    expect(item?.automatedCriteria).toEqual(item?.requiredCriteria);
  }
  const externalLegend = GROUPED_BAR_REUSE_ASSESSMENTS.find(candidate =>
    candidate.sourceRuleId === "BAR-A082"
  );
  expect(externalLegend).toMatchObject({ decision: "reuse-parameterized" });
  expect(externalLegend?.automatedCriteria)
    .toEqual(externalLegend?.requiredCriteria);
  expect(GROUPED_BAR_REUSE_ASSESSMENTS.find(candidate =>
    candidate.sourceRuleId === "BAR-A065"
  )?.knownFailureCriteria).toEqual(["decision", "runtime", "persistence"]);
});
}

export function register013() {
test("числовые подписи, легенда и таблица данных закрыты отдельным пользовательским oracle", () => {
  for (const id of ["BAR-A061", "BAR-A080", "BAR-A081", "BAR-A083"]) {
    const item = GROUPED_BAR_REUSE_ASSESSMENTS.find(candidate => candidate.sourceRuleId === id);
    expect(item).toBeDefined();
    expect(item?.automatedCriteria).toEqual(item?.requiredCriteria);
  }
  expect(GROUPED_BAR_REUSE_ASSESSMENTS.find(candidate =>
    candidate.sourceRuleId === "BAR-A061"
  )?.knownFailureCriteria).toEqual(["runtime", "persistence"]);
});
}

export function register014() {
test("шкалы groupedBar параметризованы с отдельным пользовательским ожидаемым результатом", () => {
  for (const id of ["BAR-A070", "BAR-A071", "BAR-A072", "BAR-A073", "BAR-A074"]) {
    const item = GROUPED_BAR_REUSE_ASSESSMENTS.find(candidate =>
      candidate.sourceRuleId === id
    );
    expect(item).toMatchObject({ decision: "reuse-parameterized" });
    expect(item?.automatedCriteria).toEqual(item?.requiredCriteria);
  }
});
}

export function register015() {
test("изменение и удаление аннотаций закрыты параметризованным пользовательским сценарием", () => {
  for (const id of ["BAR-A093", "BAR-A094"]) {
    const item = GROUPED_BAR_REUSE_ASSESSMENTS.find(candidate =>
      candidate.sourceRuleId === id
    );
    expect(item).toMatchObject({
      decision: "new-oracle",
      automatedCriteria: ["decision", "runtime", "persistence"],
      knownFailureCriteria: []
    });
  }
});
}

export function register016() {
test("три входных пути XLSX закрыты отдельными проверками Гистограммы с группировкой", () => {
  for (const id of ["BAR-A100", "BAR-A101", "BAR-A102"]) {
    const item = GROUPED_BAR_REUSE_ASSESSMENTS.find(candidate =>
      candidate.sourceRuleId === id
    );
    expect(item).toMatchObject({ decision: "new-oracle" });
    expect(item?.automatedCriteria).toEqual(item?.requiredCriteria);
    expect(item?.knownFailureCriteria).toEqual([]);
  }
});
}

export function register017() {
test("смена пути, восстановление источника и разрыв связи закрывают весь жизненный цикл XLSX", () => {
  for (const id of ["BAR-A103", "BAR-A104", "BAR-A105"]) {
    const item = GROUPED_BAR_REUSE_ASSESSMENTS.find(candidate =>
      candidate.sourceRuleId === id
    );
    expect(item).toMatchObject({ decision: "new-oracle" });
    expect(item?.automatedCriteria).toEqual(item?.requiredCriteria);
  }
});
}

export function register018() {
test("форматы и поддерживаемые формулы проверяются через компактный Excel-подобный лист", () => {
  for (const id of ["BAR-A106", "BAR-A108"]) {
    const item = GROUPED_BAR_REUSE_ASSESSMENTS.find(candidate =>
      candidate.sourceRuleId === id
    );
    expect(item).toMatchObject({ decision: "new-oracle" });
    expect(item?.automatedCriteria).toEqual(item?.requiredCriteria);
  }
});
}

export function register019() {
test("ручные и неподдерживаемые формулы groupedBar проверяются пользовательским oracle", () => {
  const manualFormula = GROUPED_BAR_REUSE_ASSESSMENTS.find(candidate =>
    candidate.sourceRuleId === "BAR-A107"
  );
  expect(manualFormula?.automatedCriteria).toEqual(manualFormula?.requiredCriteria);
  expect(manualFormula?.knownFailureCriteria).toEqual(["runtime", "persistence"]);

  for (const id of ["BAR-A109", "BAR-A110"]) {
    const item = GROUPED_BAR_REUSE_ASSESSMENTS.find(candidate => candidate.sourceRuleId === id);
    expect(item?.automatedCriteria).toEqual(item?.requiredCriteria);
    expect(item?.knownFailureCriteria).toEqual([]);
  }
});
}

export function register020() {
test("защита данных, подсказка и сохранение ошибочной формулы сохраняют известные отклонения", () => {
  const expectedFailures: Record<string, readonly string[]> = {
    "BAR-A111": ["runtime", "negative"],
    "BAR-A112": ["decision", "runtime"],
    "BAR-A113": ["persistence", "restart"]
  };
  for (const [id, failedCriteria] of Object.entries(expectedFailures)) {
    const item = GROUPED_BAR_REUSE_ASSESSMENTS.find(candidate => candidate.sourceRuleId === id);
    expect(item?.automatedCriteria).toEqual(item?.requiredCriteria);
    expect(item?.knownFailureCriteria).toEqual(failedCriteria);
  }
});
}
