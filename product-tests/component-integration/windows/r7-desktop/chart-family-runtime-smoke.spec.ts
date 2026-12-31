import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { expect, test } from "@playwright/test";

import { CdpClient, type CdpEventCapture } from "../../../../src/r7/cdp/cdp-client.js";
import { loadR7Options } from "../../../../src/config/r7-options.js";
import { FAMILY_RUNTIME_REPRESENTATIVES } from "../../../../src/contracts/office-runtime-contract.js";
import { inspectSliderShapes } from "../../../../src/ooxml/pptx-inspector.js";
import { createBlankPresentation } from "../../../../src/presentation/blank-presentation.js";
import { SliderDiagramDriver } from "../../../../src/r7/slider/slider-diagram-driver.js";
import { R7Application, type R7Session } from "../../../../src/r7/windows/r7-application.js";
import { USER_CHART_TYPE_CATALOG, type ChartFamily } from "../../../../src/scenarios/charts/chart-type-catalog.js";
import { saveAndReopenChart } from "../../../../src/scenarios/charts/chart-persistence.js";

const requestedTypes = new Set(
  process.env.SLIDER_R7_FAMILY_TYPES?.split(",").map(value => value.trim()).filter(Boolean) ?? []
);

const knownTypes = new Set<string>(USER_CHART_TYPE_CATALOG.map(item => item.chartType));
const unknownTypes = [...requestedTypes].filter(type => !knownTypes.has(type));
if (unknownTypes.length) throw new Error(`Неизвестные пользовательские типы: ${unknownTypes.join(", ")}`);
const runtimeCases: Array<[ChartFamily, string]> = requestedTypes.size > 0
  ? USER_CHART_TYPE_CATALOG.filter(item => requestedTypes.has(item.chartType))
    .map(item => [item.family, item.chartType])
  : Object.entries(FAMILY_RUNTIME_REPRESENTATIVES) as Array<[ChartFamily, string]>;

for (const [family, chartType] of runtimeCases) {
  test(`${family}: сохраняет и гидратирует ${chartType}`, async () => {
    test.setTimeout(240_000);
    test.skip(requestedTypes.size > 0 && !requestedTypes.has(chartType), "тип исключён focused-фильтром");
    const options = loadR7Options();
    test.skip(!options.enabled, "desktop R7 family smoke отключён");
    await mkdir(options.artifactRoot, { recursive: true });
    const presentationPath = path.join(options.artifactRoot, `chart-family-${chartType}-${Date.now()}.pptx`);
    await createBlankPresentation(presentationPath);
    let session: R7Session | undefined;
    const runtimeEvidence: Array<Record<string, unknown>> = [];
    const captures: CdpEventCapture[] = [];

    try {
      session = await new R7Application(options).openPresentation(presentationPath);
      const capture1 = await beginRuntimeCapture(session);
      captures.push(capture1);
      await waitForOfficeUi();
      let slider = new SliderDiagramDriver(session.cdp);
      await slider.openSliderTab();
      const original = session;
      await saveAndReopenChart(chartType, {
        editor: () => slider,
        saveAndRestart: async () => {
          await slider.saveChart();
          await slider.savePresentation();
          await waitForPersistedShape(presentationPath, chartType);
          await original.close({ save: false });
          session = undefined;
          const shapes = (await inspectSliderShapes(presentationPath)).filter(shape => shape.storage === "ole");
          expect(shapes).toHaveLength(1);
          expect(shapes[0]?.chartType).toBe(chartType);
          session = await new R7Application(options).openPresentation(presentationPath);
          captures.push(await beginRuntimeCapture(session));
          await waitForOfficeUi();
          slider = new SliderDiagramDriver(session.cdp);
          await slider.openSliderTab();
          await slider.openExistingChart();
        },
        savedTypes: async () => (await inspectSliderShapes(presentationPath)).filter(s=>s.storage==="ole").map(s=>s.chartType)
      });
      if (family !== "gantt") expect(await slider.readChartFingerprint()).toMatch(/^[a-f0-9]{64}$/);
      await slider.saveChart();
    } finally {
      for (const [phase, capture] of captures.entries()) {
        capture.stop();
        runtimeEvidence.push({
          phase: phase === 0 ? "create" : "restart",
          dropped: capture.dropped,
          exceptions: capture.events.map(event => {
            const details = event.exceptionDetails as Record<string, unknown> | undefined;
            return {
              text: details?.text,
              lineNumber: details?.lineNumber,
              columnNumber: details?.columnNumber,
              source: typeof details?.url === "string" ? details.url.split(/[?#]/)[0] : undefined
            };
          })
        });
      }
      try {
        await writeFile(presentationPath.replace(/\.pptx$/, "-runtime.json"),
          JSON.stringify({ chartType, runtimeEvidence }, null, 2));
      } finally {
        await session?.close({ save: false });
      }
    }
  });
}

async function waitForOfficeUi(): Promise<void> {
  await new Promise(resolve => setTimeout(resolve, 5_000));
}

async function waitForPersistedShape(presentationPath: string, chartType: string): Promise<void> {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    try {
      const shapes = await inspectSliderShapes(presentationPath);
      if (shapes.some(shape => shape.storage === "ole" && shape.chartType === chartType)) return;
    } catch {
      // Р‑7 может атомарно заменять PPTX во время записи.
    }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error(`OLE ${chartType} не появился в сохранённой презентации за 30 секунд`);
}

async function beginRuntimeCapture(session: R7Session): Promise<CdpEventCapture> {
  if (!(session.cdp instanceof CdpClient)) {
    throw new Error("R7 session не предоставляет CDP runtime capture");
  }
  const capture = session.cdp.captureEvents("Runtime.exceptionThrown", 100);
  try {
    await session.cdp.call("Runtime.enable");
    return capture;
  } catch (error) {
    capture.stop();
    throw error;
  }
}
