import { currentMacWorkspace } from "../../../../src/macos/scenario-workspace.js";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import os from "node:os";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "../../../../src/fixtures/macos-gui-fixtures.js";
import { loadR7Options } from "../../../../src/config/r7-options.js";
import { createBlankPresentation } from "../../../../src/presentation/blank-presentation.js";
import { inspectSliderShapes } from "../../../../src/ooxml/pptx-inspector.js";
import { MacR7Application, macR7Executable, type MacR7Session } from "../../../../src/r7/macos/r7-application.js";
import { SliderDiagramDriver } from "../../../../src/r7/slider/slider-diagram-driver.js";
import { verifyMacPayload } from "../../../../src/r7/macos/payload-identity.js";

test("Mac: bar сохраняет изменённые данные в PPTX и восстанавливает после restart", async ({ browserName }, testInfo) => {
  void browserName;
  test.setTimeout(180_000);
  test.skip(process.platform !== "darwin", "Сценарий macOS");
  test.skip(process.env.SLIDER_R7_MAC_ENABLED !== "true", "Включите SLIDER_R7_MAC_ENABLED=true");
  const options = { ...loadR7Options(), executablePath: process.env.SLIDER_R7_MAC_EXECUTABLE ?? macR7Executable,
    artifactRoot: currentMacWorkspace().artifactRoot, startupTimeoutMs: 45_000 };
  await mkdir(options.artifactRoot, { recursive: true });
  const presentation = path.join(options.artifactRoot, `bar-persistence-${Date.now()}.pptx`);
  await createBlankPresentation(presentation);
  const values = [[null, "План", "Факт"], ["A", 10, 12], ["B", 20, 18]];
  const changed = [[null, "План", "Факт"], ["A", 10, 15], ["B", 24, 18]];
  let session: MacR7Session | undefined;
  let phase = "payload-verification";
  let runtimeEvidence: unknown;
  let payloadEvidence: Awaited<ReturnType<typeof verifyMacPayload>> | undefined;
  try {
    const reference = process.env.SLIDER_R7_MAC_PAYLOAD_MANIFEST ?? path.resolve("artifacts/r7-macos/mac-payload-reference.json");
    payloadEvidence = await verifyMacPayload(reference);
    await writeFile(`${presentation}.payload.json`, JSON.stringify(payloadEvidence, null, 2));
    expect(payloadEvidence.plugin.matches, "Установленные assets не совпадают с пакетом задачи").toBe(true);
    expect(payloadEvidence.service.matchesKnownPackage, "Общий server binary не найден в Mac-пакетах задачи").toBe(true);
    phase = "startup";
    session = await new MacR7Application(options).openPresentation(presentation);
    const slider = new SliderDiagramDriver(session.cdp);
    phase = "create-chart";
    await slider.openSliderTab();
    const host = await promisify(execFile)("/usr/bin/sw_vers", ["-productVersion"]);
    const renderer = await session.cdp.evaluate(`({
      userAgent: navigator.userAgent, platform: navigator.platform, locale: navigator.language,
      devicePixelRatio: window.devicePixelRatio, viewport: { width: innerWidth, height: innerHeight },
      documentReadyState: document.readyState
    })`);
    runtimeEvidence = { os: host.stdout.trim(), kernel: os.release(), processArch: process.arch, renderer };
    await writeFile(`${presentation}.runtime.json`, JSON.stringify(runtimeEvidence, null, 2));
    await slider.openCreateChart();
    await slider.selectChartType("bar");
    await slider.createChart();
    await slider.setData(values);
    await expect.poll(()=>slider.readDataState(),{timeout:10_000,message:"Таблица применила исходные literal данные"}).toMatchObject({ values });
    const rows=()=>session!.cdp.evaluate(`(() => {
      const w=document.querySelector('iframe[name="frameEditor"]').contentDocument.querySelector('iframe[name="pluginFrameEditor"]').contentWindow;
      const d=w.SliderChartEditor.registry.getEditorController().getChartController().currentChartData;
      return d.datasets.map(x=>({label:x.label,values:x.values}));
    })()`);
    await expect.poll(rows,{timeout:10_000,message:"Исходные literal данные дошли до модели до следующего изменения"}).toEqual([{label:"A",values:[10,12]},{label:"B",values:[20,18]}]);
    phase = "edit-data";
    await slider.setData(changed);
    await expect.poll(()=>slider.readDataState(),{timeout:10_000,message:"Таблица применила изменённые literal данные"}).toMatchObject({ values: changed });
    await expect.poll(rows,{timeout:10_000,message:"Изменённые literal данные дошли до модели до Save"}).toEqual([{label:"A",values:[10,15]},{label:"B",values:[24,18]}]);
    await slider.saveChart();
    phase = "save-disk-native-menu";
    await session.savePresentationThroughMenu();
    const readSaved = async () => (await inspectSliderShapes(presentation))
      .filter(shape => shape.storage === "ole" && shape.chartType === "bar");
    await expect.poll(async () => (await readSaved()).map(shape => shape.model.datasets), { timeout: 20_000 })
      .toMatchObject([[{ label: "A", values: [10, 15] }, { label: "B", values: [24, 18] }]]);
    const saved = await readSaved();
    expect(saved).toHaveLength(1);
    phase = "restart";
    await session.close({ save: false }); session = undefined;
    session = await new MacR7Application(options).openPresentation(presentation);
    const reopened = new SliderDiagramDriver(session.cdp);
    await reopened.openSliderTab();
    await reopened.openExistingChart();
    await expect(reopened.readDataState()).resolves.toMatchObject({ values: changed });
    expect((await readSaved())[0]?.model).toEqual(saved[0]?.model);
    const screenshot = `${presentation}.after-restart.png`;
    await writeFile(screenshot, Buffer.from((await reopened.captureChartPng()).base64, "base64"));
    await testInfo.attach("chart-after-restart", { path: screenshot, contentType: "image/png" });
    phase = "complete";
  } finally {
    let cleanup = "failed";
    try { await session?.close({ save: false }); cleanup = "passed"; }
    finally {
      await writeFile(`${presentation}.manifest.json`, JSON.stringify({ platform: process.platform, phase, cleanup,
        status: phase === "complete" && cleanup === "passed" ? "passed" : "failed", presentation, payloadEvidence, runtimeEvidence,
        qualification: "Mac integration: Luckysheet API для данных; native меню Save; Cmd+S и native data-entry не аттестованы" }, null, 2));
    }
  }
});
