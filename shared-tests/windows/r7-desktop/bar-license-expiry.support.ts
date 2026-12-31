import { createHash } from "node:crypto";
import { expect } from "@playwright/test";
import { inspectSliderShapes } from "../../../src/ooxml/pptx-inspector.js";
import type { SliderDiagramDriver} from "../../../src/r7/slider/slider-diagram-driver.js";
import { type BarWatermarkState } from "../../../src/r7/slider/slider-diagram-driver.js";


export const PHASE = process.env.SLIDER_R7_LICENSE_EXPIRY_PHASE;

export const CHART_TYPE = process.env.SLIDER_R7_CHART_TYPE === "100percent"
  ? "100percent" : "bar";

export const CHART_NAME = CHART_TYPE === "100percent"
  ? "100% гистограмма с накоплением" : "Гистограмма с накоплением";

export const PRESENTATION = `${CHART_TYPE}-license-expiry.pptx`;

export const ARM_EVIDENCE = `${CHART_TYPE}-license-expiry-arm.json`;

export const VERIFY_EVIDENCE = `${CHART_TYPE}-license-expiry-verify.json`;


export async function expectRole(
  slider: SliderDiagramDriver,
  role: "FREE" | "ENTERPRISE"
): Promise<void> {
  await expect(slider.readStoredLicense()).resolves.toMatchObject({ license: role });
}


export async function expectWatermark(
  slider: SliderDiagramDriver,
  role: "FREE" | "ENTERPRISE"
): Promise<BarWatermarkState> {
  const state = await slider.readBarWatermarkState();
  expect(state).toMatchObject({
    license: role,
    exportWithWatermark: role === "FREE",
    watermarkConfigured: true
  });
  return state;
}


export async function waitForSavedChart(filePath: string): Promise<void> {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    try {
      const charts = (await inspectSliderShapes(filePath)).filter(
        shape => shape.storage === "ole" && shape.chartType === CHART_TYPE
      );
      if (charts.length === 1) return;
    } catch {
      // Р-7 может удерживать файл во время атомарного сохранения.
    }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error(`Р-7 не сохранил OLE: ${CHART_NAME}`);
}


export function sha256(content: Buffer): string {
  return createHash("sha256").update(content).digest("hex");
}


export function waitForOfficeUi(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, 5_000));
}


export function waitForProcessRelease(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, 1_000));
}
