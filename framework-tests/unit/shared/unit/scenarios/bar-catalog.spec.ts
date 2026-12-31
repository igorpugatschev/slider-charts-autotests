import { expect, test } from "@playwright/test";

import {
  BAR_R7_EXCLUDED_FEATURES,
  BAR_SCENARIOS
} from "../../../../../src/scenarios/bar/bar-catalog.js";

test("каждый bar scenario имеет уникальный id и выполняется в двух ролях", () => {
  expect(new Set(BAR_SCENARIOS.map(scenario => scenario.id)).size).toBe(
    BAR_SCENARIOS.length
  );
  for (const scenario of BAR_SCENARIOS) {
    expect(scenario.roles).toEqual(["FREE", "ENTERPRISE"]);
  }
});

test("R7-исключения имеют причину и не объявлены покрытыми", () => {
  const scenarioFeatures = new Set(
    BAR_SCENARIOS.flatMap(scenario => scenario.features)
  );
  for (const exclusion of BAR_R7_EXCLUDED_FEATURES) {
    expect(exclusion.reason.length).toBeGreaterThan(10);
    expect(scenarioFeatures.has(exclusion.feature)).toBe(false);
  }
});

test("каждый test case создаёт отдельный независимый слайд", () => {
  for (const scenario of BAR_SCENARIOS) {
    expect(scenario.slideMode).toBe("new-blank-slide");
    expect(scenario.chartType).toBe("bar");
    expect(scenario.actions.length).toBeGreaterThan(0);
  }
});

test("каталог покрывает все обязательные группы", () => {
  const covered = new Set(BAR_SCENARIOS.flatMap(scenario => scenario.coverage));
  expect([...covered]).toEqual(expect.arrayContaining([
    "creation",
    "data",
    "workflow",
    "columns",
    "labels",
    "axes",
    "legend",
    "annotations",
    "links",
    "persistence",
    "license"
  ]));
});

test("каждый scenario содержит уникальный непустой набор feature claims", () => {
  for (const scenario of BAR_SCENARIOS) {
    expect(scenario.features.length, scenario.id).toBeGreaterThan(0);
    expect(new Set(scenario.features).size, scenario.id)
      .toBe(scenario.features.length);
  }
});

test("pairwise creation покрывает четыре направления и оба boolean значения", () => {
  const creation = BAR_SCENARIOS.filter(scenario =>
    scenario.coverage.includes("creation")
  );
  const options = creation.map(scenario => scenario.creation);

  expect(options.map(value => value.direction)).toEqual(
    expect.arrayContaining(["up", "down", "left", "right"])
  );
  for (const key of ["rounded", "gradient", "axes", "embedTheme"] as const) {
    expect(options.map(value => value[key])).toEqual(
      expect.arrayContaining([true, false])
    );
  }
});
