// Linux-раннер базового сценария: все типы диаграмм в одной презентации,
// сохранение каждой диаграммы в документ, перезапуск редактора и проверка,
// что все диаграммы сохранились.
//
// PASS требует: диаграмма создана И сохранена И найдена после переоткрытия,
// файл документа непустой. Создание без сохранения PASS не даёт.
import { mkdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createBlankPresentation } from "../src/presentation/blank-presentation.js";
import { CdpClient } from "../src/r7/cdp/cdp-client.js";
import {
  buildDisplayProbeCommand,
  buildScreenCaptureCommand,
  buildStartDisplayCommand,
  isDisplayReady,
  isScreenCaptureSucceeded
} from "../src/r7/linux/display.js";
import { resolveLinuxR7Config, resolveLinuxRunOptions } from "../src/r7/linux/linux-host.js";
import { linuxJobReceipt } from "../src/r7/linux/run-receipt.js";
import { withLinuxRunSessions } from "../src/r7/linux/owned-session.js";
import { createLinuxNoticeObserver } from "../src/r7/linux/known-notice.js";
import { LocalLinuxHost } from "../src/r7/linux/local-host.js";
import { LinuxProcessBackend } from "../src/r7/linux/process-backend.js";
import { LinuxTargetDiscovery } from "../src/r7/linux/target-discovery.js";
import { saveMacHostDocument } from "../src/r7/macos/r7-application.js";
import { SliderDiagramDriver } from "../src/r7/slider/slider-diagram-driver.js";
import { USER_CHART_TYPE_CATALOG } from "../src/scenarios/charts/chart-type-catalog.js";
import { assertOpenChart, assertSavedCharts, createAndCheckChart } from "../src/scenarios/charts/chart-persistence.js";

import {sharedEntry} from '../src/config/shared-runner.js';
const dispatch=await sharedEntry('linux');
const selectedType=dispatch?.type;
const ROOT=fileURLToPath(new URL("../",import.meta.url));
const run=resolveLinuxRunOptions(process.env,ROOT);
const DEBUG_PORT=run.debugPort, RUN_ID=run.runId, RUN_DIR=run.runDir, LIMIT=run.limit;
const EVIDENCE=path.join(RUN_DIR,"evidence.json");
const host=new LocalLinuxHost();
const config=resolveLinuxR7Config({env:process.env,repoRoot:ROOT});
let cleanupPassed=true;

const backend = new LinuxProcessBackend(host, config);
const discovery = new LinuxTargetDiscovery(host, config);

interface ChartResult {
  chartType: string;
  created: boolean;
  saved?: boolean;
  reopened?: string;
  error?: string;
}

interface RunEvidence {
  noticeEvents:unknown[];
  runId: string;
  environment: Record<string, unknown>;
  steps: unknown[];
  charts: ChartResult[];
  verdict: string;
  limitations: string[];
}

const evidence: RunEvidence = {
  noticeEvents:[],
  runId: RUN_ID,
  environment: {},
  steps: [],
  charts: [],
  verdict: "RUNNING",
  limitations: []
};

function log(message: string): void {
  console.log(`[linux-runner] ${message}`);
}

function pause(milliseconds: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, milliseconds));
}

async function displayReady(): Promise<boolean> {
  // Внешний дисплей (WSLg) может быть уже поднят платформой: тогда Xvfb не нужен.
  if (process.env.SLIDER_R7_LINUX_EXTERNAL_DISPLAY === "1") return true;
  const probe = await host.exec(buildDisplayProbeCommand(config.display));
  return isDisplayReady(probe.stdout);
}

/**
 * Дисплей для продукта. Xvfb обязан пережить завершение shell-сессии, поэтому
 * запускается через setsid; чужой или остаточный lock не удаляется.
 * Готовность проверяется реальным подключением, а не только наличием процесса.
 */
async function ensureDisplay(): Promise<void> {
  if (await displayReady()) {
    log(`дисплей ${config.display} уже готов`);
    return;
  }
  log(`запуск Xvfb ${config.display}`);
  await host.exec(buildStartDisplayCommand(config.display));
  for (let attempt = 0; attempt < 20; attempt += 1) {
    await pause(500);
    if (await displayReady()) return;
  }
  const reason = await host.exec("tail -n 8 /tmp/xvfb-runner.log 2>/dev/null || true");
  throw new Error(`XVFB_NOT_STARTED: ${reason.stdout.trim()}`);
}

