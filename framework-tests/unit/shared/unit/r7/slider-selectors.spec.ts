import { expect, test } from "@playwright/test";

import { sliderSelectors } from "../../../../../src/r7/slider/selectors.js";

test("содержит обязательные устойчивые selectors", () => {
  expect(sliderSelectors).toMatchObject({
    editorFrame: 'iframe[name="frameEditor"]',
    tab: 'li[data-layout-name="toolbar-slider-diagram"]',
    pluginEditorFrame: 'iframe[name="pluginFrameEditor"]'
  });
  expect(Object.keys(sliderSelectors)).toEqual(
    expect.arrayContaining([
      "tabLink",
      "panel",
      "createChart"
    ])
  );
});

test("не использует сгенерированные asc-gen identifiers", () => {
  for (const selector of Object.values(sliderSelectors)) {
    expect(selector).not.toMatch(/asc-gen\d+/i);
  }
});
