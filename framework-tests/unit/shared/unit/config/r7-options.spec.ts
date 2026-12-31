import { expect, test } from "@playwright/test";

import { loadR7Options } from "../../../../../src/config/r7-options.js";

test("R7 desktop выключен по умолчанию", () => {
  expect(loadR7Options({}).enabled).toBe(false);
});

test("путь к секретному workbook можно переопределить для enterprise-прогона", () => {
  const options = loadR7Options({
    SLIDER_R7_RUNNER_ENABLED: "true",
    SLIDER_R7_EXECUTABLE:
      "C:\\Program Files\\R7-Office\\Editors-2025.4.1\\DesktopEditors.exe",
    SLIDER_R7_KEYS_WORKBOOK: "C:\\secure\\1DAY Slider Ai Key.xlsx"
  });

  expect(options.debugPort).toBe(8080);
  expect(options.keysWorkbookPath).toBe(
    "C:\\secure\\1DAY Slider Ai Key.xlsx"
  );
});

test("по умолчанию использует локальный gitignored workbook", () => {
  expect(loadR7Options({}).keysWorkbookPath).toMatch(
    /\.local[\\/]license[\\/]1DAY Slider Ai Key\.xlsx$/
  );
});