async function readHostModels(cdp: CdpClient): Promise<unknown[]> {
  return cdp.evaluate<unknown[]>(`(() => {
    const win=document.querySelector('iframe[name="frameEditor"]')?.contentWindow;
    const api=win?.Asc?.editor??win?.editor,logic=api?.WordControl?.m_oLogicDocument;
    if(!Array.isArray(logic?.Slides))throw new Error('HOST_MODEL_UNAVAILABLE');
    return logic.Slides.flatMap(slide=>slide.cSld.spTree.filter(shape=>shape.isOleObject?.()))
      .map(shape=>JSON.parse(shape.m_sData));
  })()`);
}

async function readEnvironment(): Promise<Record<string, unknown>> {
  const commands=[
    ". /etc/os-release; echo $PRETTY_NAME",
    "uname -r",
    "dpkg-query -W -f='${Version}' r7-office 2>/dev/null || rpm -q --qf '%{VERSION}' r7-office 2>/dev/null || echo unknown",
    "dpkg-query -W -f='${Version}' slider-diagram 2>/dev/null || rpm -q --qf '%{VERSION}' slider-diagram 2>/dev/null || echo unknown",
    'cat "$HOME"/.local/share/r7-office/editors/sdkjs-plugins/*/config.json 2>/dev/null | grep -o \'"version":"[^"]*"\' | head -1'
  ];
  const snapshots=await Promise.allSettled(commands.map(async command=>(await host.exec(command)).stdout.trim()));
  const errors=snapshots.filter(item=>item.status==="rejected").map(item=>item.reason as unknown);
  if(errors.length)throw new AggregateError(errors,"Не удалось получить Linux environment");
  const [os,kernel,r7Version,addinVersion,pluginVersion]=snapshots.map(item=>{
    if(item.status!=="fulfilled")throw new Error("LINUX_ENVIRONMENT_INCOMPLETE");return item.value;
  });
  return {os,kernel,r7Version,addinVersion,pluginVersion,executable:config.executable,display:config.display};
}

/**
 * Набор типов для прогона. Ганта в сборке Р-7 2026.3.1 не закрывает редактор
 * диаграммы, из-за чего сохранение документа становится недоступным: тип
 * исключается и фиксируется в ограничениях, а не пропускается молча.
 */
function selectCatalog(): Array<{ chartType: string }> {
  if (selectedType) return USER_CHART_TYPE_CATALOG.filter(item=>item.chartType===selectedType && item.chartType!=='gantt');
  const full = LIMIT > 0 ? USER_CHART_TYPE_CATALOG.slice(0, LIMIT) : USER_CHART_TYPE_CATALOG;
  const selected = full.filter(item => item.chartType !== "gantt");
  if (selected.length !== full.length) {
    evidence.limitations.push(
      "gantt исключён: редактор диаграммы не закрывается, сохранение документа недоступно"
    );
  }
  return selected;
}

async function saveOneChart(
  slider: SliderDiagramDriver,
  chartType: string,
  result: ChartResult
): Promise<void> {
  await createAndCheckChart(slider,chartType);
  result.created = true;
  log(`создана ${chartType}`);

  // Кнопка сохранения появляется после первичного рендера диаграммы.
  await pause(1200);
  let saveError: unknown;
  for (let attempt = 1; attempt <= 3 && !result.saved; attempt += 1) {
    try {
      await slider.saveChart();
      result.saved = true;
    } catch (error) {
      saveError = error;
      await pause(800);
    }
  }
  if (!result.saved) {
    throw new Error(`SAVE_FAILED: ${String(saveError).slice(0, 160)}`);
  }
  log(`сохранена в документ ${chartType}`);
}

/** Сохранение должно закрыть редактор, иначе следующий тип не создастся. */
async function ensureEditorClosed(slider: SliderDiagramDriver, chartType: string): Promise<void> {
  const state = await slider.readEditorState();
  if (!state?.editorOpen) return;
  evidence.limitations.push(`${chartType}: редактор остался открыт после сохранения`);
  await slider.closeChartEditorWithoutSaving();
}

async function createAllCharts(
  slider: SliderDiagramDriver,
  catalog: Array<{ chartType: string }>
): Promise<string | undefined> {
  let lastSavedType: string | undefined;
  for (const { chartType } of catalog) {
    const result: ChartResult = { chartType, created: false };
    evidence.charts.push(result);
    try {
      await saveOneChart(slider, chartType, result);
      lastSavedType = chartType;
      await ensureEditorClosed(slider, chartType);
      await pause(600);
    } catch (error) {
      result.error = String(error).slice(0, 200);
      evidence.limitations.push(`${chartType}: ${result.error}`);
      log(`ОШИБКА ${chartType}: ${result.error}`);
      try { await slider.cancelCreation(); } catch(cleanupError) { throw new AggregateError([error,cleanupError],"Ошибка создания диаграммы и закрытия редактора",{cause:cleanupError}); }
      break;
    }
  }
  return lastSavedType;
}

