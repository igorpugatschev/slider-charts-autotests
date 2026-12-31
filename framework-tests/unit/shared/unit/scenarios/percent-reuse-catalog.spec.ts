import { expect,test } from "@playwright/test";
import { BAR_ALGORITHM_RULES } from "../../../../../src/scenarios/bar/bar-algorithm-inventory.js";
import {
PERCENT_REUSE_ASSESSMENTS,
percentSourceDerivedSnapshot
} from "../../../../../src/scenarios/percent/percent-reuse-catalog.js";

export function register001() {
test("каждое правило Гистограммы с накоплением классифицировано для процентной диаграммы", () => {
  expect(PERCENT_REUSE_ASSESSMENTS).toHaveLength(BAR_ALGORITHM_RULES.length);
  expect(new Set(PERCENT_REUSE_ASSESSMENTS.map(item => item.sourceRuleId)).size)
    .toBe(BAR_ALGORITHM_RULES.length);
  expect(PERCENT_REUSE_ASSESSMENTS.filter(item => item.decision === "unknown"))
    .toEqual([]);
});
}

export function register002() {
test("None, Element и Edge исключены как недостижимые цели скругления", () => {
  expect(PERCENT_REUSE_ASSESSMENTS.filter(item => item.decision === "not-applicable")
    .map(item => item.sourceRuleId)).toEqual(["BAR-A030", "BAR-A031", "BAR-A033"]);
});
}

export function register003() {
test("перенос не объявляется покрытием до проверки отдельного ожидаемого результата", () => {
  const snapshot = percentSourceDerivedSnapshot();
  expect(snapshot.inheritedRules).toBe(BAR_ALGORITHM_RULES.length);
  expect(snapshot.applicableInheritedRules).toBe(BAR_ALGORITHM_RULES.length - 3);
  expect(snapshot.totalObligations).toBeGreaterThan(snapshot.automatedObligations);
  expect(snapshot.automatedObligations).toBe(278);
  expect(snapshot.unknownRules).toBe(0);
});
}

export function register004() {
test("покрыты только правила с отдельным ожидаемым результатом процентной диаграммы", () => {
  expect(PERCENT_REUSE_ASSESSMENTS.find(item => item.sourceRuleId === "BAR-A001"))
    .toMatchObject({
      decision: "reuse-parameterized",
      requiredCriteria: ["decision", "runtime", "persistence"],
      automatedCriteria: ["decision", "runtime", "persistence"]
    });
  expect(PERCENT_REUSE_ASSESSMENTS.filter(item => item.automatedCriteria.length > 0)
    .map(item => item.sourceRuleId)).toEqual([
      "BAR-A001", "BAR-A002", "BAR-A003", "BAR-A004", "BAR-A010", "BAR-A011",
      "BAR-A013", "BAR-A014", "BAR-A015", "BAR-A016", "BAR-A017", "BAR-A020",
      "BAR-A021", "BAR-A022", "BAR-A023", "BAR-A024", "BAR-A025",
      "BAR-A032", "BAR-A034", "BAR-A035", "BAR-A036", "BAR-A037", "BAR-A038",
      "BAR-A039", "BAR-A040", "BAR-A041", "BAR-A050", "BAR-A051", "BAR-A052",
      "BAR-A053", "BAR-A054", "BAR-A055", "BAR-A056", "BAR-A060",
      "BAR-A061", "BAR-A062", "BAR-A063", "BAR-A064", "BAR-A065",
      "BAR-A070", "BAR-A071", "BAR-A072", "BAR-A073", "BAR-A074",
      "BAR-A080", "BAR-A081", "BAR-A082", "BAR-A083", "BAR-A090",
      "BAR-A091", "BAR-A092", "BAR-A093", "BAR-A094", "BAR-A100",
      "BAR-A101", "BAR-A102", "BAR-A103", "BAR-A104", "BAR-A105", "BAR-A106",
      "BAR-A107", "BAR-A108", "BAR-A109", "BAR-A110", "BAR-A111", "BAR-A112",
      "BAR-A113", "BAR-A114", "BAR-A115", "BAR-A116", "BAR-A117",
      "BAR-A120", "BAR-A121", "BAR-A122", "BAR-A123", "BAR-A130", "BAR-A136",
      "BAR-A140", "BAR-A141", "BAR-A142",
      "BAR-A146"
    ]);
});
}

