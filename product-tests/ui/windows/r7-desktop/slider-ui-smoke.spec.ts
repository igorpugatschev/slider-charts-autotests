import { expect } from "@playwright/test";

import { r7Test } from "../../../../src/fixtures/r7-fixtures.js";

r7Test("открывает окно создания и выбирает bar", async ({ slider }) => {
  await slider.openSliderTab();
  await slider.openCreateChart();
  await slider.selectChartType("bar");

  expect(await slider.readSelectedChartType()).toBe("bar");
});
