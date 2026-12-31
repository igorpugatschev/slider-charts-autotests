import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { loadR7Options } from "../../../../src/config/r7-options.js";
import { CdpClient } from "../../../../src/r7/cdp/cdp-client.js";
import { inspectSliderShapes } from "../../../../src/ooxml/pptx-inspector.js";
import { createBlankPresentation } from "../../../../src/presentation/blank-presentation.js";
import { SliderDiagramDriver } from "../../../../src/r7/slider/slider-diagram-driver.js";
import { R7Application, type R7Session } from "../../../../src/r7/windows/r7-application.js";

type LabelState = {
  key: string; text: string; x: number; y: number;
  pageX: number; pageY: number;
  manual: Record<string, unknown> | null;
};
type State = { labels: LabelState[]; values: unknown[]; sampleCount: number; dismissX: number; dismissY: number };

for (const chartType of ["bar", "groupedBar", "line"]) {
  for (const count of [1, 2]) {
    test(`28066: ${chartType}, ${count} категории — click, ESC, перенос и restart`, async () => {
      test.setTimeout(240_000);
      test.skip(chartType === "line" && count < 2, "Контракт пользователя 08.10.2026: рабочий линейный график содержит минимум две точки");
      const options = loadR7Options();
      test.skip(!options.enabled, "desktop Р‑7 выключен");
      await mkdir(options.artifactRoot, { recursive: true });
      const file = path.join(options.artifactRoot, `free-label-${chartType}-${count}-${Date.now()}.pptx`);
      await createBlankPresentation(file);
      let session: R7Session | undefined;
      const evidence: Record<string, unknown> = { taskId: 28066, chartType, count };
      try {
        session = await new R7Application(options).openPresentation(file);
        let slider = new SliderDiagramDriver(session.cdp);
        await slider.openSliderTab(); await slider.openCreateChart();
        await slider.selectChartType(chartType); await slider.createChart();
        await slider.setData([[null, ...Array.from({ length: count }, (_, i) => `Категория ${i + 1}`)],
          ["Серия", ...Array.from({ length: count }, (_, i) => 10 + i * 10)]]);
        if (chartType === "line") {
          await session.cdp.evaluate(`(() => {
            const frame = document.querySelector('iframe[name="frameEditor"]')?.contentDocument?.querySelector('iframe[name="pluginFrameEditor"]');
            const controller = frame.contentWindow.SliderChartEditor.registry.getEditorController().getChartController();
            if (!controller.isLabelsVisible(true)) controller.toggleLabelsVisibility(true);
            controller.currentChartData.datasets.forEach((dataset, datasetIndex) => dataset.values.forEach((_, pointIndex) =>
              controller.setDataLabelProperty({ datasetIndex, pointIndex }, 'isHidden', false)));
            controller.update();
          })()`);
        }
        await wait(1_000);
        evidence.setup = await readState(session);
        if (chartType === "line") evidence.lineSetup = await session.cdp.evaluate(`(() => {
          const frame = document.querySelector('iframe[name="frameEditor"]')?.contentDocument?.querySelector('iframe[name="pluginFrameEditor"]');
          const controller = frame.contentWindow.SliderChartEditor.registry.getEditorController().getChartController();
          return { model: JSON.parse(controller.currentChartData.serialize()),
            points: controller.currentChart.data.datasets.map(dataset => dataset.data),
            scales: Object.fromEntries(Object.entries(controller.currentChart.scales).map(([key, scale]) =>
              [key, { min: scale.min, max: scale.max, width: scale.width, height: scale.height }])),
            elements: controller.currentChart.getDatasetMeta(0).data.map(p => ({ x: p.x, y: p.y, skip: p.skip, options: p.options })) };
        })()`);
        if (chartType === "line" && count === 1 && session.cdp instanceof CdpClient) {
          const screenshot = await session.cdp.call<{ data: string }>("Page.captureScreenshot", { format: "png" });
          await writeFile(file.replace(/\.pptx$/, ".png"), Buffer.from(screenshot.data, "base64"));
        }
        await expect.poll(async () => (await readState(session!)).labels.length).toBeGreaterThanOrEqual(count);
        const initial = await readState(session);
        const selected = initial.labels[0]!;
        evidence.initial = initial;
        await session.cdp.dispatchMouseMove(selected.pageX, selected.pageY);
        await wait(150);
        const before = await readState(session);
        const label = findLabel(before, selected.key);

        await dismissMenu(session);
        await wait(100);
        await session.cdp.dispatchMouseMove(label.pageX, label.pageY);
        await wait(150);
        await session.cdp.dispatchMouseDown(label.pageX, label.pageY);
        await expect.poll(async () => (await readState(session!)).sampleCount, { timeout: 3_000 }).toBe(1);
        await session.cdp.dispatchMouseUp(label.pageX, label.pageY);
        await wait(1_000);
        await expect.poll(async () => (await readState(session!)).sampleCount).toBe(0);
        const click = await readState(session);
        evidence.beforeLongClick = before;
        evidence.longClick = click;
        expectPosition(findLabel(click, selected.key), label.x, label.y);
        expect(click.values).toEqual(initial.values);
        evidence.longClick = click;

        await dismissMenu(session);
        await wait(100);
        await session.cdp.dispatchMouseMove(label.pageX, label.pageY);
        await wait(150);
        await session.cdp.dispatchMouseDown(label.pageX, label.pageY);
        await expect.poll(async () => (await readState(session!)).sampleCount, { timeout: 3_000 }).toBe(1);
        await session.cdp.dispatchMouseMove(label.pageX + 65, label.pageY + 35);
        await wait(100);
        if (!(session.cdp instanceof CdpClient)) throw new Error("CDP keyboard недоступен");
        await session.cdp.call("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
        await session.cdp.call("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
        await session.cdp.dispatchMouseUp(label.pageX + 65, label.pageY + 35);
        await wait(250);
        await expect.poll(async () => (await readState(session!)).sampleCount).toBe(0);
        const cancelled = await readState(session);
        expectPosition(findLabel(cancelled, selected.key), label.x, label.y);
        expect(findLabel(cancelled, selected.key).manual).toEqual(label.manual);
        expect(cancelled.values).toEqual(initial.values);
        evidence.cancelled = cancelled;

        const start = findLabel(cancelled, selected.key);
        await dismissMenu(session);
        await wait(100);
        await session.cdp.dispatchMouseMove(start.pageX, start.pageY);
        await wait(150);
        await session.cdp.dispatchMouseDown(start.pageX, start.pageY);
        await expect.poll(async () => (await readState(session!)).sampleCount, { timeout: 3_000 }).toBe(1);
        for (let step = 1; step <= 5; step++) {
          await session.cdp.dispatchMouseMove(start.pageX + 65 * step / 5, start.pageY + 35 * step / 5);
        }
        await session.cdp.dispatchMouseUp(start.pageX + 65, start.pageY + 35);
        await expect.poll(async () => findLabel(await readState(session!), selected.key).manual).not.toBeNull();
        const moved = await readState(session);
        evidence.moved = moved;
        const actual = findLabel(moved, selected.key);
        expect(actual.x - start.x).toBeGreaterThan(1);
        expect(actual.y - start.y).toBeGreaterThan(1);
        expect(moved.values).toEqual(initial.values);
        evidence.moved = moved;
        await slider.saveChart(); await slider.savePresentation();
        await expect.poll(async () => (await inspectSliderShapes(file)).filter(shape =>
          shape.storage === "ole" && shape.chartType === chartType).length, { timeout: 30_000 }).toBe(1);
        await session.close({ save: false }); session = undefined;
        session = await new R7Application(options).openPresentation(file);
        slider = new SliderDiagramDriver(session.cdp);
        await wait(5_000);
        await slider.openSliderTab(); await slider.openExistingChart({ allowModelMigration: chartType === "line" });
        const restarted = await readState(session);
        expect(findLabel(restarted, selected.key).manual).toEqual(actual.manual);
        expect(restarted.values).toEqual(initial.values);
        evidence.restarted = restarted;
        await slider.saveChart();
      } finally {
        try { await writeFile(file.replace(/\.pptx$/, ".json"), JSON.stringify(evidence, null, 2)); }
        finally { await session?.close({ save: false }); }
      }
    });
  }
}

function findLabel(state: State, key: string): LabelState {
  const label = state.labels.find(item => item.key === key);
  if (!label) throw new Error(`метка ${key} недоступна`);
  return label;
}
function expectPosition(label: LabelState, x: number, y: number): void {
  expect(Math.abs(label.x - x)).toBeLessThanOrEqual(1);
  expect(Math.abs(label.y - y)).toBeLessThanOrEqual(1);
}
async function readState(session: R7Session): Promise<State> {
  return session.cdp.evaluate<State>(`(() => {
    const host = document.querySelector('iframe[name="frameEditor"]');
    const frame = host?.contentDocument?.querySelector('iframe[name="pluginFrameEditor"]');
    const controller = frame?.contentWindow?.SliderChartEditor?.registry?.getEditorController?.()?.getChartController?.();
    const chart = controller?.currentChart;
    if (!chart?.canvas) throw new Error('ChartJS runtime недоступен');
    const h = host.getBoundingClientRect(), f = frame.getBoundingClientRect(), c = chart.canvas.getBoundingClientRect();
    const labels = [...(chart.$datalabels?._labels ?? [])].filter(label => {
      const ctx = label.getContext();
      const dataset = chart.data.datasets[ctx.datasetIndex];
      return label.visible() && label.getModel()?.lines?.some(line => String(line).trim()) && !dataset.origin?.isSystem && !dataset.data[ctx.dataIndex]?.options?.origin?.isSystem;
    }).map(label => {
      const ctx = label.getContext(), model = label.getModel(), p = label.getHitbox().center;
      return { key: ctx.datasetIndex + ':' + ctx.dataIndex, text: (model.lines ?? []).join(' '),
        x: p.x, y: p.y, pageX: h.left + f.left + c.left + p.x * c.width / chart.width,
        pageY: h.top + f.top + c.top + p.y * c.height / chart.height,
        manual: model.manualPosition ?? null };
    });
    const values = chart.data.datasets.filter(ds => !ds.origin?.isSystem).map(ds => ds.data.map(p =>
      p && typeof p === 'object' ? { x: p.x, y: p.y, value: p.value } : p));
    return { labels, values, dismissX: h.left + f.left + c.left + 5, dismissY: h.top + f.top + c.top + 5, sampleCount: frame.contentDocument.querySelectorAll(".label-sample").length, rawLabels: [...(chart.$datalabels?._labels ?? [])].map(label => {
      const ctx = label.getContext(), model = label.getModel(), dataset = chart.data.datasets[ctx.datasetIndex];
      return { visible: label.visible(), system: dataset.origin?.isSystem,
        key: ctx.datasetIndex + ':' + ctx.dataIndex, display: model?.display,
        text: (model?.lines ?? []).join(' ') };
    }) };
  })()`);
}
async function wait(ms: number): Promise<void> { await new Promise(resolve => setTimeout(resolve, ms)); }

async function dismissMenu(session: R7Session): Promise<void> {
  const state = await readState(session);
  await session.cdp.dispatchMouseClick(state.dismissX, state.dismissY);
  await wait(150);
}