export function register005() {
test("BAR-A103 проверяет смену пути и сохраняет дефект persistence", () => {
  expect(PERCENT_REUSE_ASSESSMENTS.find(item => item.sourceRuleId === "BAR-A103"))
    .toMatchObject({
      automatedCriteria: ["decision", "runtime", "persistence", "negative"],
      knownFailureCriteria: ["persistence"]
    });
});
}

export function register006() {
test("BAR-A104 повторно использует проверенный lifecycle ошибок XLSX", () => {
  expect(PERCENT_REUSE_ASSESSMENTS.find(item => item.sourceRuleId === "BAR-A104"))
    .toMatchObject({
      automatedCriteria: [
        "decision", "runtime", "negative", "persistence", "restart"
      ],
      knownFailureCriteria: []
    });
});
}

export function register007() {
test("BAR-A105 проверяет разрыв и восстановление связи", () => {
  expect(PERCENT_REUSE_ASSESSMENTS.find(item => item.sourceRuleId === "BAR-A105"))
    .toMatchObject({
      automatedCriteria: ["decision", "runtime", "persistence"],
      knownFailureCriteria: ["persistence"]
    });
});
}

export function register008() {
test("BAR-A106 проверяет полную матрицу форматов и дефект restart", () => {
  expect(PERCENT_REUSE_ASSESSMENTS.find(item => item.sourceRuleId === "BAR-A106"))
    .toMatchObject({
      automatedCriteria: [
        "decision", "runtime", "persistence", "restart", "negative"
      ],
      knownFailureCriteria: ["restart"]
    });
});
}

export function register009() {
test("BAR-A107 разделяет вычисление, строку формул и видимую ячейку", () => {
  expect(PERCENT_REUSE_ASSESSMENTS.find(item => item.sourceRuleId === "BAR-A107"))
    .toMatchObject({
      automatedCriteria: ["decision", "runtime", "persistence"],
      knownFailureCriteria: ["runtime", "persistence"]
    });
});
}

export function register010() {
test("BAR-A108 проверяет сохранение поддерживаемых формул из XLSX", () => {
  expect(PERCENT_REUSE_ASSESSMENTS.find(item => item.sourceRuleId === "BAR-A108"))
    .toMatchObject({
      automatedCriteria: ["decision", "runtime", "persistence"],
      knownFailureCriteria: ["runtime", "persistence"]
    });
});
}

export function register011() {
test("BAR-A109 проверяет замену неподдерживаемой формулы числом", () => {
  expect(PERCENT_REUSE_ASSESSMENTS.find(item => item.sourceRuleId === "BAR-A109"))
    .toMatchObject({
      automatedCriteria: ["decision", "runtime", "negative", "persistence"],
      knownFailureCriteria: []
    });
});
}

export function register012() {
test("ручные неизвестные формулы и подсказка проверены независимо", () => {
  expect(PERCENT_REUSE_ASSESSMENTS.find(item => item.sourceRuleId === "BAR-A110"))
    .toMatchObject({
      automatedCriteria: ["decision", "runtime", "negative"],
      knownFailureCriteria: []
    });
  expect(PERCENT_REUSE_ASSESSMENTS.find(item => item.sourceRuleId === "BAR-A112"))
    .toMatchObject({
      automatedCriteria: ["decision", "runtime"],
      knownFailureCriteria: ["runtime"]
    });
  expect(PERCENT_REUSE_ASSESSMENTS.find(item => item.sourceRuleId === "BAR-A113"))
    .toMatchObject({
      automatedCriteria: ["negative", "persistence", "restart"],
      knownFailureCriteria: ["persistence", "restart"]
    });
});
}

export function register013() {
test("BAR-A111 проверяет сохранение данных и восстановление после пустого диапазона", () => {
  expect(PERCENT_REUSE_ASSESSMENTS.find(item => item.sourceRuleId === "BAR-A111"))
    .toMatchObject({
      automatedCriteria: ["runtime", "negative"],
      knownFailureCriteria: ["runtime"]
    });
});
}

