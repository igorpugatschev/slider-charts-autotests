import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { qualifyMacCategoryFormulaSlots } from "../../../../../src/r7/macos/persistence-model.js";

const fixture = () => ({ dataLabels: ["Цель", "Результат"], datasets: [{ values: [8, 20] }],
  contexts: { formulas: { categoryLabels: [] as unknown[], datasetLabels: [] as unknown[], data: [["=10+5-7", "=СУММ(10,5;9,5)"]] } } });

test("Mac: только пустые formula-label slots допускают явные null с точной размерностью", () => {
  const before = fixture(), after = fixture();
  after.contexts.formulas.categoryLabels = [null, null];
  expect(qualifyMacCategoryFormulaSlots(before, after)).toEqual(after);
  expect(before.contexts.formulas.categoryLabels).toEqual([]);
});

test("Mac: непустое выражение нельзя заменить пустыми slots", () => {
  const before = fixture(), after = fixture();
  before.contexts.formulas.categoryLabels = ["=B2", null];
  after.contexts.formulas.categoryLabels = [null, null];
  expect(qualifyMacCategoryFormulaSlots(before, after)).not.toEqual(after);
});

for (const slots of [[null], [null, null, null], [null, "=B2"], [null, 0], [null, undefined]]) {
  test(`Mac: не квалифицировать неверные slots ${JSON.stringify(slots)}`, () => {
    const before = fixture(), after = fixture();
    after.contexts.formulas.categoryLabels = slots;
    expect(qualifyMacCategoryFormulaSlots(before, after)).not.toEqual(after);
  });
}

for (const change of ["label", "value", "formula", "dataset-label-slots", "unrelated"] as const) {
  test(`Mac: квалификация не скрывает изменение ${change}`, () => {
    const before = { ...fixture(), unrelated: [] as unknown[] }, after = structuredClone(before);
    after.contexts.formulas.categoryLabels = [null, null];
    if (change === "label") after.dataLabels[0] = "Потерянная подпись";
    if (change === "value") after.datasets[0]!.values[0] = 9;
    if (change === "formula") after.contexts.formulas.data[0]![0] = "=9";
    if (change === "dataset-label-slots") after.contexts.formulas.datasetLabels = [null];
    if (change === "unrelated") after.unrelated = [null];
    expect(qualifyMacCategoryFormulaSlots(before, after)).not.toEqual(after);
  });
}

test("Mac: отсутствующие структуры и пустые dimensions остаются точными", () => {
  for (const value of [null, 7, [], {}, { contexts: {} }, { dataLabels: [], contexts: { formulas: { categoryLabels: [] } } }])
    expect(qualifyMacCategoryFormulaSlots(value, {})).toEqual(value);
});

// Ограниченный воспроизводимый пилот; не доказательство native save/reopen.
function generatedModel(seed: number, size: number) {
  let state = seed;
  const next = () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state; };
  return {
    dataLabels: Array.from({ length: size }, (_, index) => `Категория ${index}: ${next()}`),
    datasets: [{ values: Array.from({ length: size }, () => (next() % 20001 - 10000) / 100) }],
    contexts: { formulas: {
      categoryLabels: [] as unknown[], datasetLabels: [],
      data: [Array.from({ length: size }, (_, index) => `=${index + 1}+0,25`)],
    } },
    dataLinks: [{ sheet: "Данные", range: `A1:B${size + 1}`, isPivotTable: true }],
  };
}

for (const seed of [1, 21196, 28670]) {
  test(`Mac: квалификация сохраняет входы и идемпотентна, seed=${seed}`, () => {
    for (const size of [1, 2, 7, 32]) {
      const before = generatedModel(seed, size);
      const after = structuredClone(before);
      after.contexts.formulas.categoryLabels = Array(size).fill(null);
      const inputs = structuredClone({ before, after });
      const expected = inputs.after;
      const projected = qualifyMacCategoryFormulaSlots(before, after);
      expect(projected, `seed=${seed}, size=${size}`).toEqual(expected);
      expect(qualifyMacCategoryFormulaSlots(projected, after)).toEqual(expected);
      expect({ before, after }).toEqual(inputs);
      expect(projected).not.toBe(before);
    }
  });
}

const corruptions = {
  "потеря значения": (model: ReturnType<typeof generatedModel>) => { model.datasets[0]!.values.pop(); },
  "изменение формулы": (model: ReturnType<typeof generatedModel>) => { model.contexts.formulas.data[0]![0] = "=0"; },
  "потеря связи": (model: ReturnType<typeof generatedModel>) => { model.dataLinks = []; },
  "изменение диапазона": (model: ReturnType<typeof generatedModel>) => { model.dataLinks[0]!.range = "A1:B1"; },
};

for (const [name, corrupt] of Object.entries(corruptions)) {
  test(`Mac: допустимые null slots не маскируют повреждение — ${name}`, () => {
    for (const size of [1, 2, 7, 32]) {
      const before = generatedModel(28670, size);
      const after = structuredClone(before);
      after.contexts.formulas.categoryLabels = Array(size).fill(null);
      const intact = structuredClone(after);
      corrupt(after);
      const projected = qualifyMacCategoryFormulaSlots(before, after);
      expect(projected, `seed=28670, size=${size}`).toEqual(intact);
      expect(projected, `seed=28670, size=${size}`).not.toEqual(after);
    }
  });
}

test("Mac: табличный эталон из data не меняется и не принимает потерю ячейки", async () => {
  const before = JSON.parse(await readFile(path.resolve("data/common/migration/table-prototype.json"), "utf8"));
  const original = structuredClone(before);
  const after = structuredClone(before);
  after.data.values[1].pop();
  expect(qualifyMacCategoryFormulaSlots(before, after)).toEqual(original);
  expect(qualifyMacCategoryFormulaSlots(before, after)).not.toEqual(after);
  expect(before).toEqual(original);
  expect(original.data.values.map((row: { value: { v: string } }[]) => row.map(cell => cell.value.v)))
    .toEqual([["A", "B", "C"], ["11", "22", "33"]]);
});
