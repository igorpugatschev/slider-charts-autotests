import { currentMacWorkspace } from "../../src/macos/scenario-workspace.js";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, test as base } from "../../src/fixtures/macos-gui-fixtures.js";
import { loadR7Options } from "../../src/config/r7-options.js";
import { createBlankPresentation } from "../../src/presentation/blank-presentation.js";
import { inspectSliderShapes } from "../../src/ooxml/pptx-inspector.js";
import { MacR7Application, macR7Executable, type MacR7Session } from "../../src/r7/macos/r7-application.js";
import { qualifyMacCategoryFormulaSlots } from "../../src/r7/macos/persistence-model.js";
import { verifyMacPayload } from "../../src/r7/macos/payload-identity.js";
import { SliderDiagramDriver } from "../../src/r7/slider/slider-diagram-driver.js";

export const test = base.extend<{ mac: MacCase }>({
  // eslint-disable-next-line no-empty-pattern -- Playwright требует destructuring.
  mac: async ({}, use, info) => {
    base.skip(process.platform !== "darwin" || process.env.SLIDER_R7_MAC_ENABLED !== "true", "Требуется включённый Mac runner");
    base.setTimeout(180_000);
    const options = { ...loadR7Options(), executablePath: macR7Executable,
      artifactRoot: currentMacWorkspace().artifactRoot, startupTimeoutMs: 45_000 };
    await mkdir(options.artifactRoot, { recursive: true });
    const file = path.join(options.artifactRoot, `${info.title.replace(/[^a-zA-Z0-9-]/g, "_")}-${Date.now()}.pptx`);
    const payload = await verifyMacPayload(process.env.SLIDER_R7_MAC_PAYLOAD_MANIFEST ?? path.resolve("artifacts/r7-macos/mac-payload-reference.json"));
    expect(payload.plugin.matches).toBe(true);
    expect(payload.service.matchesKnownPackage).toBe(true);
    await createBlankPresentation(file);
    const mac = new MacCase(file, options);
    let operationError: unknown, cleanupError: unknown;
    try { await mac.open(); await use(mac); }
    catch (error) { operationError=error; }
    try { await mac.session?.close({ save: false }); }
    catch (error) { cleanupError=error; }
    await writeFile(`${file}.receipt.json`, JSON.stringify({ title: info.title,
      status: operationError || cleanupError ? "failed" : info.status,
      cleanup: cleanupError ? String(cleanupError) : "passed", expectedStatus: info.expectedStatus,
      errors: [...info.errors.map(e=>e.message), ...[operationError,cleanupError].filter(Boolean).map(String)],
      payload, observations:mac.observations,file },null,2));
    if (operationError && cleanupError) throw new AggregateError([operationError,cleanupError],"Mac case и cleanup завершились ошибками");
    if (operationError) throw operationError;
    if (cleanupError) throw cleanupError;
  }
});

export class MacCase {
  session!: MacR7Session;
  slider!: SliderDiagramDriver;
  observations: unknown[] = [];
  constructor(readonly file: string, private readonly options: ReturnType<typeof loadR7Options>) {}
  async open() {
    this.session = await new MacR7Application(this.options).openPresentation(this.file);
    this.slider = new SliderDiagramDriver(this.session.cdp);
    await this.slider.openSliderTab();
  }
  async create(type: string) {
    await this.slider.openCreateChart();
    await this.slider.selectChartType(type);
    await this.slider.createChart();
    await expect(this.slider.readEditorState()).resolves.toMatchObject({ chartType: type, editorOpen: true });
  }
  private readModel() {
    return this.session.cdp.evaluate(`(() => {
      const frame=document.querySelector('iframe[name="frameEditor"]')?.contentDocument?.querySelector('iframe[name="pluginFrameEditor"]');
      return JSON.parse(frame.contentWindow.SliderChartEditor.registry.getEditorController().getChartController().currentChartData.serialize());
    })()`);
  }
  async saveRestart(type: string, options?: { qualifyEmptyCategoryFormulaSlots: true }) {
    const before = await this.readModel();
    await this.slider.saveChart();
    // Закрытый iframe ещё не доказывает завершение асинхронной вставки в host.
    const readHostModels = () => this.session.cdp.evaluate<unknown[]>(`(() => {
      const win=document.querySelector('iframe[name="frameEditor"]')?.contentWindow;
      const api=win?.Asc?.editor??win?.editor,logic=api?.WordControl?.m_oLogicDocument;
      if(!Array.isArray(logic?.Slides))throw new Error('TESTABILITY_GAP: Mac host model unavailable');
      return logic.Slides.flatMap(slide=>slide.cSld.spTree.filter(shape=>shape.isOleObject?.()))
        .map(shape=>JSON.parse(shape.m_sData));
    })()`);
    await expect.poll(readHostModels, { timeout: 30_000,
      message: "Mac host OLE должен содержать модель до native Save" }).toMatchObject([before]);
    this.observations.push({ phase: "host-before-native-save", models: await readHostModels() });
    await this.session.savePresentationThroughMenu();
    await expect.poll(async () => {
      try { return (await inspectSliderShapes(this.file)).filter(s => s.storage === "ole" && s.chartType === type).length; }
      catch { return -1; }
    }, { timeout: 20_000 }).toBe(1);
    const saved = (await inspectSliderShapes(this.file)).find(s => s.storage === "ole" && s.chartType === type)!;
    // Save добавляет spreadsheet metadata к ещё не редактированной default таблице.
    // Существовавшие поля/данные обязаны сохраниться; новые поля проверяет полный disk→reopen oracle.
    expect(saved.model).toMatchObject(before as Record<string, unknown>);
    this.observations.push({ phase: "disk", model: saved.model });
    const pid = this.session.pid;
    await base.step("reopen saved presentation", async () => {
      await this.session.close({ save: false });
      await this.open();
      expect(this.session.pid).not.toBe(pid);
      await this.slider.openExistingChart();
      await expect(this.slider.readEditorState()).resolves.toMatchObject({ chartType: type, editorOpen: true });
      expect((await inspectSliderShapes(this.file)).find(s => s.chartType === type)?.model).toEqual(saved.model);
    });
    const reopened = await base.step("read reopened model", () => this.readModel());
    this.observations.push({phase:"reopened",model:reopened});
    if (type === "gantt") {
      // Layout хранится через float projection; данные/даты/подписи сравниваются точно.
      // Новые derived поля не считаются потерей исходных. Известные geometry поля
      // ограничены гораздо строже одного Mac device pixel, произвольные числа не округляются.
      const oracle = (value: unknown, key=""): unknown => {
        if (typeof value === "number" && key === "aspectRatio") return expect.closeTo(value,6);
        if (typeof value === "number" && key === "labelWidth") return expect.closeTo(value,4);
        if (Array.isArray(value)) return value.map(item=>oracle(item));
        if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([name,item])=>[name,oracle(item,name)]));
        return value;
      };
      expect(reopened).toMatchObject(oracle(saved.model) as Record<string,unknown>);
      this.observations.push({scope:"Gantt: original fields preserved; aspectRatio tolerance5e-7,labelWidth5e-5; derived order additions characterization"});
    } else {
      const expected = options?.qualifyEmptyCategoryFormulaSlots ? qualifyMacCategoryFormulaSlots(saved.model, reopened) : saved.model;
      if (options?.qualifyEmptyCategoryFormulaSlots) this.observations.push({ scope: "Only empty contexts.formulas.categoryLabels -> exact null slots; all other model fields strict" });
      expect(reopened).toEqual(expected);
    }
    return saved.model;
  }
}