export function register014() {
test("точечные правила форматов и точности подтверждены полной XLSX-матрицей", () => {
  for (const ruleId of ["BAR-A114", "BAR-A117"] as const) {
    expect(PERCENT_REUSE_ASSESSMENTS.find(item => item.sourceRuleId === ruleId))
      .toMatchObject({
        automatedCriteria: ["persistence", "restart"],
        knownFailureCriteria: ["restart"]
      });
  }
  expect(PERCENT_REUSE_ASSESSMENTS.find(item => item.sourceRuleId === "BAR-A115"))
    .toMatchObject({
      automatedCriteria: ["runtime", "persistence", "restart"],
      knownFailureCriteria: ["runtime", "persistence", "restart"]
    });
});
}

export function register015() {
test("BAR-A116 различает изменения цвета и значения XLSX", () => {
  expect(PERCENT_REUSE_ASSESSMENTS.find(item => item.sourceRuleId === "BAR-A116"))
    .toMatchObject({
      automatedCriteria: ["decision", "runtime", "persistence", "restart"],
      knownFailureCriteria: ["runtime"]
    });
});
}

export function register016() {
test("сохранение и отказ от изменения проверены по OLE-модели", () => {
  expect(PERCENT_REUSE_ASSESSMENTS.find(item => item.sourceRuleId === "BAR-A120"))
    .toMatchObject({
      automatedCriteria: ["decision", "runtime", "persistence"],
      knownFailureCriteria: []
    });
  expect(PERCENT_REUSE_ASSESSMENTS.find(item => item.sourceRuleId === "BAR-A121"))
    .toMatchObject({
      automatedCriteria: ["runtime", "negative", "persistence"],
      knownFailureCriteria: []
    });
});
}

export function register017() {
test("BAR-A122 проверяет отмену и повтор на процентной диаграмме", () => {
  expect(PERCENT_REUSE_ASSESSMENTS.find(item => item.sourceRuleId === "BAR-A122"))
    .toMatchObject({
      decision: "reuse-parameterized",
      automatedCriteria: ["decision", "runtime", "persistence"],
      knownFailureCriteria: []
    });
});
}

export function register018() {
test("BAR-A123 проверяет потерю несохранённого изменения после аварии", () => {
  expect(PERCENT_REUSE_ASSESSMENTS.find(item => item.sourceRuleId === "BAR-A123"))
    .toMatchObject({
      decision: "reuse-parameterized",
      automatedCriteria: ["runtime", "restart", "negative", "persistence"],
      knownFailureCriteria: []
    });
});
}

export function register019() {
test("BAR-A146 сохраняет ожидаемое падение перерисовки результата формулы", () => {
  expect(PERCENT_REUSE_ASSESSMENTS.find(item => item.sourceRuleId === "BAR-A146"))
    .toMatchObject({
      decision: "new-oracle",
      automatedCriteria: [
        "decision", "runtime", "persistence", "restart", "visual"
      ],
      knownFailureCriteria: [
        "decision", "runtime", "persistence", "restart", "visual"
      ]
    });
});
}

export function register020() {
test("BAR-A130 подтверждает водяной знак в пользовательском экспорте", () => {
  expect(PERCENT_REUSE_ASSESSMENTS.find(item => item.sourceRuleId === "BAR-A130"))
    .toMatchObject({
      decision: "reuse-parameterized",
      requiredCriteria: ["runtime", "role", "visual", "persistence"],
      automatedCriteria: ["runtime", "role", "visual", "persistence"],
      knownFailureCriteria: []
    });
});
}

export function register021() {
test("BAR-A136 сохраняет FREE после отклонения ключа и нового процесса", () => {
  expect(PERCENT_REUSE_ASSESSMENTS.find(item => item.sourceRuleId === "BAR-A136"))
    .toMatchObject({
      decision: "reuse-parameterized",
      requiredCriteria: [
        "decision", "runtime", "negative", "persistence", "restart", "role"
      ],
      automatedCriteria: [
        "decision", "runtime", "negative", "persistence", "restart", "role"
      ],
      knownFailureCriteria: []
    });
});
}

export function register022() {
test("FREE-визуальные правила подтверждены отдельными эталонами процентной диаграммы", () => {
  const byId = (id: string) => PERCENT_REUSE_ASSESSMENTS.find(
    item => item.sourceRuleId === id
  );
  expect(byId("BAR-A140")?.automatedCriteria)
    .toEqual(["runtime", "visual", "restart"]);
  expect(byId("BAR-A141")?.automatedCriteria)
    .toEqual(["runtime", "visual", "negative", "restart"]);
  expect(byId("BAR-A142")?.automatedCriteria)
    .toEqual(["runtime", "visual", "restart"]);
});
}

