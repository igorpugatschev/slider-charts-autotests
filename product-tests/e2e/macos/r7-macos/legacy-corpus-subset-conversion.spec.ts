import { createHash } from "node:crypto";
import { copyFile, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "../../../../src/fixtures/macos-gui-fixtures.js";
import { currentMacWorkspace } from "../../../../src/macos/scenario-workspace.js";
import { loadR7Options } from "../../../../src/config/r7-options.js";
import { compareCorpusModels, qualifyCorpusLayoutRounding } from "../../../../src/fixtures/legacy-conversion-corpus.js";
import { inspectSliderShapes } from "../../../../src/ooxml/pptx-inspector.js";
import { MacR7Application, MacHostSaveError, macR7Executable, type MacR7Session } from "../../../../src/r7/macos/r7-application.js";
import { CdpClient, type CdpEventCapture } from "../../../../src/r7/cdp/cdp-client.js";
import { verifyMacPayload } from "../../../../src/r7/macos/payload-identity.js";

/**
 * Конвертация legacy-диаграмм на уменьшенном корпусе.
 *
 * Канонический корпус (53 диаграммы, `CORPUS_SHA256`) на Mac с 8 ГБ RAM обрывается
 * `RangeError: createImageData ... Out of memory` — это ограничение среды, а не
 * доказанный дефект продукта. Производный корпус меньшего размера строится самим
 * продуктом (scripts/macos/build-corpus-subset.ts: R7 SDK DeleteSlide + штатный Save)
 * и используется только для проверки поведения «конвертация → Save → OLE на диске →
 * повторное открытие». Полный прогон 53 диаграмм остаётся BLOCKED_ENV.
 */
type Model = Record<string, unknown>;
type Inventory = { slide: number; id: string; model: Model }[];
const HOST = `const outer=document.querySelector('iframe[name="frameEditor"]'),doc=outer?.contentDocument,win=outer?.contentWindow,api=win?.Asc?.editor??win?.editor,logic=api?.WordControl?.m_oLogicDocument;`;
const hash = (value: unknown): string => createHash("sha256").update(JSON.stringify(value)).digest("hex");

// eslint-disable-next-line no-empty-pattern -- Playwright требует destructuring fixtures.
test("CORPUS-SUBSET: конвертация, Save и повторное открытие уменьшенного корпуса", async ({}, info) => {
  test.skip(process.platform !== "darwin" || process.env.SLIDER_R7_MAC_ENABLED !== "true", "Требуется Mac runner");
  test.setTimeout(900_000);

  const manifestPath = path.resolve(process.env.SLIDER_R7_MAC_CORPUS_MANIFEST ?? "artifacts/release-28554-mac-20261022/r7/corpus-subset-15.manifest.json");
  const manifest = JSON.parse(await readFile(manifestPath, "utf8")) as {
    sourceSha256: string; subsetSha256: string; subsetFile: string; keepSlideCount: number; sourceSlideCount: number; deviation: string;
  };
  const source = path.resolve(path.dirname(manifestPath), manifest.subsetFile);
  const sourceHash = createHash("sha256").update(await readFile(source)).digest("hex");
  expect(sourceHash, "SHA256 производного корпуса").toBe(manifest.subsetSha256);

  const originals = (await inspectSliderShapes(source))
    .filter((shape) => shape.storage === "legacy-shape")
    .map((shape) => ({ slideNumber: shape.slideNumber, chartType: (shape.model as { chartType?: string } | undefined)?.chartType, model: shape.model }));
  expect(originals.length, "Производный корпус должен содержать legacy-диаграммы").toBe(manifest.keepSlideCount);

  const options = { ...loadR7Options(), executablePath: macR7Executable, artifactRoot: currentMacWorkspace().artifactRoot, startupTimeoutMs: 90_000 };
  const file = path.join(options.artifactRoot, `corpus-subset-conversion-${Date.now()}.pptx`);
  await copyFile(source, file);
  const payload = await verifyMacPayload(process.env.SLIDER_R7_MAC_PAYLOAD_MANIFEST ?? path.resolve("artifacts/r7-macos/mac-payload-reference.json"));
  expect(payload.plugin.matches).toBe(true);
  expect(payload.service.matchesKnownPackage).toBe(true);

  const checks: Array<Record<string, unknown>> = [];
  const evidence: Record<string, unknown> = {
    phase: "open",
    status: "failed",
    corpus: { manifestPath, source, subsetSha256: manifest.subsetSha256, keepSlideCount: manifest.keepSlideCount, sourceSlideCount: manifest.sourceSlideCount },
    deviation: manifest.deviation,
    fullCorpusStatus: "BLOCKED_ENV",
    payload,
    checks,
  };
  let session: MacR7Session | undefined;
  let runtimeErrors: CdpEventCapture | undefined;
  let networkFailures: CdpEventCapture | undefined;
  let operationError: unknown;
  let cleanupError: unknown;

  const compare = (phase: string, actual: Inventory): Array<{ slide: number; paths: string[] }> => {
    const issues: Array<{ slide: number; paths: string[] }> = [];
    for (const original of originals) {
      const matches = actual.filter((item) => item.slide === original.slideNumber);
      const qualification = matches.length === 1 && phase === "disk-after-editor-save"
        ? qualifyCorpusLayoutRounding(original.model, matches[0]!.model)
        : undefined;
      if (qualification?.qualifiedPaths.length) checks.push({ phase: "layout-rounding", slide: original.slideNumber, qualifiedPaths: qualification.qualifiedPaths });
      const paths = matches.length === 1
        ? compareCorpusModels(qualification?.expected ?? original.model, matches[0]!.model)
        : ["/ole-count"];
      if (paths.length) issues.push({ slide: original.slideNumber, paths });
    }
    if (actual.length !== originals.length) issues.push({ slide: 0, paths: ["/total-count"] });
    checks.push({ phase, count: actual.length, issues, modelHashes: actual.map((item) => ({ slide: item.slide, type: item.model.chartType, hash: hash(item.model) })) });
    return issues;
  };

  try {
    session = await new MacR7Application(options).openPresentation(file);
    runtimeErrors = nativeCdp(session).captureEvents("Runtime.exceptionThrown", 50);
    await nativeCdp(session).call("Runtime.enable");
    networkFailures = nativeCdp(session).captureEvents("Network.loadingFailed", 50);
    await nativeCdp(session).call("Network.enable");

    await expect.poll(() => session!.cdp.evaluate<number>(`(()=>{${HOST}return logic?.Slides?.length??0;})()`), { timeout: 30_000 }).toBe(originals.length);
    await nativeClick(session, false, "doc.querySelector('a[data-tab=\"slider-diagram\"]')");
    expect((await inventory(session)).length, "Исходник не содержит OLE").toBe(0);
    // Контроль: состояние Save до конвертации отделяет дефект конвертации от общего состояния документа.
    checks.push({ phase: "save-state-before-conversion", state: await saveState(session) });

    evidence.phase = "convert";
    const probe = await startConverterObservation(session);
    await nativeClick(session, false, "doc.querySelector('#btn-convert-chart button')");
    await expect.poll(async () => (await inventory(session!)).length, { timeout: 240_000, message: "Все legacy-диаграммы должны стать OLE" }).toBe(originals.length);
    const hostIssues = compare("host-converted", await inventory(session));
    const completed = { value: await waitConverterObservation(session, probe, 240_000) };
    checks.push({ phase: "conversion-ui", ...completed });
    expect(completed.value, "Штатный converter завершился до Save").not.toBeNull();
    checks.push({ phase: "save-state-before", state: await saveState(session) });

    evidence.phase = "disk-save";
    const mtimeBefore = (await stat(file)).mtimeMs;
    const saveAttempts: Array<Record<string, unknown>> = [];
    try {
      await session.savePresentationThroughMenu();
      saveAttempts.push({ path: "toolbar-or-file-menu", ok: true });
    } catch (error) {
      const saveError = error instanceof MacHostSaveError ? error : undefined;
      saveAttempts.push({
        path: "toolbar-or-file-menu",
        ok: false,
        code: error instanceof Error ? error.message : String(error),
        toolbarUnavailableReason: saveError?.toolbarUnavailableReason,
        targets: saveError?.targets,
      });
      // Диагностика границы дефекта: стандартный пользовательский путь Cmd+S отделяет
      // «кнопка/пункт меню отключены» от «сохранение невозможно».
      await nativeCdp(session).call("Page.bringToFront");
      await dispatchMetaS(session);
      const written = await expect
        .poll(async () => (await stat(file)).mtimeMs > mtimeBefore, { timeout: 30_000, message: "Cmd+S должен записать документ на диск" })
        .toBe(true)
        .catch(() => false);
      saveAttempts.push({
        path: "keyboard-meta-s",
        ok: written,
        oleCountOnDisk: (await inspectSliderShapes(file)).filter((shape) => shape.storage === "ole").length,
        saveStateAfter: await saveState(session),
      });
    }
    checks.push({ phase: "save-attempts", attempts: saveAttempts });
    checks.push({ phase: "save-state-after", state: await saveState(session) });
    const oleOnDisk = (await inspectSliderShapes(file)).filter((shape) => shape.storage === "ole").length;
    expect(oleOnDisk, "После Save на диске должно быть столько же OLE, сколько в хосте; попытки Save — в checks/save-attempts").toBe(originals.length);
    const diskIssues = compare("disk", await diskModels(file));

    evidence.phase = "restart";
    const oldPid = session.pid;
    await session.close({ save: false });
    session = undefined;
    session = await new MacR7Application(options).openPresentation(file);
    await expect.poll(() => session!.cdp.evaluate<number>(`(()=>{${HOST}return logic?.Slides?.length??0;})()`), { timeout: 30_000 }).toBe(originals.length);
    expect(session.pid, "Новый процесс Р-7").not.toBe(oldPid);
    checks.push({ phase: "restart", oldPid, newPid: session.pid });
    const restartIssues = compare("restarted-host", await inventory(session));

    const failures = [...hostIssues, ...diskIssues, ...restartIssues];
    expect(failures.map((item) => ({ slide: item.slide, paths: item.paths })), "Сохранность исходных полей после конвертации").toEqual([]);
    evidence.status = "passed";
    evidence.phase = "complete";
  } catch (error) {
    operationError = error;
    evidence.failureKind = error instanceof Error ? error.name : "UnknownError";
    evidence.phaseAtFailure = evidence.phase;
    if (session) {
      try {
        checks.push({ phase: "failure-host", inventory: (await inventory(session)).map((item) => ({ slide: item.slide, type: item.model.chartType, hash: hash(item.model) })) });
      } catch {
        evidence.hostProbe = "unavailable";
      }
      try {
        const shot = await nativeCdp(session).call<{ data: string }>("Page.captureScreenshot", { format: "png" });
        await writeFile(`${file}.failure.png`, Buffer.from(shot.data, "base64"));
      } catch {
        evidence.screenshot = "unavailable";
      }
    }
  } finally {
    evidence.runtimeErrors = runtimeErrors?.events.map((event) => {
      const details = (event as { exceptionDetails?: { text?: string; lineNumber?: number; url?: string; exception?: { description?: string } } }).exceptionDetails;
      return { text: details?.text, line: details?.lineNumber, urlPath: details?.url?.split("?")[0], description: details?.exception?.description?.split("\n")[0]?.slice(0, 200) };
    });
    evidence.networkFailures = networkFailures?.events.map((event) => ({ type: event.type, errorText: event.errorText, canceled: event.canceled }));
    runtimeErrors?.stop();
    networkFailures?.stop();
    try {
      await session?.close({ save: false });
      evidence.cleanup = "passed";
    } catch (error) {
      cleanupError = error;
      evidence.cleanup = "failed";
    }
    const sourceUnchanged = createHash("sha256").update(await readFile(source)).digest("hex") === manifest.subsetSha256;
    evidence.sourceUnchanged = sourceUnchanged;
    if (!sourceUnchanged) {
      evidence.status = "failed";
      operationError ??= new Error("CORPUS_SUBSET_CHANGED");
    }
    if (cleanupError) evidence.status = "failed";
    await writeFile(`${file}.subset-conversion.json`, JSON.stringify(evidence, null, 2));
    await info.attach("corpus-subset-conversion", { path: `${file}.subset-conversion.json`, contentType: "application/json" });
  }
  if (operationError) throw operationError;
  if (cleanupError) throw cleanupError;
});

async function inventory(session: MacR7Session): Promise<Inventory> {
  return session.cdp.evaluate(`(()=>{${HOST}if(logic?.Slides?.length===undefined)throw new Error('CORPUS_SLIDE_COUNT');return logic.Slides.flatMap((slide,index)=>slide.cSld.spTree.filter(o=>o.isOleObject?.()).map(o=>({slide:index+1,id:String(o.Get_Id?.()??o.Id??o.id),model:JSON.parse(o.m_sData)})));})()`);
}

async function diskModels(file: string): Promise<Inventory> {
  const shapes = await inspectSliderShapes(file);
  return shapes.filter((shape) => shape.storage === "ole").map((shape) => ({ slide: shape.slideNumber, id: shape.shapeName, model: shape.model }));
}

async function startConverterObservation(session: MacR7Session): Promise<string> {
  const key = `__qaSubsetConverter${Date.now()}`;
  await session.cdp.evaluate(`(()=>{const state={seenFrame:false,seenReady:false,closed:false},key=${JSON.stringify(key)};window[key]=state;const deadline=Date.now()+240000;const probe=()=>{${HOST}const frames=[...(doc?.querySelectorAll('iframe')??[])].filter(f=>/migrate-from-ms-office/.test(f.src)&&f.getBoundingClientRect().width>0&&f.getBoundingClientRect().height>0);if(frames.length)state.seenFrame=true;for(const f of frames){const text=f.contentDocument?.querySelector('.progress_text')?.textContent?.trim();if(/^(Готово|Done|Ready)!$/.test(text??''))state.seenReady=true;}state.closed=state.seenFrame&&state.seenReady&&!frames.length;if(!state.closed&&Date.now()<deadline)setTimeout(probe,25);};probe();})()`);
  return key;
}

async function waitConverterObservation(session: MacR7Session, key: string, timeout: number): Promise<{ seenFrame: boolean; seenReady: boolean; closed: boolean } | null> {
  let state: { seenFrame: boolean; seenReady: boolean; closed: boolean } | null = null;
  await expect.poll(async () => {
    state = await session.cdp.evaluate(`window[${JSON.stringify(key)}]??null`);
    return state?.closed === true;
  }, { timeout, message: "Положительный UI receipt: converter появился, Готово!, закрылся" }).toBe(true);
  return state;
}

async function nativeClick(session: MacR7Session, plugin: boolean, target: string): Promise<void> {
  let point: { x: number; y: number } | null = null;
  await expect.poll(async () => {
    point = await session.cdp.evaluate(`(()=>{const outer=document.querySelector('iframe[name="frameEditor"]'),frame=${plugin ? "outer?.contentDocument?.querySelector('iframe[name=\"pluginFrameEditor\"]')" : "outer"},doc=frame?.contentDocument;if(!doc)return null;const e=${target};if(!e)return null;const r=e.getBoundingClientRect(),hit=doc.elementFromPoint(r.x+r.width/2,r.y+r.height/2),style=doc.defaultView.getComputedStyle(e);if(!r.width||!r.height||e.disabled||style.visibility==='hidden'||!e.contains(hit))return null;const a=outer.getBoundingClientRect(),b=${plugin ? "frame.getBoundingClientRect()" : "{x:0,y:0}"};return{x:a.x+b.x+r.x+r.width/2,y:a.y+b.y+r.y+r.height/2};})()`);
    return !!point;
  }, { timeout: 20_000, message: "Видимая native цель" }).toBe(true);
  await session.cdp.dispatchMouseClick(point!.x, point!.y);
}

async function saveState(session: MacR7Session): Promise<unknown> {
  return session.cdp.evaluate(`(()=>{${HOST}const history=win.AscCommon?.History,read=(o,k)=>{try{const v=o?.[k];return typeof v==='function'?v.call(o):typeof v==='boolean'||typeof v==='number'?v:null;}catch{return null;}};return {modified:read(api,"isDocumentModified"),canSave:read(api,"isDocumentCanSave"),history:Object.fromEntries(['Have_Changes','Can_Undo','Index','SavedIndex','UserSavedIndex'].map(k=>[k,read(history,k)])),saveNodes:[...doc.querySelectorAll('#slot-btn-dt-save .btn-save,#btn-save,#header-btn-save,#id-toolbar-btn-save')].map(e=>({id:e.id,disabled:!!e.disabled||!!e.closest('.disabled,[aria-disabled="true"]')}))};})()`);
}

async function dispatchMetaS(session: MacR7Session): Promise<void> {
  // macOS virtual keycode: S = 1 (31 — это O, прежний прогон из-за этого был недействителен).
  const common = { key: "s", code: "KeyS", windowsVirtualKeyCode: 83, nativeVirtualKeyCode: 1, modifiers: 4 };
  await nativeCdp(session).call("Input.dispatchKeyEvent", { type: "keyDown", ...common });
  await nativeCdp(session).call("Input.dispatchKeyEvent", { type: "keyUp", ...common });
}

function nativeCdp(session: MacR7Session): CdpClient {
  if (!(session.cdp instanceof CdpClient)) throw new Error("TESTABILITY_GAP: native CDP input");
  return session.cdp;
}
