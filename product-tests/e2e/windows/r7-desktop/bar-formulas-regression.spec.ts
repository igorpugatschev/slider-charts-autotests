import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { expect, test } from "@playwright/test";
import { arithmeticInput, checkFormula, spacedSum } from "../../../../src/scenarios/formulas/display.js";

import { loadR7Options } from "../../../../src/config/r7-options.js";
import { createBlankPresentation } from
  "../../../../src/presentation/blank-presentation.js";
import {
  SliderDiagramDriver,
  type BarFormulaBarState
} from
  "../../../../src/r7/slider/slider-diagram-driver.js";
import {
  R7Application,
  type R7Session
} from "../../../../src/r7/windows/r7-application.js";

interface FormulaBars {
  arithmetic: BarFormulaBarState;
  localized: BarFormulaBarState;
  invalid: BarFormulaBarState;
}

const CHART_TYPE = process.env.SLIDER_FORMULA_CHART_TYPE?.trim() || "bar";
const USER_CHART_NAME = process.env.SLIDER_FORMULA_CHART_NAME?.trim() ||
  (CHART_TYPE === "100percent" ?
    "100% гистограмма с накоплением" : "Гистограмма с накоплением");
const ARTIFACT_PREFIX = CHART_TYPE === "bar" ? "bar" : CHART_TYPE;