export function register023() {
test("BAR-A060 сопоставлен с видимыми процентными и итоговыми подписями", () => {
  expect(PERCENT_REUSE_ASSESSMENTS.find(item => item.sourceRuleId === "BAR-A060"))
    .toMatchObject({
      automatedCriteria: ["decision", "runtime", "persistence"],
      knownFailureCriteria: []
    });
});
}

export function register024() {
test("BAR-A061 сохраняет ожидаемое падение границы округления", () => {
  expect(PERCENT_REUSE_ASSESSMENTS.find(item => item.sourceRuleId === "BAR-A061"))
    .toMatchObject({
      automatedCriteria: ["decision", "runtime", "persistence"],
      knownFailureCriteria: ["decision", "runtime", "persistence"]
    });
});
}

export function register025() {
test("BAR-A062 проверяет видимый составной текст после перезапуска", () => {
  expect(PERCENT_REUSE_ASSESSMENTS.find(item => item.sourceRuleId === "BAR-A062"))
    .toMatchObject({
      automatedCriteria: ["decision", "runtime", "persistence"],
      knownFailureCriteria: []
    });
});
}

export function register026() {
test("BAR-A063 и BAR-A065 проверяют сброс и восстановление групп подписей", () => {
  for (const ruleId of ["BAR-A063", "BAR-A065"]) {
    expect(PERCENT_REUSE_ASSESSMENTS.find(item => item.sourceRuleId === ruleId))
      .toMatchObject({
        automatedCriteria: ["decision", "runtime", "persistence"],
        knownFailureCriteria: []
      });
  }
});
}

export function register027() {
test("BAR-A064 проверяет границы и отсутствие наложений подписей", () => {
  expect(PERCENT_REUSE_ASSESSMENTS.find(item => item.sourceRuleId === "BAR-A064"))
    .toMatchObject({
      automatedCriteria: ["runtime", "visual", "negative"],
      knownFailureCriteria: []
    });
});
}

export function register028() {
test("BAR-A070 проверяет видимость и противоположное положение шкал", () => {
  expect(PERCENT_REUSE_ASSESSMENTS.find(item => item.sourceRuleId === "BAR-A070"))
    .toMatchObject({
      automatedCriteria: ["decision", "runtime", "persistence"],
      knownFailureCriteria: []
    });
});
}

export function register029() {
test("BAR-A071 проверяет ручной диапазон, шаг и возврат в auto", () => {
  expect(PERCENT_REUSE_ASSESSMENTS.find(item => item.sourceRuleId === "BAR-A071"))
    .toMatchObject({
      automatedCriteria: ["decision", "runtime", "persistence"],
      knownFailureCriteria: []
    });
});
}

export function register030() {
test("BAR-A072 проверяет перенос, поворот и ручной шаг подписей шкалы", () => {
  expect(PERCENT_REUSE_ASSESSMENTS.find(item => item.sourceRuleId === "BAR-A072"))
    .toMatchObject({
      automatedCriteria: ["decision", "runtime", "visual"],
      knownFailureCriteria: []
    });
});
}

export function register031() {
test("BAR-A073 проверяет независимые сетки и сохранение", () => {
  expect(PERCENT_REUSE_ASSESSMENTS.find(item => item.sourceRuleId === "BAR-A073"))
    .toMatchObject({
      automatedCriteria: ["decision", "runtime", "persistence"],
      knownFailureCriteria: []
    });
});
}

export function register032() {
test("процент и режим выбора столбцов подтверждены геометрическим oracle", () => {
  for (const ruleId of ["BAR-A036", "BAR-A037", "BAR-A038"]) {
    expect(PERCENT_REUSE_ASSESSMENTS.find(item => item.sourceRuleId === ruleId))
      .toMatchObject({
        decision: "reuse-parameterized",
        requiredCriteria: ["decision", "runtime", "persistence"],
        automatedCriteria: ["decision", "runtime", "persistence"]
      });
  }
});
}

export function register033() {
test("скругление после сохранения проверяется геометрическим oracle без ложного дефекта", () => {
  for (const ruleId of ["BAR-A038", "BAR-A039"]) {
    expect(PERCENT_REUSE_ASSESSMENTS.find(item => item.sourceRuleId === ruleId))
      .toMatchObject({ knownFailureCriteria: [] });
  }
});
}