async function saveDocument(
  cdp: CdpClient,
  slider: SliderDiagramDriver,
  file: string
): Promise<boolean> {
  // Перед сохранением документа закрываем редактор диаграммы: пока он открыт,
  // кнопка сохранения хоста недоступна.
  try {
    await slider.closeChartEditorWithoutSaving();
    await pause(1000);
    evidence.steps.push({ phase: "editor-closed-before-save" });
  } catch (error) {
    evidence.limitations.push(`close-editor: ${String(error).slice(0, 160)}`);
  }
  try {
    await saveMacHostDocument(cdp, file, async () => undefined);
    await pause(1500);
    const saved = await stat(file);
    evidence.steps.push({ phase: "document-saved", size: saved.size });
    log(`документ сохранён: ${saved.size} байт`);
    return true;
  } catch (error) {
    evidence.limitations.push(`savedocument: ${String(error).slice(0, 200)}`);
    log(`ОШИБКА сохранения документа: ${String(error).slice(0, 160)}`);
    return false;
  }
}

/**
 * Переоткрытие одной существующей диаграммы с двумя защитами:
 * редактор перед открытием закрыт (иначе вставляется копия), а число OLE после
 * открытия не изменилось. Скриншот — evidence, а не условие вердикта.
 */
async function verifyReopen(cdp: CdpClient, expectedType: string | undefined): Promise<string> {
  const reopened = new SliderDiagramDriver(cdp);
  try {
    const before = await reopened.readEditorState();
    if (before.editorOpen) {
      await reopened.closeChartEditorWithoutSaving();
      await pause(800);
    }
    const oleBefore = (await readHostModels(cdp)).length;

    await reopened.openExistingChart();
    const state = await reopened.readEditorState();
    if (expectedType) assertOpenChart(expectedType,state);
    if (state.chartType !== expectedType) {
      throw new Error(
        `REOPENED_TYPE_MISMATCH: ожидалась ${expectedType}, открылась ${state.chartType}`
      );
    }
    const oleAfter = (await readHostModels(cdp)).length;
    if (oleAfter !== oleBefore) {
      throw new Error(`CHART_COPY_INSERTED: объектов OLE было ${oleBefore}, стало ${oleAfter}`);
    }
    await writeFile(
      path.join(RUN_DIR, "reopened-editor.json"),
      JSON.stringify({ chartType: state.chartType, editorOpen: state.editorOpen }, null, 2),
      "utf8"
    );
    const shotPath = path.join(RUN_DIR, "reopened-editor.png");
    const shot = await host.exec(buildScreenCaptureCommand(config.display, shotPath), {
      timeoutMs: 60_000
    });
    if (isScreenCaptureSucceeded(shot.stdout)) {
      log(`скриншот переоткрытого редактора: ${shotPath}`);
    } else {
      evidence.limitations.push(
        `скриншот переоткрытого редактора не получен: ${shot.stdout.trim()} ${shot.stderr.trim()}`.slice(0, 200)
      );
    }
    await reopened.closeChartEditorWithoutSaving();
    return `${state.chartType}:${state.editorOpen}`;
  } catch (error) {
    const failed = `ERROR ${String(error).slice(0, 160)}`;
    evidence.limitations.push(`переоткрытие одной диаграммы: ${failed}`);
    log(`ОШИБКА переоткрытия: ${failed}`);
    return failed;
  }
}

