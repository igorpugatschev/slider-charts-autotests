import { copyFile, mkdir, mkdtemp } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { loadR7Options } from "../../../../src/config/r7-options.js";
import { inspectSliderShapes } from "../../../../src/ooxml/pptx-inspector.js";
import { createBlankPresentation } from "../../../../src/presentation/blank-presentation.js";
import { SliderDiagramDriver } from "../../../../src/r7/slider/slider-diagram-driver.js";
import { XlsxPreviewDriver } from "../../../../src/r7/slider/xlsx-preview-driver.js";
import { R7Application } from "../../../../src/r7/windows/r7-application.js";

// Сводная Excel — обычный диапазон. Ожидания заданы по строкам Raw, без чтения кеша Slider.
const cases = [
  { name: "pivot", range: "A2:C4", before: [[3, 4], [5, 6]], after: [[10, 4], [5, 6]] },
  { name: "totals", range: "A2:D5", before: [[3, 4, 7], [5, 6, 11], [8, 10, 18]],
    after: [[10, 4, 14], [5, 6, 11], [15, 10, 25]] },
  { name: "single", range: "A2:B3", before: [[1]], after: [[777]] },
  { name: "blank", range: "A2:C4", before: [[1, 2], [3, null]], after: [[777, 2], [3, null]] },
  { name: "large", range: "A2:C102", before: Array.from({ length: 100 }, (_, i) => [2*i+1, 2*i+2]),
    after: Array.from({ length: 100 }, (_, i) => [i === 0 ? 777 : 2*i+1, 2*i+2]) }
];

for (const { name, range, before, after } of cases) test(`PIVOT-RANGE: ${name} — обновление, PPTX и перезапуск`, async () => {
  test.setTimeout(180_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "Р-7 выключен");
  const fixtures = process.env.SLIDER_PIVOT_BOOKS;
  if (!fixtures) throw Error("Укажите SLIDER_PIVOT_BOOKS: каталог книг из scripts/windows/new-pivot-books.ps1");
  await mkdir(options.artifactRoot, { recursive: true });
  const dir = await mkdtemp(path.join(options.artifactRoot, `${name}-`));
  const file = path.join(dir, "pivot.pptx");
  const source = path.join(dir, "sales.xlsx");
  const replace = (n: number) => copyFile(path.join(fixtures, `${name}-${n}.xlsx`), source);
  const expected = (rows: (number | null)[][]) => ({
    dataLinks: [{ path: source, sheet: "Pivot", range }],
    datasets: rows.map(values => ({ values }))
  });
  await replace(1);
  await createBlankPresentation(file);
  const app = new R7Application(options);
  const session = await app.openPresentation(file);
  try {
    const driver = new SliderDiagramDriver(session.cdp);
    await driver.openSliderTab();
    await driver.openCreateChart();
    await driver.selectChartType("bar");
    await driver.createChart();
    const columns = before[0]!.length;
    await driver.setData([[null, ...Array.from({ length: columns }, (_, i) => `C${i}`)],
      ...before.map((row, i) => [`S${i}`, ...row.map(() => -1)])]);
    const imported = await new XlsxPreviewDriver(session.cdp).importFile(source, "Pivot", range);
    expect(imported.model).toMatchObject(expected(before));
    await replace(2);
    await driver.refreshBarDataLinkFromXlsx();
    expect((await driver.readBarDataLinkRuntimeState()).model).toMatchObject(expected(after));
    await driver.saveChart();
    await driver.savePresentation();
    await expect.poll(async () => {
      try { return (await inspectSliderShapes(file)).map(shape => shape.model); }
      catch (error) { return String(error); }
    }, { timeout: 30_000 }).toMatchObject([expected(after)]);
  } finally {
    await session.close({ save: false });
  }
  const restarted = await new R7Application(options).openPresentation(file);
  try {
    const driver = new SliderDiagramDriver(restarted.cdp);
    await driver.openSliderTab();
    await driver.openExistingChart({ allowModelMigration: true });
    expect((await driver.readBarDataLinkRuntimeState()).model).toMatchObject(expected(after));
  } finally {
    await restarted.close({ save: false });
  }
});