export function register034() {
test("BAR-A010 отдельно проверяет положительные, нулевые и отрицательные значения", () => {
  expect(PERCENT_REUSE_ASSESSMENTS.find(item => item.sourceRuleId === "BAR-A010"))
    .toMatchObject({
      decision: "new-oracle",
      requiredCriteria: ["decision", "runtime", "persistence"],
      automatedCriteria: ["decision", "runtime", "persistence"]
    });
});
}

export function register035() {
test("BAR-A011 отдельно проверяет пустые и нечисловые ячейки", () => {
  expect(PERCENT_REUSE_ASSESSMENTS.find(item => item.sourceRuleId === "BAR-A011"))
    .toMatchObject({
      decision: "new-oracle",
      requiredCriteria: ["decision", "runtime", "negative"],
      automatedCriteria: ["decision", "runtime", "negative"]
    });
});
}

export function register036() {
test("BAR-A013 учитывает, что в обычной раскладке строка добавляет серию", () => {
  expect(PERCENT_REUSE_ASSESSMENTS.find(item => item.sourceRuleId === "BAR-A013"))
    .toMatchObject({
      decision: "new-oracle",
      requiredCriteria: ["decision", "runtime", "persistence"],
      automatedCriteria: ["decision", "runtime", "persistence"]
    });
});
}

export function register037() {
test("BAR-A014 учитывает, что в обычной раскладке столбец добавляет категорию", () => {
  expect(PERCENT_REUSE_ASSESSMENTS.find(item => item.sourceRuleId === "BAR-A014"))
    .toMatchObject({
      decision: "new-oracle",
      requiredCriteria: ["decision", "runtime", "persistence"],
      automatedCriteria: ["decision", "runtime", "persistence"]
    });
});
}

export function register038() {
test("BAR-A015 разделяет разворот таблицы и разворот диаграммы", () => {
  expect(PERCENT_REUSE_ASSESSMENTS.find(item => item.sourceRuleId === "BAR-A015"))
    .toMatchObject({
      decision: "new-oracle",
      requiredCriteria: ["decision", "runtime", "persistence"],
      automatedCriteria: ["decision", "runtime", "persistence"]
    });
});
}

export function register039() {
test("BAR-A016 проверяет включение и обратное отключение строки 100%=", () => {
  expect(PERCENT_REUSE_ASSESSMENTS.find(item => item.sourceRuleId === "BAR-A016"))
    .toMatchObject({
      decision: "new-oracle",
      requiredCriteria: ["decision", "runtime", "persistence"],
      automatedCriteria: ["decision", "runtime", "persistence"]
    });
});
}

export function register040() {
test("BAR-A017 проверяет исключение скрытых серий и категорий", () => {
  expect(PERCENT_REUSE_ASSESSMENTS.find(item => item.sourceRuleId === "BAR-A017"))
    .toMatchObject({
      decision: "new-oracle",
      requiredCriteria: ["decision", "runtime", "persistence"],
      automatedCriteria: ["decision", "runtime", "persistence"]
    });
});
}

export function register041() {
test("BAR-A020 проверяет непрерывный порядок частей накопленного столбца", () => {
  expect(PERCENT_REUSE_ASSESSMENTS.find(item => item.sourceRuleId === "BAR-A020"))
    .toMatchObject({
      decision: "new-oracle",
      requiredCriteria: ["decision", "runtime", "persistence"],
      automatedCriteria: ["decision", "runtime", "persistence"]
    });
});
}

export function register042() {
test("BAR-A021 сохраняет пользовательский порядок внутри знаковых групп", () => {
  expect(PERCENT_REUSE_ASSESSMENTS.find(item => item.sourceRuleId === "BAR-A021"))
    .toMatchObject({
      decision: "new-oracle",
      requiredCriteria: ["decision", "runtime", "persistence"],
      automatedCriteria: ["decision", "runtime", "persistence"]
    });
});
}

export function register043() {
test("BAR-A022 не выдаёт служебную геометрию за пользовательский ряд", () => {
  expect(PERCENT_REUSE_ASSESSMENTS.find(item => item.sourceRuleId === "BAR-A022"))
    .toMatchObject({
      decision: "new-oracle",
      requiredCriteria: ["decision", "runtime"],
      automatedCriteria: ["decision", "runtime"]
    });
});
}