function computeVerdict(input: {
  catalogLength: number;
  documentSaved: boolean;
  singleReopen: string;
  modelsAfter: number;
  fileSize: number;
}): string {
  const createdAll = evidence.charts.filter(item => item.created).length;
  const savedAll = evidence.charts.filter(item => item.saved).length;
  const modelsPersisted = input.modelsAfter === savedAll && savedAll > 0;
  const editorReopened = input.singleReopen.startsWith("ERROR") === false;
  const fileOk = input.fileSize > 10_000;
  if (!fileOk) evidence.limitations.push("файл презентации слишком мал");
  if (!modelsPersisted) {
    evidence.limitations.push(
      `после переоткрытия OLE-моделей ${input.modelsAfter}, сохранено было ${savedAll}`
    );
  }
  evidence.steps.push({
    phase: "summary",
    createdAll,
    savedAll,
    modelsAfter: input.modelsAfter,
    documentSaved: input.documentSaved,
    singleReopen: input.singleReopen,
    editorReopened,
    fileOk
  });
  const pass =
    createdAll === input.catalogLength &&
    savedAll === createdAll &&
    input.documentSaved &&
    modelsPersisted &&
    editorReopened &&
    fileOk;
  log(
    `создано ${createdAll}/${input.catalogLength}, сохранено ${savedAll}, ` +
      `OLE после перезапуска ${input.modelsAfter}, переоткрытие редактора: ${input.singleReopen}`
  );
  return pass ? "PASS" : "FAIL";
}

async function main(): Promise<void> {
  if(process.platform!=="linux")throw new Error("LINUX_REQUIRED");
  await mkdir(RUN_DIR,{recursive:true});
  const catalog=selectCatalog();
  if(!catalog.length)throw new Error("LINUX_EMPTY_CATALOG");
  try {
    evidence.environment=await readEnvironment();
    if (dispatch) evidence.steps.push({phase:'scope',profile:dispatch.profile,caseId:'chart-save-reopen',variant:selectedType});
    log(`среда: ${JSON.stringify(evidence.environment)}`);
    await withLinuxRunSessions({backend,artifactRoot:run.artifactRoot,executable:config.executable,debugPort:DEBUG_PORT,
      owner:port=>discovery.owner(port),
      onOwnedProcess:createLinuxNoticeObserver(config.display,event=>{evidence.noticeEvents.push(event);}),
      onCleanupFailure:()=>{cleanupPassed=false;},
      connect:async file=>{
        const target=await discovery.waitForPresentation(DEBUG_PORT,90_000,path.posix.basename(file));
        return await CdpClient.connect(target.webSocketDebuggerUrl!,60_000);
      }
    },async session=>{
      await ensureDisplay();
      const file=path.join(RUN_DIR,"linux-chart-types.pptx");
      await createBlankPresentation(file);
      const created=await session(file,async current=>{
        const slider=new SliderDiagramDriver(current.cdp);
        await slider.openSliderTab();
        evidence.steps.push({phase:"editor-opened",pid:current.pid});
        const lastSavedType=await createAllCharts(slider,catalog);
        evidence.steps.push({phase:"created",hostModels:(await readHostModels(current.cdp)).length});
        const documentSaved=await saveDocument(current.cdp,slider,file);
        return {lastSavedType,documentSaved};
      });
      const reopened=await session(file,async current=>{
        const slider=new SliderDiagramDriver(current.cdp);
        await slider.openSliderTab();
        const modelsAfter=await readHostModels(current.cdp);
        assertSavedCharts(catalog.map(c=>c.chartType),modelsAfter.map(m=>(m as {chartType?:string})?.chartType));
        evidence.steps.push({phase:"reopened",hostModels:modelsAfter.length});
        const singleReopen=await verifyReopen(current.cdp,created.lastSavedType);
        evidence.steps.push({phase:"single-reopen",result:singleReopen});
        return {modelsAfter:modelsAfter.length,singleReopen};
      });
      evidence.verdict=computeVerdict({catalogLength:catalog.length,documentSaved:created.documentSaved,
        modelsAfter:reopened.modelsAfter,singleReopen:reopened.singleReopen,fileSize:(await stat(file)).size});
    });
  } catch(error) {
    evidence.verdict="ERROR";
    evidence.limitations.push(String(error).slice(0,500));
    log(`ОШИБКА: ${String(error).slice(0,500)}`);
  } finally {
    evidence.steps.push({phase:"cleanup",status:cleanupPassed?"PASS":"FAIL"});
    await writeFile(EVIDENCE,JSON.stringify(evidence,null,2),"utf8");
    if(process.env.CHARTS_JOB_REPORT){
      const report=path.resolve(process.env.CHARTS_JOB_REPORT);await mkdir(path.dirname(report),{recursive:true});
      await writeFile(report,JSON.stringify(linuxJobReceipt(catalog.length,evidence.verdict,cleanupPassed),null,2));
    }
  }
  log(`VERDICT: ${evidence.verdict}; evidence: ${EVIDENCE}`);
  process.exitCode=evidence.verdict==="PASS"&&cleanupPassed?0:1;
}

main().catch(error=>{console.error(String(error));process.exitCode=1;});
