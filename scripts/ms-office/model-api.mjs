/**
 * Доступ к модели диаграммы в веб-редакторе Slider Diagram через CDP.
 *
 * Используется публичная фабрика `SliderChartEditor` установленного payload:
 *   - window.__sliderModel          — единственный экземпляр фабрики;
 *   - window.__sliderController()   — текущий контроллер диаграммы;
 *   - window.__sliderData()         — текущая модель (IChartData).
 *
 * Команды:
 *   node scripts/ms-office/model-api.mjs read  --port 9335 --out <file>
 *   node scripts/ms-office/model-api.mjs style --port 9335 --spec <json> --out <file>
 *   node scripts/ms-office/model-api.mjs links --port 9335 --out <file>
 *
 * `style` применяет к текущей диаграмме заданный набор стилевых литералов
 * (цвета рядов, толщина границы, флаги градиента/сглаживания, видимость осей)
 * через публичные createDataController/restore/update. Это подготовка fixture,
 * а не оракул: ожидаемые значения задаются тестом.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const EDITOR_PAGE_MARKER = "editor.html";

function parseArguments(argv) {
  const [command, ...rest] = argv;
  const options = { command, port: 9335, out: null, spec: null };
  for (let index = 0; index < rest.length; index += 1) {
    const flag = rest[index];
    const value = rest[index + 1];
    if (flag === "--port") { options.port = Number(value); index += 1; }
    else if (flag === "--out") { options.out = value; index += 1; }
    else if (flag === "--spec") { options.spec = value; index += 1; }
    else throw new Error(`UNKNOWN_FLAG: ${flag}`);
  }
  if (!["read", "style", "links"].includes(options.command)) throw new Error(`UNKNOWN_COMMAND: ${options.command}`);
  return options;
}

async function findEditorPage(browser) {
  for (const context of browser.contexts()) {
    for (const page of context.pages()) {
      if (page.url().includes(EDITOR_PAGE_MARKER)) return page;
    }
  }
  return null;
}

/** Привязка фабрики payload к window (по прототипу, как в integration-спеке). */
async function bindFacade(page) {
  const context = page.context();
  const session = await context.newCDPSession(page);
  try {
    const prototype = await session.send("Runtime.evaluate", { expression: "SliderChartEditor.prototype" });
    if (!prototype.result?.objectId) return { bound: false, reason: "FACADE_PROTOTYPE_MISSING" };
    const objects = await session.send("Runtime.queryObjects", { prototypeObjectId: prototype.result.objectId });
    if (!objects.objects?.objectId) return { bound: false, reason: "FACADE_QUERY_FAILED" };
    const binding = await session.send("Runtime.callFunctionOn", {
      objectId: objects.objects.objectId,
      functionDeclaration: `function () {
        if (this.length !== 1) return this.length;
        window.__sliderModel = this[0];
        window.__sliderController = () => window.__sliderModel.chartEditor.getChartController();
        window.__sliderData = () => window.__sliderController().currentChartData;
        return 1;
      }`,
      returnByValue: true
    });
    const count = binding.result?.value;
    return count === 1 ? { bound: true } : { bound: false, reason: `FACADE_COUNT_${count}` };
  } finally {
    await session.detach().catch(() => {});
  }
}

