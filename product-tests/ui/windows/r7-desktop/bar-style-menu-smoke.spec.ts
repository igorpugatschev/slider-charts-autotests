import { expect } from "@playwright/test";

import { r7Test } from "../../../../src/fixtures/r7-fixtures.js";
import { writeFile } from "node:fs/promises";

r7Test.setTimeout(90_000);

r7Test("открывает меню стилей нативным кликом по сегменту bar", async ({
  slider,
  r7Session
}, testInfo) => {
  await slider.openSliderTab();
  await slider.openCreateChart();
  await slider.selectChartType("bar");
  await slider.setCreationOptions({
    direction: "up",
    rounded: true,
    gradient: false,
    axes: true,
    embedTheme: true
  });
  await slider.createChart();
  await slider.setData([
    ["Категория", "План", "Факт"],
    ["A", 10, 12],
    ["B", 18, 14],
    ["C", 24, 27]
  ]);
  const canvasDataUrl = await r7Session.cdp.evaluate<string>(`(() => {
    const frame = document.querySelector('iframe[name="frameEditor"]')
      ?.contentDocument
      ?.querySelector('iframe[name="pluginFrameEditor"]');
    const canvases = [...(frame?.contentDocument?.querySelectorAll("canvas") ?? [])];
    const canvas = canvases.find(candidate =>
      candidate.width >= 200 &&
      candidate.height >= 150 &&
      !candidate.classList.contains("luckysheetTableContent")
    );
    return canvas?.toDataURL("image/png");
  })()`);
  const canvasPath = testInfo.outputPath("bar-canvas.png");
  await writeFile(
    canvasPath,
    Buffer.from(canvasDataUrl.split(",", 2)[1]!, "base64")
  );
  await testInfo.attach("bar-canvas", {
    path: canvasPath,
    contentType: "image/png"
  });

  const colorChange = await slider.setBarFillThemeColor();
  const colorUndo = await slider.undoVisualChange(
    colorChange.afterFingerprint
  );
  await slider.redoVisualChange(colorUndo);

  const fillChange = await slider.setBarFillTransparency(35);
  expect(fillChange.afterFingerprint).not.toBe(
    fillChange.beforeFingerprint
  );
  const fillUndo = await slider.undoVisualChange(fillChange.afterFingerprint);
  await slider.redoVisualChange(fillUndo);

  const borderChange = await slider.setBarBorderStyle(3);
  const borderUndo = await slider.undoVisualChange(
    borderChange.afterFingerprint
  );
  await slider.redoVisualChange(borderUndo);
  await slider.setBarBorderCustomColor("#2F80ED");

  const shadowChange = await slider.setBarShadowType(2);
  const shadowUndo = await slider.undoVisualChange(
    shadowChange.afterFingerprint
  );
  await slider.redoVisualChange(shadowUndo);

  await slider.saveChart();
});
