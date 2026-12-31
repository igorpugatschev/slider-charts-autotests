import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { expect, test } from "@playwright/test";

import { loadR7Options } from "../../../../src/config/r7-options.js";
import { inspectSliderShapes } from "../../../../src/ooxml/pptx-inspector.js";
import { createBlankPresentation } from
  "../../../../src/presentation/blank-presentation.js";
import {
  SliderDiagramDriver,
  type BarLabelCollisionState,
  type SliderDataValue
} from "../../../../src/r7/slider/slider-diagram-driver.js";
import { R7Application, type R7Session } from
  "../../../../src/r7/windows/r7-application.js";

const DATA: SliderDataValue[][] = [
  [null, "План", "Факт"],
  ["Серия 1", 25, 40],
  ["Серия 2", 75, 60]
];

test("Гистограмма с группировкой: группа подписей скрывается и восстанавливается", async () => {
  test.setTimeout(300_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R7 проверка групп подписей отключена");
  await mkdir(options.artifactRoot, { recursive: true });
  const runId = Date.now();
  const presentationPath = path.join(
    options.artifactRoot, `groupedBar-label-group-visibility-${runId}.pptx`
  );
  const manifestPath = path.join(
    options.artifactRoot, `groupedBar-label-group-visibility-${runId}.json`
  );
  await createBlankPresentation(presentationPath);

  let session: R7Session | undefined;
  const defects: string[] = [];
  let initial!: BarLabelCollisionState;
  let hidden: BarLabelCollisionState | undefined;
  let restored: BarLabelCollisionState | undefined;
  let afterRestart!: BarLabelCollisionState;
  try {
    session = await new R7Application(options).openPresentation(presentationPath);
    await wait(5_000);
    let slider = new SliderDiagramDriver(session.cdp);
    await createChart(slider);
    await slider.setData(DATA);
    expect((await slider.readDataState()).values).toEqual(DATA);
    initial = await slider.readBarLabelCollisionState();
    try {
      await slider.toggleBarContextOption("segment-label");
      hidden = await slider.readBarLabelCollisionState();
      if (visibleCount(hidden) >= visibleCount(initial)) {
        defects.push("скрытие группы не уменьшило число видимых подписей");
      }
      await slider.toggleBarContextOption("segment-label");
      restored = await slider.readBarLabelCollisionState();
      if (visibleCount(restored) !== visibleCount(initial)) {
        defects.push("повторное действие не восстановило исходные подписи");
      }
    } catch (error) {
      defects.push(error instanceof Error ? error.message : String(error));
    }
    expect((await slider.readDataState()).values).toEqual(DATA);
    await slider.saveChart();
    await slider.savePresentation();
    await waitForSavedChart(presentationPath);
    await session.close({ save: false });
    session = undefined;
    await wait(2_000);

    session = await new R7Application(options).openPresentation(presentationPath);
    await wait(5_000);
    slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();
    await slider.openExistingChart();
    afterRestart = await slider.readBarLabelCollisionState();
    if (restored && visibleCount(afterRestart) !== visibleCount(restored)) {
      defects.push("восстановленное число подписей изменилось после нового запуска");
    }
    expect((await slider.readDataState()).values).toEqual(DATA);
    await slider.saveChart();

    await writeFile(manifestPath, `${JSON.stringify({
      chartType: "Гистограмма с группировкой",
      chartTypeId: "groupedBar",
      status: defects.length === 0 ? "passed" : "known-defect",
      ruleIds: ["BAR-A065"],
      visibleCounts: {
        initial: visibleCount(initial),
        hidden: hidden ? visibleCount(hidden) : null,
        restored: restored ? visibleCount(restored) : null,
        afterRestart: visibleCount(afterRestart)
      },
      sourceDataUnchanged: true,
      defects,
      presentationPath
    }, null, 2)}\n`, "utf8");
    test.fail(defects.length > 0, defects.join("; "));
    expect(defects).toEqual([]);
  } finally {
    await session?.close({ save: false });
  }
});

function visibleCount(state: BarLabelCollisionState): number {
  return state.labels.filter(label => label.visible && !label.isSystem).length;
}

async function createChart(slider: SliderDiagramDriver): Promise<void> {
  await slider.openSliderTab();
  await slider.openCreateChart();
  await slider.selectChartType("groupedBar");
  await slider.createChart();
  await slider.setTotalRow(false);
}

function wait(milliseconds: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, milliseconds));
}

async function waitForSavedChart(filePath: string): Promise<void> {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    try {
      const found = (await inspectSliderShapes(filePath)).some(item =>
        item.storage === "ole" && item.chartType === "groupedBar"
      );
      if (found) return;
    } catch {
      // Р-7 может атомарно заменять презентацию во время сохранения.
    }
    await wait(250);
  }
  throw new Error("Р-7 не сохранил Гистограмму с группировкой");
}