test(`${USER_CHART_NAME}: формулы вычисляются и сохраняются`, async () => {
  test.setTimeout(240_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R7 formula regression отключён");
  await mkdir(options.artifactRoot, { recursive: true });
  const id = Date.now();
  const presentationPath = path.join(
    options.artifactRoot, `${ARTIFACT_PREFIX}-formulas-${id}.pptx`
  );
  const manifestPath = path.join(
    options.artifactRoot, `${ARTIFACT_PREFIX}-formulas-${id}.json`
  );
  await createBlankPresentation(presentationPath);

  let session: R7Session | undefined;
  const evidence: Record<string, unknown>[] = [];
  const failures: string[] = [];
  try {
    session = await new R7Application(options).openPresentation(
      presentationPath
    );
    await wait(5_000);
    let slider = new SliderDiagramDriver(session.cdp);
    await createChart(slider);
    await slider.setData([
      [null, "A", "B", "Результат 8", "Результат 20", "Исходное 1", "Исходное 2"],
      ["Серия 1", 1, 2, 8, 20, 1, 2],
      ["Серия 2", 3, 4, 8, 20, 1, 2]
    ]);
    await wait(500);

    const literalEight = await slider
      .readBarSpreadsheetCellVisualFingerprint(1, 3);
    const literalTwenty = await slider
      .readBarSpreadsheetCellVisualFingerprint(1, 4);
    const literalOne = await slider
      .readBarSpreadsheetCellVisualFingerprint(1, 5);
    const literalTwo = await slider
      .readBarSpreadsheetCellVisualFingerprint(1, 6);

    const arithmetic = await slider.editFormulaCellThroughUi(
      1, 1, arithmeticInput.formula
    );
    const arithmeticBar = await slider.readBarFormulaBar(1, 1);
    checkFormula(arithmeticInput,Number(arithmeticBar.calculatedValue),arithmeticBar.formulaBar,
      `edit=${JSON.stringify(arithmetic)} formulaBar=${JSON.stringify(arithmeticBar)}`);
    const arithmeticVisual = await slider
      .readBarSpreadsheetCellVisualFingerprint(1, 1);
    expect(
      arithmeticVisual.foregroundPixels,
      JSON.stringify(arithmeticVisual)
    ).toBeGreaterThan(0);
    if (arithmeticVisual.fingerprint !== literalEight.fingerprint) {
      failures.push("formula-result-display-stale");
    }
    evidence.push({
      case: "arithmetic",
      arithmetic,
      arithmeticBar,
      visual: {
        formula: arithmeticVisual,
        expectedLiteral: literalEight,
        previousLiteral: literalOne,
        matchesExpected: arithmeticVisual.fingerprint === literalEight.fingerprint,
        matchesPrevious: arithmeticVisual.fingerprint === literalOne.fingerprint
      }
    });

    const hintProbe=await slider.probeFormulaHintThroughUi(1,2,'=SUM',async observation=>{
      evidence.push({case:'hint-native-keyboard',observation});
      await writeFile(manifestPath.replace(/\.json$/, '-hint.json'),JSON.stringify({scope:'hint only; calculation independent',observation},null,2),'utf8');
    });
    const localized = await slider.editFormulaCellThroughUi(
      1, 2, spacedSum.formula
    );
    const localizedBar = await slider.readBarFormulaBar(1, 2);
    checkFormula(spacedSum,Number(localizedBar.calculatedValue),localizedBar.formulaBar,"C2");
    const localizedVisual = await slider
      .readBarSpreadsheetCellVisualFingerprint(1, 2);
    expect(localizedVisual.foregroundPixels).toBeGreaterThan(0);
    if (localizedVisual.fingerprint !== literalTwenty.fingerprint &&
        !failures.includes("formula-result-display-stale")) {
      failures.push("formula-result-display-stale");
    }
    evidence.push({
      case: "ru-locale-and-hint",
      localized,
      hintProbe: hintProbe,
      localizedBar,
      visual: {
        formula: localizedVisual,
        expectedLiteral: literalTwenty,
        previousLiteral: literalTwo,
        matchesExpected: localizedVisual.fingerprint === literalTwenty.fingerprint,
        matchesPrevious: localizedVisual.fingerprint === literalTwo.fingerprint
      }
    });

    const invalid = await slider.editFormulaCellThroughUi(
      2, 1, "=НЕСУЩЕСТВУЕТ(1)"
    );
    const invalidBar = await slider.readBarFormulaBar(2, 1);
    expect(String(invalidBar.calculatedValue)).toContain("#NAME?");
    expect(invalidBar.formulaBar).toBe("=НЕСУЩЕСТВУЕТ(1)");
    evidence.push({ case: "unknown-name", invalid, invalidBar });

    await slider.saveChart();
    await slider.savePresentation();
    await slider.openExistingChart();
    const reopened = await readFormulaBars(slider);
    assertSupportedFormulaBars(reopened, "save/reopen OLE");
    assertInvalidResult(reopened.invalid, "save/reopen OLE");
    if (!invalidFormulaPersisted(reopened.invalid)) {
      failures.push("invalid-formula-not-persisted");
    }
    evidence.push({ case: "reopen", formulaBars: reopened });
    const reopenedVisual = await readFormulaVisuals(slider);
    if (!reopenedVisual.matchesExpected &&
        !failures.includes("formula-result-display-stale")) {
      failures.push("formula-result-display-stale");
    }
    evidence.push({ case: "reopen-visual", ...reopenedVisual });
    await slider.saveChart();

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
    const restarted = await readFormulaBars(slider);
    assertSupportedFormulaBars(restarted, "full R7 restart");
    assertInvalidResult(restarted.invalid, "full R7 restart");
    if (!invalidFormulaPersisted(restarted.invalid) &&
      !failures.includes("invalid-formula-not-persisted")) {
      failures.push("invalid-formula-not-persisted");
    }
    evidence.push({ case: "restart", formulaBars: restarted });
    const restartedVisual = await readFormulaVisuals(slider);
    if (!restartedVisual.matchesExpected &&
        !failures.includes("formula-result-display-stale")) {
      failures.push("formula-result-display-stale");
    }
    evidence.push({ case: "restart-visual", ...restartedVisual });
    await slider.saveChart();

    // Старый oracle после закрывающей скобки не доказывал отсутствие подсказки.
    // Префиксный probe сохраняется отдельно: пустой список требует native review.
    await writeFile(manifestPath, `${JSON.stringify({
      chartType: CHART_TYPE,
      status: failures.length ? "known-defect" : "passed",
      failures,
      evidence
    }, null, 2)}\n`, "utf8");
    if (failures.length) {
      test.fail(
        true,
        "BUG-R7-BAR-014/015/024: известные отклонения формульного UI"
      );
      expect(failures, "подтверждённые известные дефекты").toEqual([]);
    }
  } finally {
    await session?.close({ save: false });
  }
});

async function createChart(slider: SliderDiagramDriver): Promise<void> {
  await slider.openSliderTab();
  await slider.openCreateChart();
  await slider.selectChartType(CHART_TYPE);
  await slider.createChart();
  if (CHART_TYPE === "100percent") await slider.setTotalRow(false);
}

async function readFormulaBars(
  slider: SliderDiagramDriver
): Promise<FormulaBars> {
  return {
    arithmetic: await slider.readBarFormulaBar(1, 1),
    localized: await slider.readBarFormulaBar(1, 2),
    invalid: await slider.readBarFormulaBar(2, 1)
  };
}

function assertSupportedFormulaBars(
  states: Awaited<ReturnType<typeof readFormulaBars>>,
  stage: string
): void {
  checkFormula(arithmeticInput,Number(states.arithmetic.calculatedValue),states.arithmetic.formulaBar,`${stage}: B2`);
  checkFormula(spacedSum,Number(states.localized.calculatedValue),states.localized.formulaBar,`${stage}: C2`);
}

function assertInvalidResult(
  state: BarFormulaBarState,
  stage: string
): void {
  expect(String(state.calculatedValue), `${stage}: invalid result`)
    .toContain("#NAME?");
}

function invalidFormulaPersisted(state: BarFormulaBarState): boolean {
  return state.formulaBar === "=НЕСУЩЕСТВУЕТ(1)";
}

async function readFormulaVisuals(slider: SliderDiagramDriver): Promise<{
  arithmetic: Awaited<ReturnType<SliderDiagramDriver["readBarSpreadsheetCellVisualFingerprint"]>>;
  arithmeticLiteral: Awaited<ReturnType<SliderDiagramDriver["readBarSpreadsheetCellVisualFingerprint"]>>;
  localized: Awaited<ReturnType<SliderDiagramDriver["readBarSpreadsheetCellVisualFingerprint"]>>;
  localizedLiteral: Awaited<ReturnType<SliderDiagramDriver["readBarSpreadsheetCellVisualFingerprint"]>>;
  matchesExpected: boolean;
}> {
  const arithmetic = await slider.readBarSpreadsheetCellVisualFingerprint(1, 1);
  const arithmeticLiteral = await slider.readBarSpreadsheetCellVisualFingerprint(1, 3);
  const localized = await slider.readBarSpreadsheetCellVisualFingerprint(1, 2);
  const localizedLiteral = await slider.readBarSpreadsheetCellVisualFingerprint(1, 4);
  return {
    arithmetic,
    arithmeticLiteral,
    localized,
    localizedLiteral,
    matchesExpected:
      arithmetic.fingerprint === arithmeticLiteral.fingerprint &&
      localized.fingerprint === localizedLiteral.fingerprint
  };
}

function wait(milliseconds: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, milliseconds));
}