async function run() {
  const options = parseArguments(process.argv.slice(2));
  const report = { command: options.command, port: options.port, ok: false };

  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${options.port}`);
  try {
    const page = await findEditorPage(browser);
    if (!page) {
      report.reason = "EDITOR_PAGE_NOT_FOUND";
      return report;
    }
    report.url = page.url();

    const binding = await bindFacade(page);
    report.binding = binding;
    if (!binding.bound) {
      report.reason = binding.reason ?? "FACADE_NOT_BOUND";
      return report;
    }

    if (options.command === "read") {
      report.model = JSON.parse(await page.evaluate(() => window.__sliderModel.getSerializedData()));
      report.chartType = report.model.chartType;
      report.dataLinks = await page.evaluate(() => window.__sliderModel.getDataLinks?.() ?? []);
      report.dependencies = await page.evaluate(() => window.__sliderModel.getDependencies?.() ?? []);
      report.ok = true;
      return report;
    }

    if (options.command === "links") {
      report.dataLinks = await page.evaluate(() => window.__sliderModel.getDataLinks?.() ?? []);
      report.dependencies = await page.evaluate(() => window.__sliderModel.getDependencies?.() ?? []);
      report.ok = true;
      return report;
    }

    // style: применить заданные литералы к текущей модели и перерисовать
    const spec = JSON.parse(await readFile(options.spec, "utf8"));
    const before = JSON.parse(await page.evaluate(() => window.__sliderModel.getSerializedData()));
    const applied = await page.evaluate(async (style) => {
      const controller = window.__sliderController();
      const data = window.__sliderData();
      const raw = JSON.parse(window.__sliderModel.getSerializedData());
      const recolor = (list, hex) => list.map((entry) => {
        const stops = Array.isArray(entry?.colors) && entry.colors.length ? entry.colors : [{ value: hex }];
        return { ...entry, colors: stops.map(() => ({ value: hex })) };
      });
      if (Array.isArray(style.colors) && style.colors.length) {
        for (const dataset of raw.datasets ?? []) {
          const palette = style.colors;
          dataset.colors = (dataset.colors ?? []).map((entry, pointIndex) => {
            const hex = palette[pointIndex % palette.length];
            const stops = Array.isArray(entry?.colors) && entry.colors.length ? entry.colors : [{ value: hex }];
            return { ...entry, colors: stops.map(() => ({ value: hex })) };
          });
        }
        if (raw.contexts?.data?.finalsDataset) {
          raw.contexts.data.finalsDataset.colors = recolor(raw.contexts.data.finalsDataset.colors ?? [], style.colors[0]);
        }
      }
      if (style.useGradient === false || style.useSmooth === false) {
        raw.contexts = { ...(raw.contexts ?? {}), style: { ...(raw.contexts?.style ?? {}) } };
        if (style.useGradient === false) raw.contexts.style.useGradient = false;
        if (style.useSmooth === false) raw.contexts.style.useSmooth = false;
      }
      if (style.axes) {
        raw.chartOptions = { ...(raw.chartOptions ?? {}), scales: { ...(raw.chartOptions?.scales ?? {}) } };
        for (const axis of ["x", "y"]) {
          if (typeof style.axes[axis] !== "boolean") continue;
          if (!raw.chartOptions.scales[axis]) continue;
          raw.chartOptions.scales[axis] = { ...raw.chartOptions.scales[axis], display: style.axes[axis] };
        }
      }
      const restored = data.restore(raw, true);
      await controller.update();
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))));
      const after = JSON.parse(window.__sliderModel.getSerializedData());
      return {
        restored,
        chartType: after.chartType,
        colors: (after.datasets ?? []).map((item) => (item.colors ?? []).map((entry) => entry.colors?.[0]?.value ?? null)),
        useGradient: after.contexts?.style?.useGradient,
        useSmooth: after.contexts?.style?.useSmooth,
        scales: after.chartOptions?.scales
      };
    }, spec);
    report.before = { chartType: before.chartType, dataLabels: before.dataLabels, datasets: before.datasets?.map((item) => ({ label: item.label, values: item.values })) };
    report.applied = applied;
    report.after = JSON.parse(await page.evaluate(() => window.__sliderModel.getSerializedData()));
    report.ok = Boolean(applied?.restored !== false);
    return report;
  } finally {
    await browser.close().catch(() => {});
  }
}

try {
  const report = await run();
  if (report.command !== "read") delete report.model;
  const outIndex = process.argv.indexOf("--out");
  if (outIndex > 0) {
    const out = process.argv[outIndex + 1];
    await mkdir(path.dirname(path.resolve(out)), { recursive: true });
    await writeFile(out, `${JSON.stringify(report, null, 2)}\n`);
  }
  console.log(JSON.stringify(report, null, 2).slice(0, 800));
  process.exitCode = report.ok ? 0 : 1;
} catch (error) {
  console.log(JSON.stringify({ ok: false, reason: "DRIVER_ERROR", error: String(error) }, null, 2));
  process.exitCode = 1;
}
