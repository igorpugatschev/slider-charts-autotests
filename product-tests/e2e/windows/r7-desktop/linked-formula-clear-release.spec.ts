import {mkdir} from "node:fs/promises";
import path from "node:path";
import {test} from "@playwright/test";
import {loadR7Options} from "../../../../src/config/r7-options.js";
import {createBlankPresentation} from "../../../../src/presentation/blank-presentation.js";
import {SliderDiagramDriver} from "../../../../src/r7/slider/slider-diagram-driver.js";
import {XlsxPreviewDriver} from "../../../../src/r7/slider/xlsx-preview-driver.js";
import {R7Application,type R7Session} from "../../../../src/r7/windows/r7-application.js";
import {moveLinkedFormulas} from "../../../../src/scenarios/data-links/linked-formulas.js";
import {createAndCheckChart} from "../../../../src/scenarios/charts/chart-persistence.js";

test("29182/B8-2: Windows native перенос привязки, очистка без привязок, формулы", async () => {
  test.setTimeout(300000);
  const options = loadR7Options();
  test.skip(!options.enabled, "Р-7 выключен");
  await mkdir(options.artifactRoot, { recursive: true });
  const file = path.join(options.artifactRoot, `linked-formula-clear-${Date.now()}.pptx`);
  await createBlankPresentation(file);
  let session: R7Session | undefined;
  try {
    session = await new R7Application(options).openPresentation(file);
    const slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();
    await createAndCheckChart(slider,"bar");
    await moveLinkedFormulas(slider,new XlsxPreviewDriver(session.cdp));
  } finally {
    await session?.close({ save: false });
  }
});
