import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import ExcelJS from "exceljs";
import { expect, test } from "@playwright/test";

import { loadR7Options } from "../../../../src/config/r7-options.js";
import { createBlankPresentation } from
  "../../../../src/presentation/blank-presentation.js";
import {
  SliderDiagramDriver,
  type BarFormulaBarState
} from "../../../../src/r7/slider/slider-diagram-driver.js";
import {
  R7Application,
  type R7Session
} from "../../../../src/r7/windows/r7-application.js";

type FormulaObservation = {
  entered: string;
  expectedValue?: number;
  formulaBar: BarFormulaBarState;
  matchesExpected?: boolean;
};

const SHEET = "Формулы языковой матрицы";

test("Гистограмма с накоплением: матрица языка формул и импорта XLSX", async () => {
  test.setTimeout(240_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R7 formula regression отключён");
  await mkdir(options.artifactRoot, { recursive: true });

  const runId = Date.now();
  const presentationPath = path.join(
    options.artifactRoot, `bar-formula-language-matrix-${runId}.pptx`
  );
  const workbookPath = path.join(
    options.artifactRoot, `bar-formula-language-matrix-source-${runId}.xlsx`
  );
  const manifestPath = path.join(
    options.artifactRoot, `bar-formula-language-matrix-${runId}.json`
  );
  await createFormulaWorkbook(workbookPath);
  await createBlankPresentation(presentationPath);

  let session: R7Session | undefined;
  const evidence: Record<string, unknown> = {
    chartType: "Гистограмма с накоплением",
    userOracle: "значение видно в ячейке, исходная формула — в строке f(x)",
    interfaceLanguage: "русский (локальная сборка Р-7)",
    workbookPath,
    sourceXlsxContract: {
      latin: "OOXML/Excel хранит имена функций в инвариантной латинице",
      cyrillic: "исследовательская запись, не нормативный Excel-OOXML контракт"
    }
  };

  try {
    session = await new R7Application(options).openPresentation(presentationPath);
    await wait(5_000);
    const slider = new SliderDiagramDriver(session.cdp);
    await createChart(slider);

    await slider.setData([
      [null, "Левый", "Правый", "Кириллица", "Латиница"],
      ["Ряд 1", 10, 12, 0, 0],
      ["Ряд 2", 5, 7, 0, 0]
    ]);
    await wait(500);

    const directCyrillic = await enterAndRead(
      slider, 1, 3, "=СУММ(B2;C2)", 22
    );
    const directLatin = await enterAndRead(
      slider, 1, 4, "=SUM(B2;C2)"
    );
    Object.assign(evidence, { direct: { cyrillic: directCyrillic, latin: directLatin } });

    await slider.importBarDataLinkFromXlsx(workbookPath, SHEET, "A1:C3");
    const importedLatin = await slider.readBarFormulaBar(1, 1);
    const importedCyrillic = await slider.readBarFormulaBar(1, 2);
    const imported = {
      latin: { source: "=SUM(B3,C3)", expectedValue: 22, formulaBar: importedLatin },
      cyrillic: {
        source: "=СУММ(B3;C3)",
        formulaBar: importedCyrillic,
        classification: "исследовательская запись вне инвариантного Excel-OOXML контракта"
      }
    };
    Object.assign(evidence, { imported });

    const standardImportPreservesFormula =
      normalizeFormula(importedLatin.formulaBar) === "=SUM(B3,C3)" &&
      Number(importedLatin.calculatedValue) === 22;
    const defects: string[] = [];
    if (!directCyrillic.matchesExpected) {
      defects.push("BUG-R7-BAR-030");
    }
    if (!standardImportPreservesFormula) {
      defects.push("BUG-R7-BAR-027");
    }
    Object.assign(evidence, {
      verdict: {
        directCyrillic: directCyrillic.matchesExpected ? "PASS" : "FAIL",
        directLatinInRussianInterface: "CHARACTERIZATION",
        standardXlsxLatinImport: standardImportPreservesFormula ? "PASS" : "FAIL"
      },
      defects
    });
    await writeFile(manifestPath, `${JSON.stringify(evidence, null, 2)}\n`, "utf8");

    test.fail(defects.length > 0,
      "BUG-R7-BAR-027/030: подтвержденные отклонения формул"
    );
    expect(defects, "формулы должны вычисляться и сохраняться").toEqual([]);
  } finally {
    await session?.close({ save: false });
  }
});

async function enterAndRead(
  slider: SliderDiagramDriver,
  row: number,
  column: number,
  formula: string,
  expectedValue?: number
): Promise<FormulaObservation> {
  await slider.editFormulaCellThroughUi(row, column, formula);
  const formulaBar = await slider.readBarFormulaBar(row, column);
  const matchesExpected = expectedValue === undefined ? undefined :
    normalizeFormula(formulaBar.formulaBar) === normalizeFormula(formula) &&
    Number(formulaBar.calculatedValue) === expectedValue;
  return { entered: formula, expectedValue, formulaBar, matchesExpected };
}

async function createFormulaWorkbook(filePath: string): Promise<void> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(SHEET);
  sheet.addRows([
    ["Категория", "Латиница OOXML", "Кириллица исследование"],
    ["Ряд 1", { formula: "SUM(B3,C3)", result: 22 }, { formula: "СУММ(B3;C3)", result: 22 }],
    ["Исходные", 10, 12]
  ]);
  await workbook.xlsx.writeFile(filePath);
}

function normalizeFormula(value: string): string {
  return value.replace(/\s+/g, "").toUpperCase();
}

async function createChart(slider: SliderDiagramDriver): Promise<void> {
  await slider.openSliderTab();
  await slider.openCreateChart();
  await slider.selectChartType("bar");
  await slider.createChart();
}

function wait(milliseconds: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, milliseconds));
}
