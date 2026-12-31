import { access, copyFile, mkdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { loadR7Options } from "../../../../src/config/r7-options.js";
import { inspectSliderShapes } from "../../../../src/ooxml/pptx-inspector.js";
import { createBlankPresentation } from "../../../../src/presentation/blank-presentation.js";
import { CdpClient } from "../../../../src/r7/cdp/cdp-client.js";
import { SliderDiagramDriver, type BarXlsxCellState } from "../../../../src/r7/slider/slider-diagram-driver.js";
import { R7Application, type R7Session } from "../../../../src/r7/windows/r7-application.js";
import { WindowsProcessBackend, type LaunchedProcess } from "../../../../src/r7/windows/process-backend.js";
import { CHART_TYPE, USER_CHART_NAME, ARTIFACT_PREFIX, SOURCE_SHEETS, EXPECTED_B2, createChart, userCells, prepareSpreadsheetSelection, wait, waitForSavedChart } from "../../../../shared-tests/windows/r7-desktop/bar-opened-excel-workbook-link.support.js";

export function registerScenario1(): void {


for (const SOURCE_SHEET of SOURCE_SHEETS) {
test(`${USER_CHART_NAME}: создаёт привязку из уже открытой таблицы Р-7 (${SOURCE_SHEET})`, async () => {
  test.setTimeout(180_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R7 XLSX regression отключён");
  const sourceWorkbookPath = process.env.SLIDER_R7_OPENED_WORKBOOK ??
    path.resolve("data/common/xlsx/bar-number-format-matrix.xlsx");
  await access(sourceWorkbookPath).catch(() => {
    throw new Error(`XLSX FIXTURE BLOCKED: файл не найден ${sourceWorkbookPath}`);
  });
  await mkdir(options.artifactRoot, { recursive: true });
  const runId = Date.now();
  // Открытый офисный редактор не должен менять общий исходный набор данных.
  const workbookPath = path.join(options.artifactRoot, `${ARTIFACT_PREFIX}-source-${runId}.xlsx`);
  await copyFile(sourceWorkbookPath, workbookPath);
  const presentationPath = path.join(
    options.artifactRoot,
    `${ARTIFACT_PREFIX}-opened-excel-workbook-${runId}.pptx`
  );
  const manifestPath = path.join(
    options.artifactRoot,
    `${ARTIFACT_PREFIX}-opened-excel-workbook-${runId}.json`
  );
  await createBlankPresentation(presentationPath);

  const backend = new WindowsProcessBackend();
  let workbookProcess: LaunchedProcess | undefined;
  let session: R7Session | undefined;
  try {
    session = await new R7Application(options).openPresentation(
      presentationPath
    );
    await wait(5_000);
    let slider = new SliderDiagramDriver(session.cdp);
    await createChart(slider);

    workbookProcess = await backend.launch(
      options.executablePath,
      [workbookPath]
    );
    await wait(7_000);
    const spreadsheetSelection = await prepareSpreadsheetSelection(
      options.debugPort, "A1:D4", SOURCE_SHEET
    );
    expect(spreadsheetSelection.selectedRangeAfter).toBe("A1:D4");
    const actual = await slider.importBarDataLinkFromOpenedWorkbook();
    let restartedCells: BarXlsxCellState[] = [];
    let savedLinks: Array<Record<string, unknown>> = [];
    let timeCalculation: Awaited<ReturnType<SliderDiagramDriver["readBarFormulaBar"]>> | undefined;
    if (actual.success) {
      await slider.saveChart();
      await slider.savePresentation();
      await waitForSavedChart(presentationPath);
      const shapes = (await inspectSliderShapes(presentationPath)).filter(
        shape => shape.storage === "ole" && shape.chartType === CHART_TYPE
      );
      savedLinks = ((shapes[0]?.model as {
        dataLinks?: Array<Record<string, unknown>>;
      } | undefined)?.dataLinks ?? []);

      await session.close({ save: false });
      session = undefined;
      await wait(1_000);
      session = await new R7Application(options).openPresentation(
        presentationPath
      );
      await wait(5_000);
      slider = new SliderDiagramDriver(session.cdp);
      await slider.openSliderTab();
      await slider.openExistingChart();
      restartedCells = await slider.readBarSpreadsheetCells();
      if (!process.env.SLIDER_R7_OPENED_WORKBOOK && SOURCE_SHEET === "Time") {
        await slider.editFormulaCellThroughUi(5, 1, "=B2*24");
        timeCalculation = await slider.readBarFormulaBar(5, 1);
        expect(timeCalculation.formulaBar).toBe("=B2*24");
        await writeFile(manifestPath.replace(".json", "-calculation.json"), JSON.stringify(timeCalculation, null, 2));
        const beforeWrite = (await stat(presentationPath)).mtimeMs;
        const beforeAccess = await slider.readPresentationAccessState();
        // Только наблюдение: не включаем историю и не меняем признак сохранения.
        const readHistory = () => session!.cdp.evaluate(`(() => {
          const w=document.querySelector('iframe[name="frameEditor"]').contentWindow;
          const h=w.AscCommon.History;
          return {at:Date.now(), disabled:h.TurnOffHistory,index:h.Index,
            savedIndex:h.SavedIndex,userSavedIndex:h.UserSavedIndex,
            canAdd:h.CanAddChanges(),changed:h.Have_Changes(),
            points:h.Points.map(p=>({description:p.Description,items:p.Items.length}))};
        })()`);
        const historyBefore = await readHistory();
        await slider.saveChart();
        const historyAfter = await readHistory();
        const afterAccess = await slider.readPresentationAccessState();
        const host = await session.cdp.evaluate(`(() => {
          const w=document.querySelector('iframe[name="frameEditor"]').contentWindow;
          const api=w.Asc?.editor??w.editor;
          return {modified:api.isDocumentModified?.(),
            formulaInOle:api.WordControl.m_oLogicDocument.Slides.map(s=>
              s.cSld.spTree.filter(o=>o.isOleObject?.()).map(o=>String(o.m_sData).includes('=B2*24')))};
        })()`);
        await writeFile(manifestPath.replace(".json", "-save-state.json"),
          JSON.stringify({beforeAccess,afterAccess,host,beforeWrite,historyBefore,historyAfter}, null, 2));
        if (process.env.SLIDER_R7_CLICK_SLIDE_BEFORE_SAVE === "true") {
          const point = await session.cdp.evaluate<{x: number; y: number}>(`(() => {
            const frame=document.querySelector('iframe[name="frameEditor"]');
            const canvas=[...frame.contentDocument.querySelectorAll('canvas')]
              .filter(c=>{const r=c.getBoundingClientRect();return r.width>400&&r.height>200;})
              .sort((a,b)=>b.getBoundingClientRect().width*b.getBoundingClientRect().height-
                a.getBoundingClientRect().width*a.getBoundingClientRect().height)[0];
            if(!canvas)throw new Error('Не найдена видимая область слайда');
            const r=canvas.getBoundingClientRect(),f=frame.getBoundingClientRect();
            return {x:f.x+r.x+r.width/2,y:f.y+r.y+r.height/2};
          })()`);
          if (!(session.cdp instanceof CdpClient)) throw new Error("Требуется CDP");
          await session.cdp.dispatchMouseDown(point.x, point.y);
          await session.cdp.dispatchMouseUp(point.x, point.y);
          await writeFile(manifestPath.replace(".json", "-after-slide-click.json"),
            JSON.stringify({point, access:await slider.readPresentationAccessState(),
              history:await readHistory()}, null, 2));
        }
        if (process.env.SLIDER_R7_SAVE_WITH_KEYBOARD === "true") {
          if (!(session.cdp instanceof CdpClient)) {
            throw new Error("Для Ctrl+S необходимо реальное CDP-подключение Р-7");
          }
          await session.cdp.evaluate(`document.querySelector('iframe[name="frameEditor"]').contentWindow.focus()`);
          await session.cdp.call("Input.dispatchKeyEvent", {
            type: "rawKeyDown", key: "s", code: "KeyS", windowsVirtualKeyCode: 83, modifiers: 2
          });
          await session.cdp.call("Input.dispatchKeyEvent", {
            type: "keyUp", key: "s", code: "KeyS", windowsVirtualKeyCode: 83, modifiers: 2
          });
        } else {
          await slider.savePresentation();
        }
        await writeFile(manifestPath.replace(".json", "-history-after-save.json"),
          JSON.stringify(await readHistory(), null, 2));
        await expect.poll(async () => (await stat(presentationPath)).mtimeMs,
          { timeout: 30_000 }).toBeGreaterThan(beforeWrite);
        await waitForSavedChart(presentationPath);
        const persisted = await inspectSliderShapes(presentationPath);
        expect(persisted.some(shape => JSON.stringify(shape.model).includes("=B2*24")),
          "После записи PPTX введённая формула должна оставаться в данных диаграммы").toBe(true);
      }
    }
    await writeFile(manifestPath, `${JSON.stringify({
      scenarioId: `${CHART_TYPE}.transition.data-link.opened-workbook`,
      chartType: CHART_TYPE,
      status: "observed",
      workbookApplication: "Р-7",
      presentationPath,
      workbookPath,
      spreadsheetSelection,
      actual,
      timeCalculation,
      saveMethod: process.env.SLIDER_R7_SAVE_WITH_KEYBOARD === "true" ? "Ctrl+S" : "API",
      clickSlideBeforeSave: process.env.SLIDER_R7_CLICK_SLIDE_BEFORE_SAVE === "true",
      persistence: { savedLinks, restartedCells }
    }, null, 2)}\n`, "utf8");

    expect(actual.requests.some(item =>
      item.url.includes("command=getRangeSelection")
    )).toBe(true);
    expect(actual.mergeOpened, JSON.stringify(actual)).toBe(true);
    expect(actual.links.length, JSON.stringify(actual)).toBeGreaterThan(0);
    expect(actual.cells.length, JSON.stringify(actual)).toBeGreaterThan(0);
    expect(savedLinks.length, JSON.stringify(savedLinks)).toBeGreaterThan(0);
    expect(userCells(restartedCells), JSON.stringify(restartedCells)).toEqual(
      userCells(actual.cells)
    );
    const expected = EXPECTED_B2[SOURCE_SHEET];
    if (!process.env.SLIDER_R7_OPENED_WORKBOOK && expected) {
      for (const cells of [actual.cells, restartedCells]) {
        const b2 = cells.find(cell => cell.row === 2 && cell.column === 2);
        expect(typeof b2?.value).toBe("number");
        if (SOURCE_SHEET !== "Time") {
          expect(b2?.value).toBe(expected.value);
        }
        expect(b2?.display.replace(/[\s\u00a0\u202f]/g, "")).toBe(expected.display);
      }
      expect(savedLinks[0]?.sheet).toBe(SOURCE_SHEET);
      if (SOURCE_SHEET === "Time") {
        test.fail(true, "BUG-R7-BAR-031: к времени добавляются сутки и при открытом источнике");
        expect(Number(timeCalculation?.calculatedValue)).toBeCloseTo(12 + 34 / 60 + 56 / 3600, 5);
        for (const cells of [actual.cells, restartedCells]) {
          // Доля суток допускает погрешность меньше сотой доли секунды.
          expect(Number(cells.find(cell => cell.row === 2 && cell.column === 2)?.value))
            .toBeCloseTo(expected.value, 7);
        }
      }
    }
  } finally {
    await session?.close({ save: false }).catch(() => undefined);
    if (workbookProcess) {
      await backend.terminate(workbookProcess.pid).catch(() => undefined);
    }
  }
});

}
}