export function register044() {
test("BAR-A023 проверяет ручные границы процентной шкалы", () => {
  expect(PERCENT_REUSE_ASSESSMENTS.find(item => item.sourceRuleId === "BAR-A023"))
    .toMatchObject({
      decision: "new-oracle",
      requiredCriteria: ["decision", "runtime", "persistence"],
      automatedCriteria: ["decision", "runtime", "persistence"]
    });
});
}

export function register045() {
test("BAR-A024 проверяет сортировку без потери связи с исходными ячейками", () => {
  expect(PERCENT_REUSE_ASSESSMENTS.find(item => item.sourceRuleId === "BAR-A024"))
    .toMatchObject({
      requiredCriteria: ["decision", "runtime", "persistence"],
      automatedCriteria: ["decision", "runtime", "persistence"]
    });
});
}

export function register046() {
test("BAR-A025 проверяет сортировку категорий без перестановки исходного листа", () => {
  expect(PERCENT_REUSE_ASSESSMENTS.find(item => item.sourceRuleId === "BAR-A025"))
    .toMatchObject({
      requiredCriteria: ["decision", "runtime", "persistence"],
      automatedCriteria: ["decision", "runtime", "persistence"]
    });
});
}

export function register047() {
for (const ruleId of ["BAR-A032", "BAR-A034", "BAR-A035"] as const) {
  test(`${ruleId} проверяет маску Stack в разных направлениях`, () => {
    expect(PERCENT_REUSE_ASSESSMENTS.find(item => item.sourceRuleId === ruleId))
      .toMatchObject({
        requiredCriteria: ["decision", "runtime", "persistence"],
        automatedCriteria: ["decision", "runtime", "persistence"]
      });
  });
}
}

export function register048() {
test("BAR-A004 проверяет восстановление флажков в повторно открытом окне", () => {
  expect(PERCENT_REUSE_ASSESSMENTS.find(item => item.sourceRuleId === "BAR-A004"))
    .toMatchObject({
      decision: "reuse-parameterized",
      requiredCriteria: ["runtime", "persistence"],
      automatedCriteria: ["runtime", "persistence"]
    });
});
}

export function register049() {
test("BAR-A003 подтверждает штатную отмену без объекта диаграммы", () => {
  expect(PERCENT_REUSE_ASSESSMENTS.find(item => item.sourceRuleId === "BAR-A003"))
    .toMatchObject({
      decision: "reuse-unchanged",
      requiredCriteria: ["runtime", "negative"],
      automatedCriteria: ["runtime", "negative"]
    });
});
}

export function register050() {
test("BAR-A002 учитывает применение и сохранение всех флажков создания", () => {
  expect(PERCENT_REUSE_ASSESSMENTS.find(item => item.sourceRuleId === "BAR-A002"))
    .toMatchObject({
      decision: "reuse-parameterized",
      requiredCriteria: ["decision", "runtime", "persistence"],
      automatedCriteria: ["decision", "runtime", "persistence"]
    });
});
}

export function register051() {
for (const [ruleId, criteria] of [
  ["BAR-A050", ["decision", "runtime", "persistence"]],
  ["BAR-A051", ["decision", "runtime", "visual"]],
  ["BAR-A052", ["decision", "runtime", "visual"]]
] as const) {
  test(`${ruleId} подтверждён на процентной диаграмме`, () => {
    expect(PERCENT_REUSE_ASSESSMENTS.find(item => item.sourceRuleId === ruleId))
      .toMatchObject({ automatedCriteria: criteria });
  });
}
}

export function register052() {
for (const ruleId of ["BAR-A053", "BAR-A054", "BAR-A056"] as const) {
  test(`${ruleId} сохраняет оформление после нового запуска Р-7`, () => {
    expect(PERCENT_REUSE_ASSESSMENTS.find(item => item.sourceRuleId === ruleId))
      .toMatchObject({
        automatedCriteria: ["decision", "runtime", "persistence"]
      });
  });
}
}

export function register053() {
test("BAR-A055 сохраняет ожидаемое падение трёх классов условных цветов", () => {
  expect(PERCENT_REUSE_ASSESSMENTS.find(item => item.sourceRuleId === "BAR-A055"))
    .toMatchObject({
      automatedCriteria: ["decision", "runtime", "persistence", "restart"],
      knownFailureCriteria: ["decision", "runtime", "persistence", "restart"]
    });
});
}
