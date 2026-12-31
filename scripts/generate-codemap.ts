import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile, realpath, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { resolveScenarioSources } from "../src/config/scenario-source.js";
import { buildMarkdownGraph, type MarkdownGraph } from "./markdown-graph.js";

interface Evidence { path: string; symbol: string }
interface NodeModel {
  id: string;
  path: string;
  role: string;
  entrypoints: string[];
  tests: string[];
  constraints: string[];
  evidence: Evidence[];
}
interface EdgeModel { from: string; to: string; type: string; evidence: Evidence[] }
interface FlowModel { trigger: string; steps: string[]; outcome: string }
interface CodeMap {
  generated_at: string;
  generated_from_commit: string;
  scope: string[];
  nodes: NodeModel[];
  edges: EdgeModel[];
  flows: FlowModel[];
}

/** Проверяет настоящий static import, не комментарий или строку с похожим текстом. */
export function hasCodemapImport(source: string, dependency: string): boolean {
  const tree = ts.createSourceFile("evidence.ts", source, ts.ScriptTarget.Latest, true);
  return tree.statements.some(node => ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier) && node.moduleSpecifier.text === dependency);
}


interface MigrationMap { moves: { legacyFile: string; physicalFile: string; additionalFiles?: string[] }[]; }

function importLiteral(node: ts.Node): ts.Expression | undefined {
  if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) return node.moduleSpecifier;
  if (!ts.isCallExpression(node)) return undefined;
  const dynamicImport = node.expression.kind === ts.SyntaxKind.ImportKeyword;
  const required = ts.isIdentifier(node.expression) && node.expression.text === "require";
  return dynamicImport || required ? node.arguments[0] : undefined;
}
function scriptTarget(target: string, extension: string): string {
  if (!/\.[cm]?js$/.test(extension)) return target;
  return target.slice(0, -extension.length) + (extension === ".mjs" ? ".mts" : extension === ".cjs" ? ".cts" : ".ts");
}
function legacyImportTarget(literal: string, actual: string, legacy: string, root: string, map: MigrationMap): string {
  const target = path.resolve(path.dirname(actual), literal), extension = path.extname(target);
  const tsTarget = scriptTarget(target, extension);
  const moved = map.moves.find(move => [move.physicalFile, ...(move.additionalFiles ?? [])].some(file => path.resolve(root, file) === tsTarget || path.resolve(root, file) === target));
  let destination = moved ? path.resolve(root, moved.legacyFile) : target;
  if (moved && /\.[cm]?js$/.test(extension)) destination = destination.slice(0, -path.extname(destination).length) + extension;
  const relative = path.relative(path.dirname(legacy), destination).split(path.sep).join("/");
  return relative.startsWith(".") ? relative : "./" + relative;
}
function rewriteScenarioImports(source: string, actual: string, legacy: string, root: string, map: MigrationMap): string {
  const tree = ts.createSourceFile(actual, source, ts.ScriptTarget.Latest, true);
  const changes: { start: number; end: number; value: string }[] = [];
  const visit = (node: ts.Node): void => {
    const literal = importLiteral(node);
    if (literal && ts.isStringLiteral(literal) && literal.text.startsWith(".")) changes.push({ start: literal.getStart(tree) + 1, end: literal.getEnd() - 1, value: legacyImportTarget(literal.text, actual, legacy, root, map) });
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return changes.sort((a,b) => b.start-a.start).reduce((text, change) => text.slice(0, change.start) + change.value + text.slice(change.end), source);
}
/** Читает physical bodies, сохраняя legacy-контекст настоящих import evidence. */
export async function readCodemapSource(file: string, root: string): Promise<string> {
  root = await realpath(root);
  const actualFiles = await resolveScenarioSources(file, root), legacy = path.resolve(root, file);
  const map = JSON.parse(await readFile(path.join(root, "configs/test-migration-map.json"), "utf8")) as MigrationMap;
  return (await Promise.all(actualFiles.map(async actual => {
    const source = await readFile(actual, "utf8");
    return path.resolve(actual) === legacy ? source : rewriteScenarioImports(source, actual, legacy, root, map);
  }))).join("\n");
}
interface CodemapContext {
  root: string; model: CodeMap; tracked: string[];
  jsonPath: string; htmlPath: string; lockPath: string; generatedAt: string; commit: string;
  git: (args: string[]) => string;
  updateNode: (id: string, update: (node: NodeModel) => void | Promise<void>) => Promise<void>;
}
// Неизменяемые литералы модели общие для стадий; I/O и проверки остаются функциями.
const invalidKeyTrigger = "npm run test:r7:license-invalid-key";
const expiryTrigger = "npm run test:r7:license-expiry:arm|verify";
const decisionTrigger = "npm run qa:r7:bar-a115-decision";
const completionTrigger = "npm run qa:bar-completion-gates";
const percentCoreTrigger = "npm run test:r7:percent:core";
const msNodeId = "ms-office-integration-tests";
const msTrigger = "Ручное открытие собственного MS fixture → opt-in desktop-office integration";
const cfSpec = "tests/desktop-office/ms-cf-batch-integration.spec.ts";
const cfUnit = "tests/unit/fixtures/ms-cf-batch-fixture.spec.ts";
const cfFixture = "src/fixtures/ms-cf-batch-fixture.ts";
const cfScript = "scripts/build-ms-cf-batch-fixtures.ts";
const diagnosticsId = "ms-office-native-diagnostics";
const cfTrigger = "Генерация MS CF batch → ручной native импорт → facade cache-sync integration";
const portableCfFixture = "src/desktop-office/ms-cf-fixtures.ts";
const portableCfVerifier = "src/desktop-office/ms-cf-artifact-verifier.ts";
const portableCfFixtureUnit = "tests/unit/ms-cf-fixtures.spec.ts";
const portableCfVerifierUnit = "tests/unit/ms-cf-artifact-verifier.spec.ts";
const portableCfCapture = "src/desktop-office/ms-cf-capture.ts";
const portableCfCaptureUnit = "tests/unit/ms-cf-capture.spec.ts";
const priorityOracle = "src/desktop-office/ms-cf-priority-transition-oracle.ts";
const priorityOracleUnit = "tests/unit/ms-cf-priority-transition-oracle.spec.ts";
const warningFixture = "src/fixtures/unsupported-formula-warning-fixture.ts";
const warningObserver = "src/desktop-office/warning-observer.ts";
const warningSpec = "tests/desktop-office/ms-formula-warning-integration.spec.ts";
const warningFixtureUnit = "tests/unit/unsupported-formula-warning-fixture.spec.ts";
const warningObserverUnit = "tests/unit/warning-observer.spec.ts";
const hintProbe = "src/r7/slider/hint-keyboard-probe.ts";
const hintProbeUnit = "tests/unit/r7/hint-keyboard-probe.spec.ts";
const warningPrepare = "scripts/prepare-formula-warning-fixtures.ts";
const warningSnapshot = "scripts/warning-observer-snapshot.ts";
const fastRunner="src/config/fast-regression-runner.ts",fastCli="scripts/run-fast-regression.ts",fastUnit="tests/unit/fast-regression-runner.spec.ts";
const evidenceUpdates: Record<string, string> = {
  "scripts/run-r7-regression.ts": "runSubprocess",
  "scripts/run-r7-percent-label-format.ts": "runSubprocess",
  "scripts/run-r7-percent-label-layout.ts": "runSubprocess",
  "scripts/run-r7-percent-scale-range.ts": "runSubprocess",
  "scripts/run-r7-percent-xlsx-lifecycle.ts": "runSubprocess",
  "scripts/run-r7-percent-core.ts": "runSubprocess",
  "src/config/fast-regression-runner.ts": "runSubprocess(command,args,options)",
  "scripts/audit-r7-macos-run.ts": "readMacCandidateRun",
  "src/scenarios/percent/percent-oracle.ts": "relativeShares",
  "tests/r7-desktop/bar-xlsx-number-formats.spec.ts": "сохраняет числовые форматы реальной XLSX-привязки",
  "tests/r7-desktop/bar-xlsx-number-format-matrix.spec.ts": "сохраняет матрицу форматов Excel после перезапуска",
  "tests/r7-desktop/bar-xlsx-conditional-formatting.spec.ts": "переносит условные цвета XLSX на отдельные слайды",
  "tests/r7-desktop/bar-opened-excel-workbook-link.spec.ts": "создаёт привязку из уже открытой таблицы Р-7",
  "tests/r7-desktop/bar-opened-microsoft-excel-workbook-link.spec.ts": "создаёт привязку из выбранного диапазона открытой книги Microsoft Excel",
  "tests/r7-desktop/bar-formulas-regression.spec.ts": "формулы вычисляются и сохраняются",
  "tests/r7-desktop/bar-xlsx-formulas.spec.ts": "формулы из XLSX импортируются и сохраняются",
  "tests/r7-desktop/bar-fill-persistence-regression.spec.ts": "пользовательская заливка сохраняется после перезапуска",
  "tests/r7-desktop/bar-label-collision.spec.ts": "подписи не перекрываются до и после перезапуска",
  "tests/r7-desktop/bar-scale-break-decision.spec.ts": "разрыв шкалы только в допустимой части",
  "tests/r7-desktop/percent-core-runtime.spec.ts": "процентные пункты и строка 100%="
};
const cfGroups: Record<string, string> = {
  "ms-cf-priority-transition": "ms-office-native-diagnostics",
  "ms-cf-readonly-capture": "ms-office-native-diagnostics",
  "ms-cf-portable-fixtures": "ms-office-native-diagnostics",
  "ms-cf-artifact-verifier": "ms-office-native-diagnostics",
  "ms-cf-portable-unit-tests": "ms-office-integration-tests"
};

async function normalizeLegacyEvidence(context: CodemapContext): Promise<void> {
  const { model } = context;
for (const item of [...model.nodes, ...model.edges]) for (const evidence of item.evidence) {
  if (evidence.path === "scripts/generate-codemap.ts" && evidence.symbol === "resolveScenarioSource(") evidence.symbol = "resolveScenarioSources(";
}
}

async function updateMacScenarioModule(context: CodemapContext): Promise<void> {
  const { model } = context;
const macScenarioNode = model.nodes.find(node => node.id === "ms-macos-python");
if (macScenarioNode) Object.assign(macScenarioNode, {
  path: "src/scenarios/ms-macos-save-restart.ts",
  role: "Асинхронные TypeScript-сценарии Office Mac; Python только технический helper",
  entrypoints: ["npm run qa:ms:mac:save-restart -- --list", "evaluateSaveRestart", "officePythonHelper", "editAndSaveMacOffice", "readMacPowerPointModels", "cancelKnownMacEditorDialog", "replaceMacTestSourceB2", "ensureMacOfficeAddin"],
  tests: ["tests/unit/ms-macos-save-restart.spec.ts", "tests/unit/ms-macos-native-helper.spec.ts"],
  constraints: ["Receipt audit не запускает GUI", "Неполные доказательства не дают PASS", "PP native edit/save квалифицирован отдельно; Excel остаётся TESTABILITY_GAP", "Native smoke не доказывает restart или release PASS"],
  evidence: [{path:"scripts/audit-ms-macos-save-restart.ts",symbol:"evaluateSaveRestart"},
    {path:"scripts/prepare-ms-macos-addin.ts",symbol:"ensureMacOfficeAddin"},
    {path:"src/scenarios/ms-macos-addin-startup.ts",symbol:"withOfficeHelperSession"},
    {path:"src/scenarios/ms-macos-live.ts",symbol:"editAndSaveMacOffice"},
    {path:"src/ooxml/mac-powerpoint-tags.ts",symbol:"readMacPowerPointModels"},
    {path:"src/scenarios/ms-macos-known-dialog.ts",symbol:"cancelKnownMacEditorDialog"},
    {path:"src/scenarios/ms-macos-links.ts",symbol:"replaceMacTestSourceB2"},
    {path:"tests/unit/ms-macos-save-restart.spec.ts",symbol:"evaluateSaveRestart"},
    {path:"src/scenarios/ms-macos-python-helper.ts",symbol:"spawn"},
    {path:"scripts/macos/office/helper.py",symbol:"from native_office import NativeOffice"}]
});

}

async function updateAsyncArchiveModules(context: CodemapContext): Promise<void> {
  const { model } = context;
for (const id of ["ooxml", "guards-inventory"]) {
  const node = model.nodes.find(node => node.id === id);
  if (node) {
    const test = "tests/unit/framework/async-dependencies.spec.ts";
    if (!node.tests.includes(test)) node.tests.push(test);
    const symbol = id === "ooxml" ? "unzipArchive" : "getGitPorcelainStatus";
    const source = id === "ooxml" ? "src/ooxml/async-archive.ts" : "src/guards/git-status.ts";
    if (!node.evidence.some(item => item.path === source && item.symbol === symbol)) node.evidence.push({ path: source, symbol });
    if (id === "ooxml") updatePptxSnapshotCodemap(node);
  }
}

}

function updatePptxSnapshotCodemap(node: NodeModel): void {
  for (const entrypoint of ["createPptxSnapshot", "observePptxFile", "inspectSliderShapesFromSnapshot", "inspectSlideImageFingerprintsFromSnapshot"])
    if (!node.entrypoints.includes(entrypoint)) node.entrypoints.push(entrypoint);
  for (const evidence of [
    {path:"src/ooxml/pptx-snapshot.ts",symbol:"createPptxSnapshot"},
    {path:"src/ooxml/pptx-file-observation.ts",symbol:"observePptxFile"},
    {path:"src/ooxml/relationships.ts",symbol:"parseOoxmlRelationships"}
  ]) if (!node.evidence.some(item=>item.path===evidence.path&&item.symbol===evidence.symbol)) node.evidence.push(evidence);
  for (const constraint of [
    "Strict ZIP/OOXML bounds применяются только additive snapshot API",
    "Byte/model/dataset/image hashes различны и относятся к одному private snapshot",
    "Lock observation read-only; отсутствие lock не доказывает normal close"
  ]) if (!node.constraints.includes(constraint)) node.constraints.push(constraint);
}

async function updateMacWorkspaceModules(context: CodemapContext): Promise<void> {
  const { model } = context;
const macRuntime = model.nodes.find(node => node.id === "r7-macos-runtime");
if (macRuntime) {
  macRuntime.role = "Mac runtime Р-7 и общий GUI/workspace coordinator Р-7/MS Office";
  for (const test of ["tests/unit/framework/mac-scenario-isolation.spec.ts", "tests/unit/framework/mac-fixture-scope.spec.ts"])
    if (!macRuntime.tests.includes(test)) macRuntime.tests.push(test);
  for (const [source, symbol] of [["src/macos/gui-resource.ts", "createMacGuiCoordinator"], ["src/macos/scenario-workspace.ts", "withMacWorkspace"], ["src/macos/evidence-writer.ts", "createMacEvidenceWriter"]])
    if (!macRuntime.evidence.some(item => item.path === source && item.symbol === symbol)) macRuntime.evidence.push({path:source!, symbol:symbol!});
}
const macFixtures = model.nodes.find(node => node.id === "fixtures");
if (macFixtures && !macFixtures.evidence.some(item => item.path === "src/fixtures/macos-gui-fixtures.ts")) {
  macFixtures.evidence.push({path:"src/fixtures/macos-gui-fixtures.ts",symbol:"createMacGuiTest"});
  macFixtures.tests.push("tests/unit/framework/mac-fixture-scope.spec.ts");
}
for (const [from, source, symbol] of [["fixtures", "src/fixtures/macos-gui-fixtures.ts", "coordinator.fixture"],
  ["ms-macos-python", "src/scenarios/ms-macos-python-helper.ts", "macGui.operation"]]) {
  if (!model.edges.some(edge => edge.from === from && edge.to === "r7-macos-runtime"))
    model.edges.push({from:from!,to:"r7-macos-runtime",type:"calls",evidence:[{path:source!,symbol:symbol!}]});
}

}

async function updateMacPhysicalEvidence(context: CodemapContext): Promise<void> {
  const { model } = context;
const macRuntime = model.nodes.find(node => node.id === "r7-macos-runtime");
if (macRuntime) {
  const test="tests/unit/framework/mac-evidence-verifier.spec.ts";
  if(!macRuntime.tests.includes(test))macRuntime.tests.push(test);
  for(const symbol of ["verifyMacEvidenceReceipt","sealMacArtifactIndex"])
    if(!macRuntime.evidence.some(item=>item.path==="src/macos/evidence-verifier.ts"&&item.symbol===symbol))
      macRuntime.evidence.push({path:"src/macos/evidence-verifier.ts",symbol});
}
const officeEvidenceEdge=model.edges.find(edge=>edge.from==="ms-macos-python"&&edge.to==="r7-macos-runtime");
if(officeEvidenceEdge&&!officeEvidenceEdge.evidence.some(item=>item.symbol==="verifyMacEvidenceReceipt"))
  officeEvidenceEdge.evidence.push({path:"src/scenarios/ms-macos-save-restart.ts",symbol:"verifyMacEvidenceReceipt"});
const physicalRunner=model.nodes.find(node=>node.id==="runner-scripts");
if(physicalRunner&&!physicalRunner.evidence.some(item=>item.path==="scripts/audit-mac-evidence.ts"))
  physicalRunner.evidence.push({path:"scripts/audit-mac-evidence.ts",symbol:"verifyMacEvidenceReceipt"});
const evidenceFlow={trigger:"Mac physical evidence audit без GUI",steps:["runner-scripts","r7-macos-runtime"],
  outcome:"Фактические SHA256, current-run identity/freshness и file guards; VERIFIED не является product PASS"};
if(!model.flows.some(flow=>flow.trigger===evidenceFlow.trigger))model.flows.push(evidenceFlow);

}

async function ensureGeneratorModules(context: CodemapContext): Promise<void> {
  const { model } = context;
if (!model.nodes.some(node => node.id === "codemap-generator")) {
  model.nodes.push({
    id: "codemap-generator",
    path: "scripts/generate-codemap.ts",
    role: "Собственный генератор карты фреймворка автотестов",
    entrypoints: ["npm run docs:codemap"],
    tests: [],
    constraints: ["Изменяет только docs/codemap этого репозитория"],
    evidence: [{ path: "scripts/generate-codemap.ts", symbol: "fileURLToPath(import.meta.url)" }]
  });
  model.edges.push({
    from: "runner-scripts", to: "codemap-generator", type: "calls",
    evidence: [{ path: "package.json", symbol: "\"docs:codemap\"" }]
  });
  model.flows.push({
    trigger: "npm run docs:codemap",
    steps: ["runner-scripts", "codemap-generator"],
    outcome: "Согласованные codemap.html, codemap.json и codemap.lock фреймворка"
  });
}
if (!model.nodes.some(node => node.id === "markdown-graph")) {
  model.nodes.push({
    id: "markdown-graph",
    path: "scripts/markdown-graph.ts",
    role: "Проверка целостности ссылок документов; полный граф документов ведёт Graphify",
    entrypoints: ["buildMarkdownGraph"],
    tests: ["tests/unit/framework/markdown-graph.spec.ts"],
    constraints: ["Связь требует реальной Markdown-ссылки и строки источника"],
    evidence: [{ path: "scripts/markdown-graph.ts", symbol: "export function buildMarkdownGraph" }]
  });
  model.edges.push({
    from: "codemap-generator", to: "markdown-graph", type: "calls",
    evidence: [{ path: "scripts/generate-codemap.ts", symbol: "buildMarkdownGraph(root, tracked)" }]
  });
}

}

async function ensureMacRuntimeModules(context: CodemapContext): Promise<void> {
  const { model } = context;
if (!model.nodes.some(node => node.id === "r7-macos-runtime")) {
  model.nodes.push({
    id: "r7-macos-runtime", path: "src/r7/macos",
    role: "Запуск и остановка принадлежащей тесту сессии Р-7 на macOS",
    entrypoints: ["MacR7Application.openPresentation", "parseMacProcesses", "parseMacListener"],
    tests: ["tests/unit/r7/macos-application.spec.ts", "tests/r7-macos/bar-persistence.spec.ts"],
    constraints: ["Точный executable и время старта PID; только loopback CDP", "Чужой процесс не завершается", "Регистрационное окно закрывается только известной кнопкой Продолжить"],
    evidence: [{ path: "src/r7/macos/r7-application.ts", symbol: "MacR7Application" },
      { path: "scripts/macos/r7-registration.swift", symbol: "AXUIElementPerformAction" }]
  });
  model.nodes.push({
    id: "r7-macos-tests", path: "tests/r7-macos",
    role: "Mac integration: bar, изменённые данные, PPTX и restart",
    entrypoints: ["bar-persistence.spec.ts"], tests: ["tests/r7-macos/bar-persistence.spec.ts"],
    constraints: ["Запуск явно включается SLIDER_R7_MAC_ENABLED", "Нельзя объявлять integration native data-entry E2E"],
    evidence: [{ path: "tests/r7-macos/bar-persistence.spec.ts", symbol: "test" }]
  });
  for (const [from, to, source, symbol] of [
    ["r7-macos-tests", "r7-macos-runtime", "tests/r7-macos/bar-persistence.spec.ts", "new MacR7Application"],
    ["r7-macos-tests", "slider-driver", "tests/r7-macos/bar-persistence.spec.ts", "new SliderDiagramDriver"],
    ["r7-macos-tests", "presentation", "tests/r7-macos/bar-persistence.spec.ts", "createBlankPresentation"],
    ["r7-macos-tests", "ooxml", "tests/r7-macos/bar-persistence.spec.ts", "inspectSliderShapes"],
    ["r7-macos-runtime", "cdp", "src/r7/macos/r7-application.ts", "CdpClient.connect"],
    ["r7-macos-runtime", "runner-scripts", "src/r7/macos/r7-application.ts", "r7-registration.swift"]
  ]) model.edges.push({ from: from!, to: to!, type: "calls", evidence: [{ path: source!, symbol: symbol! }] });
  model.flows.push({ trigger: "npm run test:r7:mac", steps: ["r7-macos-tests", "r7-macos-runtime", "cdp", "slider-driver", "ooxml"], outcome: "Проверка изменённых данных на диске и после restart; требует runtime квалификации" });
}
}

async function ensurePayloadIdentityModule(context: CodemapContext): Promise<void> {
  const { model } = context;
  if (!model.nodes.some(node => node.id === "payload-source-binding")) {
    model.nodes.push({
      id: "payload-source-binding",
      path: "src/payload/payload-source-binding.ts",
      role: "Fail-closed identity установленных product-компонентов и binding к закреплённому build provenance",
      entrypoints: ["captureInstalledPayloadIdentity", "verifyPayloadSourceBinding", "npm run qa:payload:capture"],
      tests: ["tests/unit/payload/payload-source-binding.spec.ts", "tests/unit/payload/payload-capture-cli.spec.ts"],
      constraints: [
        "OBSERVED_BYTES, DECLARED_METADATA и VERIFIED_BINDING не смешиваются",
        "CONFIRMED требует отдельный trust-anchor digest и точный набор plugin/core/service",
        "Пустой production trust registry оставляет реальный payload UNBOUND"
      ],
      evidence: [
        { path: "src/payload/payload-source-binding.ts", symbol: "captureInstalledPayloadIdentity" },
        { path: "src/payload/payload-source-binding.ts", symbol: "verifyPayloadSourceBinding" }
      ]
    });
  }
  if (!model.edges.some(edge => edge.from === "runner-scripts" && edge.to === "payload-source-binding")) {
    model.edges.push({
      from: "runner-scripts", to: "payload-source-binding", type: "calls",
      evidence: [{ path: "scripts/capture-payload-identity.ts", symbol: "captureInstalledPayloadIdentity" }]
    });
  }
  if (!model.edges.some(edge => edge.from === "payload-source-binding" && edge.to === "r7-macos-runtime")) {
    model.edges.push({
      from: "payload-source-binding", to: "r7-macos-runtime", type: "calls",
      evidence: [{ path: "src/payload/payload-source-binding.ts", symbol: "readMacEvidenceFile" }]
    });
  }
  if (!model.flows.some(flow => flow.trigger === "npm run qa:payload:capture")) {
    model.flows.push({
      trigger: "npm run qa:payload:capture",
      steps: ["runner-scripts", "payload-source-binding", "r7-macos-runtime"],
      outcome: "Observed component hashes и VERIFIED_BINDING; без закреплённого origin evidence — UNBOUND"
    });
  }
  const node=model.nodes.find(item=>item.id==="payload-source-binding");
  if(node){
    add(node.entrypoints,"buildQualificationReceiptV1");add(node.entrypoints,"verifyQualificationReceiptV1");add(node.entrypoints,"adaptLegacyQualificationReceiptV1");add(node.entrypoints,"emitLegacyQualificationReceiptV1");
    add(node.tests,"tests/unit/qualification/qualification-receipt.spec.ts");
    add(node.constraints,"Qualification parser не создаёт QUALIFIED; verifier проверяет target/scope и фактические bytes");
    add(node.constraints,"normal Quit, forced cleanup, save barrier и reopen новым PID имеют отдельные observations");
    add(node.constraints,"Qualification runners пишут sibling V1 после legacy JSON; сбой sibling не меняет legacy exit semantics");
    addEvidence(node.evidence,"src/qualification/qualification-receipt.ts","verifyQualificationReceiptV1");
    addEvidence(node.evidence,"src/qualification/legacy-qualification-adapter.ts","adaptLegacyQualificationReceiptV1");
    addEvidence(node.evidence,"src/qualification/qualification-emitter.ts","emitLegacyQualificationReceiptV1");
  }
  if (!model.flows.some(flow => flow.trigger === "QualificationReceiptV1 verification")) model.flows.push({
    trigger: "QualificationReceiptV1 verification", steps: ["runner-scripts", "payload-source-binding"],
    outcome: "QUALIFIED только при согласованном target/scope и совпавших evidence bytes; иначе именованные blockers"
  });
}

/** RE record связывает observed payload с обязательствами тест-дизайна, не подменяя product oracle. */
async function ensureReverseEngineeringResearchModule(context: CodemapContext): Promise<void> {
  const { model } = context;
  const node = model.nodes.find(item => item.id === "payload-source-binding");
  if (!node) throw new Error("CODEMAP_PAYLOAD_NODE_MISSING");
  add(node.entrypoints, "buildAlgorithmResearchRecord");
  add(node.entrypoints, "validateAlgorithmResearchRecord");
  add(node.entrypoints, "npm run qa:reverse-engineering");
  add(node.tests, "tests/unit/reverse-engineering-research.spec.ts");
  add(node.constraints, "Payload без подтверждённого binding остаётся PAYLOAD_ANALYZED_SOURCE_UNBOUND");
  add(node.constraints, "Text input в WebView/HTML/URL/CSS sink требует XSS obligation");
  add(node.constraints, "Числовой input включает finite, boundary, NaN, infinity и extreme-value cases");
  addEvidence(node.evidence, "src/research/reverse-engineering/algorithm-model.ts", "buildAlgorithmResearchRecord");
  addEvidence(node.evidence, "src/research/reverse-engineering/dotnet-ilspy-adapter.ts", "runDotnetIlspyQuery");
  addEvidence(node.evidence, "scripts/research-reverse-engineering.ts", "main");
  if (!model.flows.some(flow => flow.trigger === "npm run qa:reverse-engineering")) model.flows.push({
    trigger: "npm run qa:reverse-engineering", steps: ["runner-scripts", "payload-source-binding"],
    outcome: "Read-only payload observation → input-domain/XSS obligations; source binding и user oracle остаются отдельными gates"
  });
}

async function updateMacNativeScenarios(context: CodemapContext): Promise<void> {
  const { model, updateNode } = context;
await updateNode("slider-driver", async node => {
  add(node.entrypoints,"nativeDocumentSave");
  add(node.tests,"tests/unit/r7/native-document-save.spec.ts");
  addEvidence(node.evidence,"src/r7/slider/slider-diagram-driver.ts","nativeDocumentSave");
});
await updateNode("fixtures", async node => {
  add(node.entrypoints,"readLegacyCorpus"); add(node.entrypoints,"compareCorpusModels"); add(node.entrypoints,"qualifyCorpusLayoutRounding");
  add(node.tests,"tests/unit/fixtures/legacy-conversion-corpus.spec.ts");
  add(node.tests,"tests/r7-macos/legacy-corpus-conversion.spec.ts");
  addEvidence(node.evidence,"src/fixtures/legacy-conversion-corpus.ts","readLegacyCorpus");
  addEvidence(node.evidence,"src/fixtures/legacy-conversion-corpus.ts","compareCorpusModels");
});
await updateNode("r7-macos-runtime", async node => {
  add(node.entrypoints,"recoverOwnedCandidateHang");
  add(node.entrypoints,"readAppleSelectionPlatform");
  add(node.entrypoints,"withMacSelectionModifiers");
  add(node.entrypoints,"runNativeSaveWriteBarrier");
  add(node.entrypoints,"createNativeTextSelectAllDispatcher");
  add(node.tests,"tests/unit/r7/macos-native-save-write-barrier.spec.ts");
  add(node.tests,"tests/unit/r7/native-text-select-all.spec.ts");
  add(node.tests,"tests/unit/r7/macos-application-capabilities.spec.ts");
  add(node.entrypoints,"readMacNativeTextFocus");
  add(node.entrypoints,"observeMacNativeSaveWrite");
  addEvidence(node.evidence,"src/r7/macos/r7-application.ts","readMacNativeTextFocus");
  addEvidence(node.evidence,"src/r7/macos/native-save-write-barrier.ts","runNativeSaveWriteBarrier");
  addEvidence(node.evidence,"src/r7/macos/native-text-select-all.ts","createNativeTextSelectAllDispatcher");
  add(node.entrypoints,"SliderDiagramDriver.selectBarColumnsForRounding (Mac)");
  add(node.tests,"tests/unit/r7/macos-slider-diagram-driver.spec.ts");
  addEvidence(node.evidence,"src/r7/macos/slider-diagram-driver.ts","selectBarColumnsForRounding");
  add(node.tests,"tests/unit/r7/macos-selection-modifiers.spec.ts");
  add(node.constraints,"Mac modifier: только semantic selection; GUI qualification и model invariants учитываются раздельно");
  addEvidence(node.evidence,"src/r7/macos/selection-modifiers.ts","withMacSelectionModifiers");
  add(node.tests,"tests/unit/r7/mac-candidate-hang-recovery.spec.ts");
  add(node.tests,"tests/unit/r7/mac-candidate-hang-runner.spec.ts");
  addEvidence(node.evidence,"src/r7/macos/candidate-hang-recovery.ts","recoverOwnedCandidateHang");
});
await updateNode("r7-macos-tests", async node => {
  add(node.entrypoints,"legacy-corpus-conversion.spec.ts");
  add(node.entrypoints,"selection-modifiers.spec.ts");
  add(node.entrypoints,"native-cell-replacement.spec.ts");
  add(node.tests,"tests/r7-macos/native-cell-replacement.spec.ts");
  addEvidence(node.evidence,"tests/r7-macos/native-cell-replacement.spec.ts","Input.dispatchKeyEvent");
  add(node.tests,"tests/r7-macos/selection-modifiers.spec.ts");
  addEvidence(node.evidence,"tests/r7-macos/selection-modifiers.spec.ts","selectBarColumnsForRounding");
  add(node.tests,"tests/r7-macos/legacy-corpus-conversion.spec.ts");
  addEvidence(node.evidence,"tests/r7-macos/legacy-corpus-conversion.spec.ts","readLegacyCorpus");
});
for(const edge of [
  {from:"r7-macos-runtime",to:"slider-driver",type:"calls",evidence:[{path:"src/r7/macos/slider-diagram-driver.ts",symbol:"super.selectBarColumnsForRounding"}]},
  {from:"r7-macos-tests",to:"fixtures",type:"calls",evidence:[{path:"tests/r7-macos/legacy-corpus-conversion.spec.ts",symbol:"readLegacyCorpus"}]},
  {from:"fixtures",to:"ooxml",type:"calls",evidence:[{path:"src/fixtures/legacy-conversion-corpus.ts",symbol:"inspectSliderShapes"}]}
]) if(!model.edges.some(existing=>existing.from===edge.from&&existing.to===edge.to))model.edges.push(edge);

}

async function updateMacCandidateResearch(context: CodemapContext): Promise<void> {
  const { updateNode } = context;
await updateNode("r7-macos-runtime", async node => {
  for(const [file,symbol,test] of [
    ["candidate-resume-plan.ts","planMacCandidateResume","mac-candidate-resume-plan.spec.ts"],
    ["candidate-run-reader.ts","readMacCandidateRun","mac-candidate-run-audit.spec.ts"],
    ["candidate-process-backend.ts","WindowsProcessBackend","mac-candidate-process-backend.spec.ts"]
  ]) {
    add(node.entrypoints,symbol!); add(node.tests,`tests/unit/r7/${test}`);
    addEvidence(node.evidence,`src/r7/macos/${file}`,symbol!);
  }
});
await updateNode("r7-macos-runtime", async node => {
  add(node.entrypoints, "candidate-run-audit.ts");
  add(node.tests, "tests/unit/r7/mac-candidate-run-audit.spec.ts");
  addEvidence(node.evidence, "src/r7/macos/candidate-run-audit.ts", "auditMacCandidateRun");
});
await updateNode("runner-scripts", async node => {
  add(node.entrypoints, "audit-r7-macos-run.ts");
  addEvidence(node.evidence, "scripts/audit-r7-macos-run.ts", "readMacCandidateRun");
});
await updateNode("r7-macos-runtime", async node => {
  add(node.entrypoints, "qualifyMacCategoryFormulaSlots");
  add(node.tests, "tests/unit/r7/macos-persistence-model.spec.ts");
  addEvidence(node.evidence, "src/r7/macos/persistence-model.ts", "qualifyMacCategoryFormulaSlots");
  add(node.entrypoints, "verifyMacPayload");
  add(node.entrypoints, "MacR7Session.savePresentationThroughMenu");
  add(node.tests, "tests/unit/r7/macos-payload.spec.ts");
  add(node.constraints, "Mac-verdict имеет собственный basis; Windows verdict не наследуется");
  addEvidence(node.evidence, "src/r7/macos/payload-identity.ts", "verifyMacPayload");
});
await updateNode("runner-scripts", async node => {
  add(node.entrypoints, "qa:r7:mac:payload");
  add(node.entrypoints, "scripts/macos/verify-ms-package.py");
  add(node.tests, "scripts/macos/test_verify_ms_package.py");
  addEvidence(node.evidence, "scripts/macos/verify-ms-package.py", "run_gate");
  add(node.entrypoints, "scripts/macos/probe-ms-service.py");
  add(node.tests, "scripts/macos/test_probe_ms_service.py");
  addEvidence(node.evidence, "scripts/macos/probe-ms-service.py", "probe");
  add(node.tests, "scripts/macos/test_inspect_r7_package.py");
  addEvidence(node.evidence, "scripts/macos/inspect-r7-package.py", "def inspect");
});

}

async function updateMacCandidateSuites(context: CodemapContext): Promise<void> {
  const { model, updateNode } = context;
await updateNode("r7-macos-tests", async node => {
  node.role = "Независимые Mac integration:20типов, trusted keyboard, оформление и XLSX";
  for (const file of ["chart-types.spec.ts", "data-format-import.spec.ts", "lifecycle-discard.spec.ts", "formula-display.spec.ts", "mac-test-support.ts"]) {
    add(node.entrypoints, file);
    add(node.tests, `tests/r7-macos/${file}`);
    addEvidence(node.evidence, `tests/r7-macos/${file}`, file === "mac-test-support.ts" ? "MacCase" : "test");
  }
});
await updateNode("runner-scripts", async node => {
  add(node.entrypoints, "run-r7-macos-windows-candidates.ts");
  addEvidence(node.evidence, "scripts/run-r7-macos-windows-candidates.ts", "transform");
});
await updateNode("r7-macos-runtime", async node => {
  add(node.entrypoints, "windows-candidate-application.R7Application");
  add(node.constraints, "Windows candidates — characterization до Mac review; COM/discovery не подменяются успехом");
  addEvidence(node.evidence, "src/r7/macos/windows-candidate-application.ts", "R7Application");
});

await updateNode("r7-macos-runtime", async node => {
  add(node.entrypoints, "transformWindowsCandidate");
  add(node.entrypoints, "MAC_CANDIDATE_CONFIGURATIONS");
  add(node.entrypoints, "classifyMacCandidateResults");
  add(node.tests, "tests/unit/r7/windows-candidate-results.spec.ts");
  addEvidence(node.evidence, "src/r7/macos/windows-candidate-results.ts", "classifyMacCandidateResults");
  addEvidence(node.evidence, "src/r7/macos/windows-candidate-configurations.ts", "MAC_CANDIDATE_CONFIGURATIONS");
  add(node.tests, "tests/unit/r7/macos-candidate-source.spec.ts");
  addEvidence(node.evidence, "src/r7/macos/windows-candidate-source.ts", "transformWindowsCandidate");
});
if (!model.edges.some(edge => edge.from === "runner-scripts" && edge.to === "r7-macos-runtime")) {
  model.edges.push({from:"runner-scripts",to:"r7-macos-runtime",type:"calls",evidence:[{path:"scripts/run-r7-macos-windows-candidates.ts",symbol:"transformWindowsCandidate"}]});
}

const macFlow = model.flows.find(flow => flow.trigger === "npm run test:r7:mac");
if (macFlow) macFlow.outcome = "Проверка изменённых данных в PPTX и после полного restart Р-7 на Mac";

}

async function updateSharedAlgorithmModules(context: CodemapContext): Promise<void> {
  const { updateNode } = context;
await updateNode("cdp", async node => {
  add(node.entrypoints, "CdpClient.captureEvents");
  add(node.tests, "tests/unit/r7/cdp-event-capture.spec.ts");
  add(node.constraints, "События выбранного метода собираются в ограниченный буфер только после явного включения CDP-домена");
  addEvidence(node.evidence, "src/r7/cdp/cdp-client.ts", "captureEvents");
});

await updateNode("slider-driver", async node => {
  add(node.entrypoints, "SharedKeyLedger.acquire");
  add(node.tests, "tests/unit/r7/shared-key-ledger.spec.ts");
  addEvidence(node.evidence, "src/r7/slider/shared-key-ledger.ts", "SharedKeyLedger");
  add(node.constraints, "Ключ возвращается после CAS reservation в общем remote main; нет local fallback или TTL release");
  add(node.entrypoints, "XlsxPreviewDriver.importFile");
  add(node.tests, "tests/unit/r7/slider-diagram-driver.spec.ts");
  add(node.constraints, "Матрица XLSX использует штатный предпросмотр и подтверждение; выбор файла и диапазона остаётся интеграционным, не полным E2E");
  addEvidence(node.evidence, "src/r7/slider/xlsx-preview-driver.ts", "export class XlsxPreviewDriver");
});

await updateNode("fixtures", async node => {
  add(node.entrypoints, "createSyntheticMSMigrationFixture");
  add(node.entrypoints, "migrationDataHash");
  add(node.tests, "tests/unit/fixtures/synthetic-ms-migration-fixture.spec.ts");
  add(node.tests, "tests/r7-desktop/migration-size-release.spec.ts");
  add(node.constraints, "Синтетическая MS metadata проверяет перенос общего JSON; не является оригинальным MS-файлом или доказательством продуктового PASS");
  addEvidence(node.evidence, "src/fixtures/synthetic-ms-migration-fixture.ts", "createSyntheticMSMigrationFixture");
  addEvidence(node.evidence, "src/fixtures/synthetic-ms-migration-fixture.ts", "migrationDataHash");
  addEvidence(node.evidence, "tests/unit/fixtures/synthetic-ms-migration-fixture.spec.ts", "../../../src/fixtures/synthetic-ms-migration-fixture.js");
  add(node.entrypoints, "validateLicenseExpiryFixture");
  add(node.tests, "tests/unit/fixtures/license-expiry-fixture.spec.ts");
  add(node.constraints, "Authentic expiry fixture связывает время, PPTX hash и OLE count без ключей");
  addEvidence(node.evidence, "src/fixtures/license-expiry-fixture.ts", "validateLicenseExpiryFixture");
});
await updateNode("bar-model", async node => {
  add(node.entrypoints, "PERCENT_ALGORITHM_RULES");
  add(node.entrypoints, "relativeShares");
  add(node.entrypoints, "PERCENT_AXIS_DECISIONS");
  add(node.tests, "tests/unit/scenarios/percent-pilot.spec.ts");
  const percentConstraint = node.constraints.findIndex(value =>
    value.startsWith("Percent pilot")
  );
  const currentPercentConstraint =
    "Специальный каталог 100% гистограммы содержит 6 правил и 24 проверяемых условия; подтверждены 24/24, общий каталог переноса продолжает расширяться";
  if (percentConstraint >= 0) node.constraints[percentConstraint] = currentPercentConstraint;
  else add(node.constraints, currentPercentConstraint);
  addEvidence(node.evidence, "src/scenarios/percent/percent-algorithm-inventory.ts", "PERCENT_ALGORITHM_RULES");
  addEvidence(node.evidence, "src/scenarios/percent/percent-oracle.ts", "relativeShares");
  addEvidence(node.evidence, "src/scenarios/percent/percent-decisions.ts", "PERCENT_AXIS_DECISIONS");
  add(node.entrypoints, "FAMILY_ADAPTERS");
  add(node.entrypoints, "CHART_CAPABILITY_MANIFESTS");
  add(node.tests, "tests/unit/scenarios/chart-scaling-contracts.spec.ts");
  add(node.constraints, "Capability manifest fail-closed запрещает runtime до research gate и требует fixture, transition и oracle");
  addEvidence(node.evidence, "src/scenarios/charts/family-adapters.ts", "FAMILY_ADAPTERS");
  addEvidence(node.evidence, "src/scenarios/charts/capability-manifest.ts", "CHART_CAPABILITY_MANIFESTS");
  add(node.entrypoints, "USER_CHART_TYPE_CATALOG");
  add(node.tests, "tests/unit/scenarios/chart-type-catalog.spec.ts");
  add(node.constraints, "Каталог масштабирования содержит ровно 20 пользовательских типов; UNKNOWN и DEFERRED не считаются доказанным capability");
  addEvidence(node.evidence, "src/scenarios/charts/chart-type-catalog.ts", "USER_CHART_TYPE_CATALOG");
  addEvidence(node.evidence, "docs/qa/chart-capability-catalog.json", "chartTypes");
  add(node.entrypoints, "BAR_TRANSITION_CASES");
  add(node.tests, "tests/unit/scenarios/bar-transition-inventory.spec.ts");
  const expiryConstraint = node.constraints.findIndex(value =>
    value.includes("BAR-A134 runtime/restart")
  );
  const closedExpiryConstraint =
    "BAR-A134 runtime/restart закрыты authentic двухдневным FREE evidence после полного restart";
  if (expiryConstraint >= 0) node.constraints[expiryConstraint] = closedExpiryConstraint;
  else add(node.constraints, closedExpiryConstraint);
  add(node.constraints, "BAR-A135 подтверждён изолированным FREE → activation → ENTERPRISE → save → restart → ENTERPRISE с пользовательским watermark oracle");
  const oldDenominator = node.constraints.findIndex(value =>
    value.includes("source-derived правил") && value.includes("obligation")
  );
  if (oldDenominator >= 0) {
    node.constraints[oldDenominator] =
      "94 source-derived правила и 306 obligations образуют актуальный знаменатель";
  }
  addEvidence(node.evidence, "src/scenarios/bar/bar-transition-inventory.ts", "BAR_TRANSITION_CASES");
  addEvidence(node.evidence, "src/scenarios/bar/bar-algorithm-inventory.ts", "BAR-A135");
  addEvidence(node.evidence, "src/scenarios/bar/bar-algorithm-inventory.ts", "BAR-A136");
  addEvidence(node.evidence, "src/scenarios/bar/bar-algorithm-inventory.ts", "BAR-A117");
  addEvidence(node.evidence, "src/scenarios/bar/bar-algorithm-inventory.ts", "BAR-A146");
});
await updateNode("cdp", async node => {
  add(node.entrypoints, "dispatchEnter");
  add(node.entrypoints, "typeText");
  add(node.tests, "tests/unit/r7/cdp-client.spec.ts");
  addEvidence(node.evidence, "src/r7/cdp/cdp-client.ts", "dispatchEnter");
  addEvidence(node.evidence, "src/r7/cdp/cdp-client.ts", "typeText");
});
await updateNode("slider-driver", async node => {
  add(node.constraints, "saveChart наблюдает закрытие уничтожаемого plugin iframe отдельными короткими CDP probes");
  addEvidence(node.evidence, "src/r7/slider/slider-diagram-driver.ts", "saveChart");
  add(node.entrypoints, "readBarSpreadsheetCellVisualFingerprint");
  add(node.tests, "tests/r7-desktop/bar-formulas-regression.spec.ts");
  add(node.constraints, "Формульный visual oracle сравнивает пиксели ячейки с литералами результата и прежнего значения");
  addEvidence(node.evidence, "src/r7/slider/slider-diagram-driver.ts", "readBarSpreadsheetCellVisualFingerprint");
  add(node.entrypoints, "readPercentChartRuntimeState");
  add(node.tests, "tests/r7-desktop/percent-core-runtime.spec.ts");
  add(node.constraints, "Percent runtime seam читает видимую строку 100%= и фактическую пиксельную длину сегментов без копирования формулы нормализации продукта");
  addEvidence(node.evidence, "src/r7/slider/slider-diagram-driver.ts", "readPercentChartRuntimeState");
});
await updateNode("r7-runtime", async node => {
  add(node.entrypoints, "holdLicenseRunLock");
  add(node.entrypoints, "holdR7ApplicationRunLock");
  add(node.tests, "tests/unit/r7/license-run-lock.spec.ts");
  add(node.constraints, "Лицензионные runners сериализуются межпроцессным fail-closed lock");
  addEvidence(node.evidence, "src/r7/license-run-lock.ts", "holdLicenseRunLock");
  addEvidence(node.evidence, "src/r7/license-run-lock.ts", "holdR7ApplicationRunLock");
  add(node.constraints, "Каждая desktop-сессия получает global application lock и fail-closed отклоняет уже работающие DesktopEditors/editors PID до запуска");
});
await updateNode("contracts", async node => {
  add(node.entrypoints, "createOfficeRuntimeCase");
  add(node.entrypoints, "REUSABLE_EDITOR_TRANSITION");
  add(node.tests, "tests/unit/scenarios/chart-scaling-contracts.spec.ts");
  add(node.constraints, "Общий editor contract не утверждает chart-specific mapping без fixture и независимого oracle");
  addEvidence(node.evidence, "src/contracts/office-runtime-contract.ts", "createOfficeRuntimeCase");
  addEvidence(node.evidence, "src/contracts/chart-editor-contract.ts", "REUSABLE_EDITOR_TRANSITION");
  add(node.entrypoints, "validatePercentPrecisionDecision");
  add(node.tests, "tests/unit/contracts/percent-precision-decision.spec.ts");
  add(node.constraints, "BAR-A115 использует принятый Excel-like контракт сохранения raw value и остаётся expected failure на текущей сборке");
  addEvidence(node.evidence, "src/contracts/percent-precision-decision.ts", "validatePercentPrecisionDecision");
});
await updateNode("guards-inventory", async node => {
  add(node.entrypoints, "auditBarCompletionGates");
  add(node.tests, "tests/unit/inventory/bar-completion-gates.spec.ts");
  add(node.constraints, "Каждый NOT_RUN/ORACLE_REQUIRED obligation обязан иметь один актуальный completion gate");
  addEvidence(node.evidence, "src/inventory/bar-completion-gates.ts", "auditBarCompletionGates");
});
}

async function updateWindowsReleaseSuites(context: CodemapContext): Promise<void> {
  const { root, tracked, updateNode } = context;
await updateNode("r7-tests", async node => {
  // Инвентарь release specs берётся из существующих файлов. Наличие теста
  // не означает runtime PASS; зависимость подтверждает настоящий import.
  for (const file of tracked.filter(file => /^tests\/r7-desktop\/[^/]+-release\.spec\.ts$/.test(file)).sort()) {
    const source = await readCodemapSource(file, root);
    if (!/import[^;]*\bR7Application\b[^;]*from\s*["']\.\.\/\.\.\/src\/r7\/windows\/r7-application\.js["']/s.test(source)) {
      if(file==="tests/r7-desktop/cf-four-host-release.spec.ts"){
        const helper="tests/r7-desktop/cf-four-host-support.ts",support=await readCodemapSource(helper, root);
        if(!hasCodemapImport(source,"./cf-four-host-support.js")||!/\bopen\s*\(/.test(source)||!hasCodemapImport(support,"../../src/r7/windows/r7-application.js")||!support.includes("new R7Application("))throw Error("Four-host helper import/call не подтверждён");
        add(node.tests,file);addEvidence(node.evidence,file,"./cf-four-host-support.js");addEvidence(node.evidence,helper,"new R7Application(");continue;
      }
      throw new Error(`Release spec без подтверждённого импорта R7Application: ${file}`);
    }
    add(node.tests, file);
    addEvidence(node.evidence, file, "../../src/r7/windows/r7-application.js");
  }
  for (const file of ["free-label-position-regression.spec.ts", "copy-style-data-invariants.spec.ts", "conditional-priority-release.spec.ts", "embedded-font-release.spec.ts", "gantt-milestone-date-release.spec.ts", "table-alignment-release.spec.ts", "line-legend-color-release.spec.ts", "line-segment-release.spec.ts", "line-cell-fill-release.spec.ts", "unavailable-link-release.spec.ts", "gantt-task-date-selection-release.spec.ts", "local-sheet-unavailable-release.spec.ts", "r7-spreadsheet-local-probe.spec.ts"]) {
    add(node.tests, "tests/r7-desktop/" + file);
    addEvidence(node.evidence, "tests/r7-desktop/" + file, "R7Application");
  }
  add(node.tests, "tests/r7-desktop/chart-family-runtime-smoke.spec.ts");
  add(node.entrypoints, "chart-family-runtime-smoke.spec.ts");
  add(node.constraints, "Family smoke проверяет persistence/restart шести семейств и может выбирать любой из 20 типов; текущий payload проходит scatter и bubble");
  addEvidence(node.evidence, "tests/r7-desktop/chart-family-runtime-smoke.spec.ts", "FAMILY_RUNTIME_REPRESENTATIVES");
  add(node.tests, "tests/r7-desktop/percent-core-runtime.spec.ts");
  add(node.entrypoints, "percent-core-runtime.spec.ts");
  const percentCoreConstraint = node.constraints.findIndex(value =>
    value.startsWith("Percent core")
  );
  const currentPercentCoreConstraint =
    "Проверка 100% гистограммы использует двадцать три отдельных слайда: процентные пункты, итог 100%=, четыре направления, стрелки сравнения, параметры создания, отмена, непрерывный порядок положительных, нулевых и отрицательных частей стека, пустые и текстовые ячейки, серии и категории, независимый разворот таблицы и диаграммы, включение и отключение строки 100%=, скрытие серии и категории, ручные границы процентной шкалы, все режимы сортировки сегментов и категорий, маска скругления Stack в вертикальном, горизонтальном и обратном направлениях; сохранение, повторное открытие и перезапуск подтверждены, процессы Р-7 закрываются";
  if (percentCoreConstraint >= 0) node.constraints[percentCoreConstraint] = currentPercentCoreConstraint;
  else add(node.constraints, currentPercentCoreConstraint);
  addEvidence(node.evidence, "tests/r7-desktop/percent-core-runtime.spec.ts", "100% гистограмма с накоплением: нормализация и строка 100%=");
  add(node.tests, "tests/r7-desktop/bar-license-expiry.spec.ts");
  add(node.entrypoints, "bar-license-expiry.spec.ts");
  add(node.constraints, "Фаза arm требует явный SLIDER_R7_ALLOW_EXPIRY_ARM=true");
  add(node.constraints, "Успешная активация и подтверждённый invalid-key зачёркивают ровно одну запись пула; прочие ошибки ключ не расходуют");
  add(node.tests, "tests/unit/framework/license-session-activation-policy.spec.ts");
  addEvidence(node.evidence, "tests/r7-desktop/bar-license-expiry.spec.ts", "claim: authentic license expiry runtime/restart");
  addEvidence(node.evidence, "tests/r7-desktop/bar-license-session-activation.spec.ts", "claim: accepted ENTERPRISE persists through process restart");
  add(node.tests, "tests/r7-desktop/bar-license-invalid-key.spec.ts");
  addEvidence(node.evidence, "tests/r7-desktop/bar-license-invalid-key.spec.ts", "claim: invalid key rejection remains FREE through process restart");
});
await updateNode("runner-scripts", async node => {
  add(node.entrypoints, "write-chart-capability-catalog.ts");
  add(node.entrypoints, "run-r7-percent-core.ts");
  addEvidence(node.evidence, "scripts/run-r7-percent-core.ts", "runSubprocess");
  add(node.tests, "tests/unit/scenarios/chart-type-catalog.spec.ts");
  addEvidence(node.evidence, "scripts/write-chart-capability-catalog.ts", "validateChartTypeCatalog");
  add(node.entrypoints, "run-r7-license-expiry-session.ts");
  add(node.tests, "tests/unit/framework/license-expiry-session-script.spec.ts");
  add(node.constraints, "Expiry arm переиспользует одну активацию для functional, visual, crash и authentic expiry");
  addEvidence(node.evidence, "scripts/run-r7-license-expiry-session.ts", "runArmRegression");
  add(node.entrypoints, "run-r7-license-invalid-key.ts");
  add(node.constraints, "Все runners, изменяющие лицензию, занимают общий межпроцессный lock");
  addEvidence(node.evidence, "scripts/run-r7-license-invalid-key.ts", "withLicenseRunLock");
  add(node.constraints, "XLSX format matrix принимает явный список case id для focused wave до трёх классов");
  addEvidence(node.evidence, "scripts/run-r7-xlsx-number-matrix.ts", "SLIDER_R7_FORMAT_MATRIX_CASES");
  add(node.entrypoints, "run-r7-license-expiry.ts");
  addEvidence(node.evidence, "scripts/run-r7-license-expiry.ts", "runSubprocess");
  add(node.entrypoints, "validate-bar-a115-decision.ts");
  addEvidence(node.evidence, "scripts/validate-bar-a115-decision.ts", "validatePercentPrecisionDecision");
  add(node.entrypoints, "audit-bar-completion-gates.ts");
  addEvidence(node.evidence, "scripts/audit-bar-completion-gates.ts", "auditBarCompletionGates");
});

}

async function updateInvalidLicenseRelations(context: CodemapContext): Promise<void> {
  const { model } = context;

const invalidKeyFlow: FlowModel = {
  trigger: invalidKeyTrigger,
  steps: ["runner-scripts", "r7-tests", "presentation", "r7-runtime", "cdp", "slider-driver", "bar-model"],
  outcome: "Изолированный invalid-key → FREE → process restart → FREE с watermark, без доступа к пулу ключей"
};
const invalidKeyFlowIndex = model.flows.findIndex(flow => flow.trigger === invalidKeyTrigger);
if (invalidKeyFlowIndex >= 0) model.flows[invalidKeyFlowIndex] = invalidKeyFlow;
else model.flows.push(invalidKeyFlow);

const runnerFixtures = model.edges.find(edge =>
  edge.from === "runner-scripts" && edge.to === "fixtures"
);
if (!runnerFixtures) throw new Error("codemap edge runner-scripts -> fixtures не найден");
addEvidence(
  runnerFixtures.evidence,
  "scripts/run-r7-license-expiry.ts",
  "bar-license-expiry.spec.ts"
);
let runnerContracts = model.edges.find(edge =>
  edge.from === "runner-scripts" && edge.to === "contracts"
);
if (!runnerContracts) {
  runnerContracts = {
    from: "runner-scripts",
    to: "contracts",
    type: "calls",
    evidence: []
  };
  model.edges.push(runnerContracts);
}
addEvidence(
  runnerContracts.evidence,
  "scripts/validate-bar-a115-decision.ts",
  "validatePercentPrecisionDecision"
);
const runnerInventory = model.edges.find(edge =>
  edge.from === "runner-scripts" && edge.to === "guards-inventory"
);
if (!runnerInventory) throw new Error("codemap edge runner-scripts -> guards-inventory не найден");
addEvidence(
  runnerInventory.evidence,
  "scripts/audit-bar-completion-gates.ts",
  "auditBarCompletionGates"
);

}

async function updateReleaseFlows(context: CodemapContext): Promise<void> {
  const { model } = context;

const expiryFlow: FlowModel = {
  trigger: expiryTrigger,
  steps: [
    "runner-scripts", "r7-tests", "fixtures", "presentation", "r7-runtime",
    "cdp", "slider-driver", "bar-model", "ooxml"
  ],
  outcome: "Одна активация → functional/visual/crash ENTERPRISE regression → authentic expiry arm → natural expiry → FREE → restart → FREE"
};
const flowIndex = model.flows.findIndex(flow => flow.trigger === expiryTrigger);
if (flowIndex >= 0) model.flows[flowIndex] = expiryFlow;
else model.flows.push(expiryFlow);


const decisionFlow: FlowModel = {
  trigger: decisionTrigger,
  steps: ["runner-scripts", "contracts", "bar-model"],
  outcome: "Fail-closed проверка принятого Excel-like oracle для raw percentage precision"
};
const decisionFlowIndex = model.flows.findIndex(
  flow => flow.trigger === decisionTrigger
);
if (decisionFlowIndex >= 0) model.flows[decisionFlowIndex] = decisionFlow;
else model.flows.push(decisionFlow);


const completionFlow: FlowModel = {
  trigger: completionTrigger,
  steps: ["runner-scripts", "guards-inventory", "bar-model"],
  outcome: "0 unresolved obligations; READY_100 либо fail-closed при unmapped/stale gate"
};
const completionFlowIndex = model.flows.findIndex(
  flow => flow.trigger === completionTrigger
);
if (completionFlowIndex >= 0) model.flows[completionFlowIndex] = completionFlow;
else model.flows.push(completionFlow);


const percentCoreFlow: FlowModel = {
  trigger: percentCoreTrigger,
  steps: ["runner-scripts", "r7-tests", "presentation", "r7-runtime", "cdp", "slider-driver", "bar-model", "ooxml"],
  outcome: "Двадцать три слайда 100% гистограммы → процентные пункты и итог 100%= → четыре направления → стрелки и параметры создания → знаковые и ошибочные значения → серии и категории → независимый разворот таблицы и диаграммы → обратное отключение 100%= → скрытие серии и категории → ручные границы процентной шкалы → сортировка сегментов и категорий → маска внешних углов Stack в трёх направлениях → сохранение, повторное открытие и перезапуск"
};
const percentCoreFlowIndex = model.flows.findIndex(
  flow => flow.trigger === percentCoreTrigger
);
if (percentCoreFlowIndex >= 0) model.flows[percentCoreFlowIndex] = percentCoreFlow;
else model.flows.push(percentCoreFlow);

const algorithmFlow = model.flows.find(flow =>
  flow.trigger === "npm run qa:bar-algorithms"
);
if (!algorithmFlow) throw new Error("codemap flow qa:bar-algorithms не найден");
algorithmFlow.outcome =
  "94 source-derived правила и 306 obligations; matcher раздельно считает automation coverage, rule coverage, product pass rate, expected failures, unknown и stale claims";

// MS installed integration использует только общий CDP transport, без R7 host/driver.
}

async function updateMicrosoftIntegration(context: CodemapContext): Promise<void> {
  const { model, root, updateNode } = context;
const msSpecs = [
  "tests/desktop-office/multiline-label-layout-integration.spec.ts",
  "tests/desktop-office/ms-table-alignment-integration.spec.ts",
  "tests/desktop-office/ms-chart-algorithms-integration.spec.ts",
  "tests/desktop-office/ms-embedded-fonts-integration.spec.ts",
  "tests/desktop-office/ms-file-import-integration.spec.ts",
  "tests/desktop-office/ms-gantt-integration.spec.ts",
  "tests/desktop-office/ms-copy-style-integration.spec.ts",
  "tests/desktop-office/ms-cf-batch-integration.spec.ts",
  "tests/desktop-office/ms-formula-warning-integration.spec.ts"
];

if (!model.nodes.some(node => node.id === msNodeId)) {
  model.nodes.push({
    id: msNodeId,
    path: "tests/desktop-office",
    role: "Интеграционные проверки установленного Windows MS Office редактора",
    entrypoints: [], tests: [], constraints: [], evidence: []
  });
}
await updateNode(msNodeId, async node => {
  for (const file of msSpecs) {
    const source = await readCodemapSource(file, root);
    const internalImports = [...source.matchAll(/from\s*["'](\.\.\/[^"']+)["']/g)]
      .map(match => match[1]);
    const allowedImports = file.endsWith("ms-cf-batch-integration.spec.ts")
      ? ["../../src/r7/cdp/cdp-client.js", "../../src/fixtures/ms-cf-batch-fixture.js", "../../src/desktop-office/ms-native-error-log.js", "../../src/desktop-office/resource-lifecycle.js"]
      : file.endsWith("ms-formula-warning-integration.spec.ts")
        ? ["../../src/r7/cdp/cdp-client.js", "../../src/desktop-office/ms-cf-artifact-verifier.js", "../../src/desktop-office/warning-observer.js", "../../src/desktop-office/ms-native-error-log.js", "../../src/desktop-office/resource-lifecycle.js"]
        : ["../../src/r7/cdp/cdp-client.js"];
    if (internalImports.length !== allowedImports.length || internalImports.some(value =>
      !allowedImports.includes(value!)) || !source.includes("CdpClient.connect")) {
      throw new Error(`MS spec нарушает подтверждённый CDP-only scope: ${file}`);
    }
    add(node.tests, file);
    add(node.entrypoints, path.basename(file));
    addEvidence(node.evidence, file, "../../src/r7/cdp/cdp-client.js");
  }
  for (const constraint of [
    "Actual установленный MS editor; explicit opt-in, exact target/path и ownership guards",
    "Переиспользуется generic CDP, без R7 host/driver и mocks",
    "Ручной native opener — внешний DYNAMIC_RUNTIME precondition",
    "Runtime API через evaluate — DYNAMIC_RUNTIME, не прямые AST imports продукта",
    "Integration не означает native E2E, Save/restart или полную приёмку задачи",
    "Изменяющие модель suites проверяют restore; fonts suite только читает"
  ]) add(node.constraints, constraint);
});
let msEdge = model.edges.find(edge =>
  edge.from === msNodeId && edge.to === "cdp" && edge.type === "calls"
);
if (!msEdge) {
  msEdge = { from: msNodeId, to: "cdp", type: "calls", evidence: [] };
  model.edges.push(msEdge);
}
for (const file of msSpecs) addEvidence(msEdge.evidence, file, "CdpClient.connect");

if (!model.flows.some(flow => flow.trigger === msTrigger)) {
  model.flows.push({
    trigger: msTrigger,
    steps: [msNodeId, "cdp"],
    outcome: "Actual MS observations и JSON/PNG evidence; opener внешний, native lifecycle/persistence требуют отдельного evidence"
  });
}

// MS CF batch: статические imports подтверждены; native EventLog — DYNAMIC_RUNTIME.
}

async function updateMicrosoftCfBatch(context: CodemapContext): Promise<void> {
  const { model, updateNode } = context;





if (!model.nodes.some(node => node.id === diagnosticsId)) model.nodes.push({
  id: diagnosticsId, path: "src/desktop-office", role: "Диагностика MS Office и устойчивый quarantine guard",
  entrypoints: ["readMsNativeErrors", "msCfQuarantinePath"], tests: [cfUnit],
  constraints: ["Только чтение Application/Slider_AI; временная корреляция не доказывает host PID", "Новые ошибки дают INCONCLUSIVE_NATIVE_ERROR, unit проверяет guard path"],
  evidence: [{path: "src/desktop-office/ms-native-error-log.ts", symbol: "readMsNativeErrors"}, {path: cfUnit, symbol: "msCfQuarantinePath"}]
});
await updateNode("fixtures", async node => {
  add(node.entrypoints, "buildMsCfBatchFixtures"); add(node.tests, cfUnit);
  addEvidence(node.evidence, cfFixture, "buildMsCfBatchFixtures");
  addEvidence(node.evidence, cfUnit, "../../../src/fixtures/ms-cf-batch-fixture.js");
  add(node.constraints, "MS CF batch TS fixture native NOT_RUN: unit/OOXML не доказывают native Microsoft Save");
});
await updateNode("runner-scripts", async node => {
  add(node.entrypoints, cfScript); add(node.tests, cfUnit);
  addEvidence(node.evidence, cfScript, "buildMsCfBatchFixtures");
});
await updateNode(msNodeId, node => add(node.constraints, "CF batch getSerializedData синхронизирует LS cache; facade integration не доказывает native Save/restart"));
for (const [from, to, file, symbol] of [
  [msNodeId, "fixtures", cfSpec, "../../src/fixtures/ms-cf-batch-fixture.js"],
  [msNodeId, diagnosticsId, cfSpec, "../../src/desktop-office/ms-native-error-log.js"],
  ["runner-scripts", "fixtures", cfScript, "../src/fixtures/ms-cf-batch-fixture.js"]
]) {
  let edge = model.edges.find(item => item.from === from && item.to === to && item.type === "calls");
  if (!edge) { edge = {from: from!, to: to!, type: "calls", evidence: []}; model.edges.push(edge); }
  addEvidence(edge.evidence, file!, symbol!);
}
// Незавершённый Python-порт хранится отдельно; native E2E им не доказан.
if (!model.nodes.some(node => node.id === "ms-cf-python")) model.nodes.push({
  id: "ms-cf-python", path: "python/ms_cf",
  role: "Python CF: fixtures и oracle; native adapter пока не квалифицирован",
  entrypoints: ["python -m ms_cf.scenario", "create_fixture", "compare_snapshot"],
  tests: ["python/tests/test_ms_cf_fixtures.py", "python/tests/test_ms_cf_oracle.py", "python/tests/test_ms_cf_scenario.py"],
  constraints: ["16 pure unittest не доказывают GUI/E2E", "Native HWND binding требует квалификации до запуска", "GUI только после команды пользователя и согласования слота"],
  evidence: [
    {path: "python/ms_cf/scenario.py", symbol: "from .fixtures import create_fixture"},
    {path: "python/ms_cf/scenario.py", symbol: "from .oracle import compare_snapshot, read_saved_model"},
    {path: "python/ms_cf/capture.py", symbol: "capture_snapshot"},
    {path: "python/ms_cf/native_windows.py", symbol: "NativeOffice"}
  ]
});
for (const scope of ["framework-tests", "product-tests", "shared-tests"]) if (!model.scope.includes(scope)) model.scope.push(scope);
if (!model.scope.includes("python")) model.scope.push("python");

await updateNode(diagnosticsId, async node => {
  add(node.entrypoints, "compareSnapshot");
  add(node.tests, "tests/unit/desktop-office/ms-cf-snapshot-oracle.spec.ts");
  addEvidence(node.evidence, "src/desktop-office/ms-cf-snapshot-oracle.ts", "compareSnapshot");
  addEvidence(node.evidence, "tests/unit/desktop-office/ms-cf-snapshot-oracle.spec.ts", "../../../src/desktop-office/ms-cf-snapshot-oracle.js");
  add(node.constraints, "CF comparator проверяет предоставленный snapshot; unit/receipt flags не доказывают native выполнение");
});
if (!model.flows.some(flow => flow.trigger === cfTrigger)) model.flows.push({
  trigger: cfTrigger, steps: ["runner-scripts", "fixtures", msNodeId, "cdp", diagnosticsId],
  outcome: "TS XLSX/manifest и opt-in snapshot/raster/diagnostics; native импорт внешний DYNAMIC_RUNTIME, native Save не доказан"
});

// Переносимые MS CF TS fixtures/artifact guards. Проверяем реальные imports и calls.
}

async function updatePortableCfModules(context: CodemapContext): Promise<void> {
  const { model, root } = context;








const portableCfNodes: NodeModel[] = [
  {
    id: "ms-cf-portable-fixtures", path: portableCfFixture,
    role: "Асинхронные MS CF XLSX fixtures с независимыми литералами и защитой writers",
    entrypoints: ["createMsCfFixture", "validateMsCfFixture"], tests: [portableCfFixtureUnit],
    constraints: ["Новые книги NATIVE_NOT_RUN; unit/ExcelJS read не доказывают native Excel", "remaining29 переиспользует прежний batch generator; wx и отдельные mkdtemp"],
    evidence: [{ path: portableCfFixture, symbol: "export async function createMsCfFixture" }, { path: portableCfFixtureUnit, symbol: "Promise.allSettled" }]
  },
  {
    id: "ms-cf-artifact-verifier", path: portableCfVerifier,
    role: "Source SHA/manifest/OPC/ownership guards и CLI подготовки или replay",
    entrypoints: ["verifyCfArtifact", "readCfSavedModel", "runCfArtifactCommand", "assertCfOwnership"], tests: [portableCfVerifierUnit],
    constraints: ["NOT_PROVEN_BY_REPLAY; pure ownership receipt не является native producer", "Capture/restart отсутствуют; XML extraction узкий, не универсальный validator"],
    evidence: [{ path: portableCfVerifier, symbol: "export async function verifyCfArtifact" }, { path: portableCfVerifierUnit, symbol: "duplicate OPC" }]
  },
  {
    id: "ms-cf-readonly-capture", path: portableCfCapture,
    role: "Read-only установленный MS editor snapshot/raster через общий CDP",
    entrypoints: ["captureMsCfSnapshot", "runCfCaptureCommand", "npx tsx src/desktop-office/ms-cf-capture.ts"], tests: [portableCfCaptureUnit],
    constraints: ["Только согласованный GUI/CDP слот и local9335 exact installed target/own ID", "Direct serialize без facade setters; wx artifacts; close только своего socket", "Unit mock не заменяет native import/Save/restart"],
    evidence: [{ path: portableCfCapture, symbol: "export async function captureMsCfSnapshot" }, { path: portableCfCaptureUnit, symbol: "runInNewContext" }]
  },
  {
    id: "ms-cf-portable-unit-tests", path: "tests/unit",
    role: "Независимые parallel unit сценарии CF fixture и artifact guards",
    entrypoints: ["npx playwright test --project=unit tests/unit/ms-cf-fixtures.spec.ts tests/unit/ms-cf-artifact-verifier.spec.ts tests/unit/ms-cf-capture.spec.ts"],
    tests: [portableCfFixtureUnit, portableCfVerifierUnit, portableCfCaptureUnit],
    constraints: ["Изолированные temporary directories; без GUI/COM/CDP", "Конкурентная запись одного файла — намеренный race test"],
    evidence: [{ path: portableCfFixtureUnit, symbol: "createMsCfFixture" }, { path: portableCfVerifierUnit, symbol: "verifyCfArtifact" }, { path: portableCfCaptureUnit, symbol: "captureMsCfSnapshot" }]
  }
];
portableCfNodes.push({
  id: "ms-cf-priority-transition", path: priorityOracle,
  role: "Pure oracle локального приоритета CF: baseline/cancel/confirm/restarted",
  entrypoints: ["verifyPriorityTransitions"], tests: [priorityOracleUnit],
  constraints: ["Target13: stored и3opaque interior probes; controls12/14 MODEL_ONLY", "Полная provenance и unrelated stored invariant; import correctness/native GUI не доказываются"],
  evidence: [{path:priorityOracle,symbol:"export function verifyPriorityTransitions"}, {path:priorityOracleUnit,symbol:"verifyPriorityTransitions"}]
});
portableCfNodes.find(node=>node.id==="ms-cf-portable-unit-tests")!.tests.push(priorityOracleUnit);
for (const portable of portableCfNodes) {
  const existing = model.nodes.find(node => node.id === portable.id);
  if (existing) Object.assign(existing, portable);
  else model.nodes.push(portable);
}
const portableCfRelations = [
  ["ms-cf-portable-fixtures", "fixtures", portableCfFixture, "../fixtures/ms-cf-batch-fixture.js", "buildMsCfBatchFixtures"],
  ["ms-cf-artifact-verifier", "ms-cf-portable-fixtures", portableCfVerifier, "./ms-cf-fixtures.js", "createMsCfFixture"],
  ["ms-cf-artifact-verifier", diagnosticsId, portableCfVerifier, "./ms-cf-snapshot-oracle.js", "compareSnapshot"],
  ["ms-cf-portable-unit-tests", "ms-cf-portable-fixtures", portableCfFixtureUnit, "../../src/desktop-office/ms-cf-fixtures.js", "createMsCfFixture"],
  ["ms-cf-portable-unit-tests", "ms-cf-artifact-verifier", portableCfVerifierUnit, "../../src/desktop-office/ms-cf-artifact-verifier.js", "verifyCfArtifact"]
  , ["ms-cf-readonly-capture", "cdp", portableCfCapture, "../r7/cdp/cdp-client.js", "CdpClient.connect"]
  , ["ms-cf-readonly-capture", "ms-cf-artifact-verifier", portableCfCapture, "./ms-cf-artifact-verifier.js", "verifyCfArtifact"]
  , ["ms-cf-portable-unit-tests", "ms-cf-readonly-capture", portableCfCaptureUnit, "../../src/desktop-office/ms-cf-capture.js", "captureMsCfSnapshot"]
  , ["ms-cf-portable-unit-tests", "ms-cf-priority-transition", priorityOracleUnit, "../../src/desktop-office/ms-cf-priority-transition-oracle.js", "verifyPriorityTransitions"]
] as const;
for (const [from, to, file, dependency, called] of portableCfRelations) {
  const source = await readCodemapSource(file, root);
  // Import — не самостоятельное доказательство calls: требуется вызов в том же файле.
  if (!hasCodemapImport(source,dependency) || !new RegExp(`\\b${called}\\s*\\(`).test(source)) throw new Error(`Не подтверждены MS CF import/call: ${file} -> ${dependency}:${called}`);
  let edge = model.edges.find(item => item.from === from && item.to === to && item.type === "calls");
  if (!edge) { edge = { from, to, type: "calls", evidence: [] }; model.edges.push(edge); }
  addEvidence(edge.evidence, file, dependency); addEvidence(edge.evidence, file, `${called}(`);
}
const captureGuardSource = await readCodemapSource(portableCfCapture, root);
if (!/\bisCfInstalledEditorTarget\s*\(/.test(captureGuardSource)) throw new Error("Capture guard call отсутствует");
const captureVerifierEdge = model.edges.find(edge => edge.from === "ms-cf-readonly-capture" && edge.to === "ms-cf-artifact-verifier" && edge.type === "calls")!;
addEvidence(captureVerifierEdge.evidence, portableCfCapture, "isCfInstalledEditorTarget(");
for (const flow of [
  { trigger: "MS CF async prepare CLI", steps: ["ms-cf-artifact-verifier", "ms-cf-portable-fixtures", "fixtures"], outcome: "Новый XLSX/manifest; no-overwrite, source SHA, native qualification ещё нужна" },
  { trigger: "MS CF artifact replay CLI", steps: ["ms-cf-artifact-verifier", diagnosticsId], outcome: "Source/OPC/metadata gates и bounded snapshot verdict; native NOT_PROVEN_BY_REPLAY" }
  , { trigger: "MS CF read-only capture согласованного installed target", steps: ["ms-cf-readonly-capture", "cdp", "ms-cf-artifact-verifier", diagnosticsId], outcome: "Own exact ID/source stable, direct raster/PNG без setters; native Save/restart требуют отдельной проверки" }
] satisfies FlowModel[]) {
  const existing = model.flows.findIndex(item => item.trigger === flow.trigger);
  if (existing >= 0) model.flows[existing] = flow; else model.flows.push(flow);
}

// Formula warning и hint keyboard дополняют существующие20 primary groups.
}

async function updateWarningAndHintModules(context: CodemapContext): Promise<void> {
  const { model, root, updateNode } = context;









await updateNode("fixtures", async node => {
  add(node.entrypoints, "prepareWarningFixture"); add(node.tests, warningFixtureUnit);
  add(node.constraints, "Warning XLSX cache — authored input; native qualification и actual warning lifecycle проверяются отдельно");
  addEvidence(node.evidence, warningFixture, "export async function prepareWarningFixture");
  addEvidence(node.evidence, warningFixtureUnit, "prepareWarningFixture(");
});
await updateNode(diagnosticsId, async node => {
  for (const entry of ["observeMsWarning", "validateWarningObserverOptions", "WARNING_DIRECT_READ", "WARNING_CLICK_TARGET_READ", "WARNING_SOURCE_SHEETS_READ"]) add(node.entrypoints, entry);
  add(node.tests, warningObserverUnit); add(node.tests, warningSpec);
  add(node.constraints, "Read-only warning snapshot не доказывает native ACK/count/Save lifecycle; local9335/exact installed target/sourceSHA/own ID обязательны");
  addEvidence(node.evidence, warningObserver, "export async function observeMsWarning");
  addEvidence(node.evidence, warningObserverUnit, "WARNING_DIRECT_READ");
  add(node.tests, "tests/unit/ms-native-error-reader.spec.ts");
  add(node.tests, "tests/unit/ms-warning-completion-contract.spec.ts");
  addEvidence(node.evidence, "src/desktop-office/ms-native-error-log.ts", "buildMsNativeErrorCommand");
  add(node.constraints, "Native health читает EventLogReader без message resources; фильтрует ошибки до вывода; warning Cancel ждёт completion Promise false");
});
await updateNode(msNodeId, async node => {
  add(node.tests, warningObserverUnit);
  add(node.constraints, "Warning integration: public preview opener и trusted clicks; OS picker/placement/Save/restart не аттестуются");
  addEvidence(node.evidence, warningSpec, "validateWarningObserverOptions(");
});
await updateNode("runner-scripts", async node => {
  add(node.entrypoints, warningPrepare); add(node.entrypoints, warningSnapshot);
  add(node.tests, warningFixtureUnit); add(node.tests, warningObserverUnit);
  addEvidence(node.evidence, warningPrepare, "prepareWarningFixture(");
  addEvidence(node.evidence, warningSnapshot, "observeMsWarning(");
});
await updateNode("slider-driver", async node => {
  add(node.entrypoints, "probeHintKeyboard"); add(node.tests, hintProbeUnit);
  add(node.entrypoints, "probeFormulaHintThroughUi");
  add(node.constraints, "Hint ASCII prefix использует trusted rawKeyDown/char/keyUp и readback caret/token; observer удаляется finally; mock не доказывает GUI");
  addEvidence(node.evidence, hintProbe, "export async function probeHintKeyboard");
  addEvidence(node.evidence, "src/r7/slider/slider-diagram-driver.ts", "probeHintKeyboard(this.cdp");
  addEvidence(node.evidence, hintProbeUnit, "probeHintKeyboard(");
});
await updateNode("r7-tests", async node => {
  add(node.tests, "tests/r7-desktop/bar-formulas-regression.spec.ts");
  add(node.tests, hintProbeUnit);
  add(node.constraints, "BAR-A112 hint keyboard evidence квалифицируется отдельно от вычисления формулы; отсутствие trusted input — TESTABILITY_GAP");
});
const warningRelations = [
  ["runner-scripts", "fixtures", warningPrepare, "../src/fixtures/unsupported-formula-warning-fixture.js", "prepareWarningFixture"],
  ["runner-scripts", diagnosticsId, warningSnapshot, "../src/desktop-office/warning-observer.js", "observeMsWarning"],
  [diagnosticsId, "cdp", warningObserver, "../r7/cdp/cdp-client.js", "CdpClient.connect"],
  [diagnosticsId, diagnosticsId, warningObserver, "./ms-cf-artifact-verifier.js", "isCfInstalledEditorTarget"],
  [msNodeId, diagnosticsId, warningSpec, "../../src/desktop-office/warning-observer.js", "validateWarningObserverOptions"],
  [msNodeId, diagnosticsId, warningSpec, "../../src/desktop-office/ms-cf-artifact-verifier.js", "isCfInstalledEditorTarget"],
  [msNodeId, diagnosticsId, warningSpec, "../../src/desktop-office/ms-native-error-log.js", "readMsNativeErrors"]
] as const;
for (const [from, to, file, dependency, called] of warningRelations) {
  const source = await readCodemapSource(file, root);
  const escaped = called.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  if (!hasCodemapImport(source,dependency) || !new RegExp(`\\b${escaped}\\s*\\(`).test(source)) throw new Error(`Warning import/call отсутствует: ${file}:${called}`);
  let edge = model.edges.find(item => item.from === from && item.to === to && item.type === "calls");
  if (!edge) { edge = { from, to, type: "calls", evidence: [] }; model.edges.push(edge); }
  addEvidence(edge.evidence, file, dependency); addEvidence(edge.evidence, file, `${called}(`);
}
// Внутри slider-driver group: реальный import + call, без нового primary node.
for (const [file, dependency, called] of [
  ["src/r7/slider/slider-diagram-driver.ts", "./hint-keyboard-probe.js", "probeHintKeyboard"],
  [hintProbeUnit, "../../../src/r7/slider/hint-keyboard-probe.js", "probeHintKeyboard"],
  [warningFixtureUnit, "../../src/fixtures/unsupported-formula-warning-fixture.js", "prepareWarningFixture"]
] as const) {
  const source = await readCodemapSource(file, root);
  if (!hasCodemapImport(source,dependency) || !new RegExp(`\\b${called}\\s*\\(`).test(source)) throw new Error(`Warning/hint internal import/call отсутствует: ${file}:${called}`);
}

}

async function updateAsyncRuntimeRelations(context: CodemapContext): Promise<void> {
  const { model, root, updateNode } = context;
// Headless runner и host-qualified MS capture: только проверенные imports/calls.
await updateNode("config",async node=>{add(node.tests,"tests/unit/async-windows-cli.spec.ts");addEvidence(node.evidence,"tests/unit/async-windows-cli.spec.ts","holdLicenseRunLock");});
await updateNode("config",async node=>{add(node.tests,"tests/unit/async-safety.spec.ts");add(node.constraints,"Typed Promise guards в migrated scope; AST blocking IO baseline для src/scripts");addEvidence(node.evidence,"eslint.config.js","no-floating-promises");addEvidence(node.evidence,"scripts/eslint/async-safety.mjs","blockingRule");addEvidence(node.evidence,"configs/async-blocking-baseline.json","scripts/");});

await updateNode("config",async node=>{add(node.entrypoints,"runFastRegression");add(node.tests,fastUnit);add(node.constraints,"Три headless child groups; spawnFastChild дожидается close, UUID outputs, PARTIAL_SKIP не PASS");addEvidence(node.evidence,fastRunner,"runSubprocess(command,args,options)");addEvidence(node.evidence,fastRunner,"run:FastSpawn=spawnFastChild");addEvidence(node.evidence,"src/config/async-subprocess.ts","spawn(command, [...args]");add(node.tests,"tests/unit/async-subprocess.spec.ts");});
await updateNode("runner-scripts",async node=>{add(node.entrypoints,"npx tsx scripts/run-fast-regression.ts --workers 6,2,2");add(node.tests,fastUnit);addEvidence(node.evidence,fastCli,"runFastRegression(");});
await updateNode(diagnosticsId,async node=>{add(node.constraints,"Host binding PP9335/Excel9336: before/after OS parent chain и отдельный process-local WebView UDF");addEvidence(node.evidence,portableCfCapture,"promisify(execFile)");addEvidence(node.evidence,portableCfCapture,"from 'node:child_process'");});
for(const file of ["tests/r7-desktop/cf-four-host-release.spec.ts","tests/r7-desktop/cf-four-host-support.ts","tests/r7-desktop/cf-profile-recovery.spec.ts"])await updateNode("r7-tests",async node=>{add(node.tests,file);addEvidence(node.evidence,file,"import");});
const newRelations=[
 ["runner-scripts","r7-macos-runtime","scripts/run-r7-macos-windows-candidates.ts","../src/r7/macos/windows-candidate-bundle.js","prepareWindowsCandidateSources"],
 ["r7-macos-runtime","config","src/r7/macos/windows-candidate-bundle.ts","../../config/scenario-source.js","resolveScenarioSources"],
 ["runner-scripts","config","scripts/run-test-suite.ts","../src/config/architecture-runner.js","runArchitectureSuite"],
 ["runner-scripts","config","scripts/migrate-test-layout.ts","../src/config/test-architecture.js","loadArchitectureRules"],
 ["codemap-generator","config","scripts/generate-codemap.ts","../src/config/scenario-source.js","resolveScenarioSources"],
 ["config","config","src/config/architecture-runner.ts","./test-architecture.js","classifyInventory"],
 ["config","config",fastRunner,"./async-subprocess.js","runSubprocess"],
 ...["percent-grid","percent-axis-visibility","percent-legend","percent-legend-item","percent-data-table","percent-external-legend","percent-annotation-lines","percent-annotation-edit","percent-annotation-delete","percent-gap-connector","percent-core","percent-label-format","percent-label-layout","percent-scale-range","percent-xlsx-lifecycle","regression","percent-close-without-save","percent-data-undo-redo","percent-crash-recovery","percent-free-watermark","percent-xlsx-break-restore","percent-formulas","percent-invalid-key","percent-opened-workbook","percent-visual","percent-xlsx-color-hash","percent-xlsx-format-matrix","percent-xlsx-formulas","percent-xlsx-local-link","percent-xlsx-path-change"].map(name=>["runner-scripts","config",`scripts/run-r7-${name}.ts`,"../src/config/async-subprocess.js","runSubprocess"]),
 [diagnosticsId,"r7-runtime",portableCfCapture,"../r7/windows/r7-application.js","WindowsTargetDiscovery"],
 ["runner-scripts","config",fastCli,"../src/config/fast-regression-runner.js","runFastRegression"],
 ["config","config",fastUnit,"../../src/config/fast-regression-runner.js","runFastRegression"],
 ["r7-tests","r7-runtime","tests/r7-desktop/cf-four-host-support.ts","../../src/r7/windows/r7-application.js","R7Application"],
 ["r7-tests","slider-driver","tests/r7-desktop/cf-four-host-support.ts","../../src/r7/slider/slider-diagram-driver.js","SliderDiagramDriver"],
 ["r7-tests","ooxml","tests/r7-desktop/cf-four-host-support.ts","../../src/ooxml/async-archive.js","unzipArchive"],
 ["r7-tests","r7-runtime","tests/r7-desktop/cf-four-host-release.spec.ts","../../src/r7/windows/r7-application.js","WindowsTargetDiscovery"],
 ["r7-tests","slider-driver","tests/r7-desktop/cf-four-host-release.spec.ts","../../src/r7/slider/xlsx-preview-driver.js","XlsxPreviewDriver"],
 ["runner-scripts",diagnosticsId,"scripts/run-owned-windows-host.ts","../src/desktop-office/owned-windows-host.js","runOwnedWindowsHost"],
 [diagnosticsId,diagnosticsId,"src/desktop-office/owned-windows-host.ts","./resource-lifecycle.js","withResourceLifecycle"],
 [diagnosticsId,diagnosticsId,"src/desktop-office/sky-owned-host-ui.ts","./owned-windows-host.js","WindowsOwnedHostBackend"],
 [diagnosticsId,diagnosticsId,"src/scenarios/windows-owned-host-qualification.ts","../desktop-office/owned-windows-host.js","runOwnedWindowsHost"],
 [msNodeId,diagnosticsId,"tests/desktop-office/ms-cf-batch-integration.spec.ts","../../src/desktop-office/resource-lifecycle.js","withResourceLifecycle"],
 [msNodeId,diagnosticsId,"tests/desktop-office/ms-formula-warning-integration.spec.ts","../../src/desktop-office/resource-lifecycle.js","withResourceLifecycle"],
 ["r7-tests",diagnosticsId,"tests/r7-desktop/cf-four-host-release.spec.ts","../../src/desktop-office/resource-lifecycle.js","withResourceLifecycle"],
 ["r7-tests",diagnosticsId,"tests/r7-desktop/cf-profile-recovery.spec.ts","../../src/desktop-office/resource-lifecycle.js","withResourceLifecycle"],
 ["runner-scripts","presentation","scripts/prepare-owned-host-qualification.ts","../src/presentation/blank-presentation.js","createBlankPresentation"]
] as const;
for(const [from,to,file,dependency,called]of newRelations){const source=await readCodemapSource(file, root);if(!hasCodemapImport(source,dependency)||!new RegExp('\\b'+called+'\\s*\\(').test(source))throw Error('Unverified host/fast import/call '+file+':'+called);let edge=model.edges.find(e=>e.from===from&&e.to===to&&e.type==='calls');if(!edge){edge={from,to,type:'calls',evidence:[]};model.edges.push(edge);}addEvidence(edge.evidence,file,dependency);addEvidence(edge.evidence,file,called+'(');}
}

async function updateArchitectureAndOwnedFlows(context: CodemapContext): Promise<void> {
  const { model, updateNode } = context;
const fastFlow={trigger:"Fast headless CLI: три async child groups",steps:["runner-scripts","config"],outcome:"runFastRegression → default spawnFastChild → Node spawn; close/allSettled, UUID outputs, SKIP не product PASS"};
await updateNode("config", async node => {
  for (const symbol of ["runArchitectureSuite", "classifyInventory", "selectArchitectureNodes", "resolveScenarioSources", "installFrameworkIsolation"]) add(node.entrypoints, symbol);
  for (const name of ["async-test-architecture", "async-framework-isolation", "async-scenario-source", "async-architecture-runner", "async-test-layout-migration"]) add(node.tests, `tests/unit/${name}.spec.ts`);
  add(node.constraints, "Независимые оси реестра; неизменяемый baseline ID; framework изолирован; native требует явного opt-in");
  addEvidence(node.evidence, "src/config/architecture-runner.ts", "assertArchitectureBaseline");
  addEvidence(node.evidence, "src/config/framework-isolation.ts", "FRAMEWORK_ISOLATION");
});
await updateNode("codemap-generator", async node => {
  add(node.tests, "tests/unit/async-codemap-migration.spec.ts");
  addEvidence(node.evidence, "scripts/generate-codemap.ts", "readCodemapSource");
  add(node.constraints, "Legacy evidence проверяет физическое тело и реальные import targets; одного compat wrapper недостаточно");
});
const architectureFlow = {trigger:"Классифицированный регресс: collect → identity audit → exact selection", steps:["runner-scripts","config"], outcome:"Framework/product и Windows/macOS независимы; UUID evidence; missing/skip/expected failure не PASS; native lifecycle/locks сохраняются"};
const architectureIndex=model.flows.findIndex(flow=>flow.trigger===architectureFlow.trigger);if(architectureIndex<0)model.flows.push(architectureFlow);else model.flows[architectureIndex]=architectureFlow;
const fastFlowIndex=model.flows.findIndex(flow=>flow.trigger===fastFlow.trigger);if(fastFlowIndex<0)model.flows.push(fastFlow);else model.flows[fastFlowIndex]=fastFlow;
for(const file of ["tests/unit/owned-windows-host.spec.ts","tests/unit/sky-owned-host-ui.spec.ts","tests/unit/resource-lifecycle.spec.ts"])await updateNode(diagnosticsId,async node=>{add(node.tests,file);addEvidence(node.evidence,file,"import");});
await updateNode(diagnosticsId,async node=>{add(node.entrypoints,"runOwnedWindowsHost");add(node.entrypoints,"qualifyWindowsShutdownMatrix");add(node.constraints,"Owned Windows host: family lease, PID/exe/start/HWND, Sky AltF4, await exit; borrowed и unknown не закрываются; cleanup failure quarantine");addEvidence(node.evidence,"src/desktop-office/owned-windows-host.ts","acquireWindowsHostLease");addEvidence(node.evidence,"src/scenarios/windows-owned-host-qualification.ts","Promise.allSettled");});
await updateNode("runner-scripts",async node=>{add(node.entrypoints,"npx tsx scripts/run-owned-windows-host.ts config.json sky-bridge.ts scenario.ts");addEvidence(node.evidence,"scripts/run-owned-windows-host.ts","runOwnedWindowsHost");});
const ownedFlow={trigger:"Owned Windows native runtime: success/body-error четырёх hosts",steps:["runner-scripts",diagnosticsId],outcome:"Общий lifecycle и Sky callback DYNAMIC_RUNTIME; real shutdown scope отдельно от продуктового release verdict"};
const ownedFlowIndex=model.flows.findIndex(flow=>flow.trigger===ownedFlow.trigger);if(ownedFlowIndex<0)model.flows.push(ownedFlow);else model.flows[ownedFlowIndex]=ownedFlow;
}

async function mergeCfModuleGroups(context: CodemapContext): Promise<void> {
  const { model } = context;
for (const [sourceId, targetId] of Object.entries(cfGroups)) {
  const source = model.nodes.find(node => node.id === sourceId);
  const target = model.nodes.find(node => node.id === targetId);
  if (!source || !target) throw new Error(`CF_CODEMAP_GROUP_MISSING:${sourceId}`);
  for (const field of ["entrypoints", "tests", "constraints"] as const)
    for (const value of source[field]) add(target[field], value);
  for (const evidence of source.evidence) addEvidence(target.evidence, evidence.path, evidence.symbol);
}
}

async function mergeCfRelationGroups(context: CodemapContext): Promise<void> {
  const { model } = context;
model.nodes = model.nodes.filter(node => !cfGroups[node.id]);
for (const edge of model.edges) {
  edge.from = cfGroups[edge.from] ?? edge.from;
  edge.to = cfGroups[edge.to] ?? edge.to;
}
const groupedEdges = new Map<string, EdgeModel>();
for (const edge of model.edges) {
  const key = `${edge.from}:${edge.type}:${edge.to}`;
  const previous = groupedEdges.get(key);
  if (!previous) groupedEdges.set(key, {...edge, evidence:[...edge.evidence]});
  else for (const evidence of edge.evidence) addEvidence(previous.evidence, evidence.path, evidence.symbol);
}
model.edges = [...groupedEdges.values()];
}

async function updateGroupedFlowsAndLocks(context: CodemapContext): Promise<void> {
  const { model, updateNode } = context;
for (const flow of model.flows) flow.steps = flow.steps.map(step => cfGroups[step] ?? step)
  .filter((step, index, all) => index === 0 || step !== all[index - 1]);
// Payload/source binding — отдельная shared trust boundary, а не часть host runtime.
if (model.nodes.length > 21) throw new Error("CODEMAP_PRIMARY_NODE_LIMIT");
await updateNode("r7-runtime", async node => {
  add(node.constraints, "Захват и release lock асинхронны; token и mutation guard защищают публикацию/stale recovery");
  add(node.tests, "tests/unit/r7/run-lock-callers.spec.ts");
});

}

async function updateParityPortabilityModule(context: CodemapContext): Promise<void> {
  const { model, root, updateNode } = context;
  const portabilityModule = "src/config/platform-portability.ts";
  const source = await readCodemapSource(portabilityModule, root);
  if (!hasCodemapImport(source, "../r7/macos/windows-candidate-source.js")) {
    throw new Error("Импорт трансформа Windows→macOS в модуле переносимости не подтверждён");
  }
  await updateNode("config", async node => {
    for (const symbol of ["parseCapabilityRegistry", "analyzeScenarioSource", "applyPlatformBinding", "assessPortability", "decideApplicability"]) {
      add(node.entrypoints, symbol);
    }
    for (const test of ["tests/unit/async-platform-parity.spec.ts", "tests/unit/async-platform-parity-freshness.spec.ts", "tests/unit/async-platform-parity-digest.spec.ts"]) {
      add(node.tests, test);
    }
    addEvidence(node.evidence, portabilityModule, "../r7/macos/windows-candidate-source.js");
  });
  if (!model.edges.some(edge => edge.from === "config" && edge.to === "r7-macos-runtime")) {
    model.edges.push({
      from: "config", to: "r7-macos-runtime", type: "calls",
      evidence: [{ path: portabilityModule, symbol: "../r7/macos/windows-candidate-source.js" }]
    });
  }
}

async function validateSourceEvidence(context: CodemapContext): Promise<void> {
  const { model, root } = context;
for (const item of [...model.nodes, ...model.edges]) {
  for (const evidence of item.evidence) {
    const source = await readCodemapSource(evidence.path, root);
    if (!source.includes(evidence.symbol) && evidenceUpdates[evidence.path]) {
      evidence.symbol = evidenceUpdates[evidence.path]!;
    }
    if (!source.includes(evidence.symbol)) {
      throw new Error(`Устаревшее подтверждение карты: ${evidence.path}: ${evidence.symbol}`);
    }
  }
  const seen = new Set<string>();
  item.evidence = item.evidence.filter(evidence => {
    const key = `${evidence.path}\0${evidence.symbol}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
}

function validatePrimaryTopology(model: CodeMap, root: string): void {
const ids = new Set(model.nodes.map(node => node.id));
if (ids.size !== model.nodes.length) throw new Error("Повторяющиеся узлы карты");
for (const node of model.nodes) {
  if (!existsSync(path.join(root, node.path))) throw new Error(`Не найден путь узла: ${node.path}`);
}
for (const edge of model.edges) {
  if (!ids.has(edge.from) || !ids.has(edge.to)) throw new Error(`Ребро ссылается на отсутствующий узел: ${edge.from} → ${edge.to}`);
}
for (const flow of model.flows) {
  for (const step of flow.steps) if (!ids.has(step)) throw new Error(`Поток ${flow.trigger} ссылается на отсутствующий узел: ${step}`);
}
}

async function validateDocumentGraph(context: CodemapContext, graph: MarkdownGraph): Promise<void> {
  const { root } = context;
  if (graph.unresolved.length || graph.summary.isolated_markdown.length) {
  throw new Error(`Граф документов неполон: ${graph.unresolved.length} неразрешённых ссылок, ${graph.summary.isolated_markdown.length} изолированных документов`);
}
for (const edge of graph.edges) {
  for (const item of edge.evidence) {
    const line = (await readCodemapSource(item.path, root)).split(/\r?\n/)[item.line - 1];
    if (!line?.includes(item.text)) throw new Error(`Устаревшая ссылка ${item.path}:${item.line}`);
  }
}
}

async function validateMapTopology(context: CodemapContext, graph: MarkdownGraph): Promise<void> {
  validatePrimaryTopology(context.model, context.root);
  await validateDocumentGraph(context, graph);
}

async function writeModelAndHtml(context: CodemapContext): Promise<void> {
  const { model, jsonPath, htmlPath, generatedAt, commit } = context;
const serialized = `${JSON.stringify(model, null, 2)}\n`;
await writeFile(jsonPath, serialized, "utf8");
const html = await readFile(htmlPath, "utf8");
const compactModel = escapeHtmlJson(JSON.stringify(model));
const nextHtml = html
  .replace(
    /<div class="meta">[\s\S]*?<\/div>/,
    `<div class="meta">Сгенерировано ${generatedAt} · commit ${commit} · working tree dirty</div>`
  )
  .replace(
    /<script>const model=[\s\S]*?;const nodes=/,
    `<script>const model=${compactModel};const nodes=`
  );
if (nextHtml === html) throw new Error("codemap-data в HTML не найден");
await writeFile(htmlPath, nextHtml, "utf8");
}

async function writeSnapshotLock(context: CodemapContext): Promise<void> {
  const { model, tracked, lockPath, generatedAt, commit, git } = context;
const previousLock = JSON.parse(await readFile(lockPath, "utf8")) as {
  scanned_scope: string[];
  excluded_directories: string[];
  module_fingerprints: Record<string, string>;
};
if (!previousLock.scanned_scope.includes("python")) previousLock.scanned_scope.push("python");
previousLock.module_fingerprints.python ??= "";
for (const scope of ["framework-tests", "product-tests", "shared-tests"]) {
  if (!previousLock.scanned_scope.includes(scope)) previousLock.scanned_scope.push(scope);
  previousLock.module_fingerprints[scope] ??= "";
}
const moduleFingerprints = Object.fromEntries(await Promise.all(
  Object.keys(previousLock.module_fingerprints).sort().map(async module => [module, await fingerprintModule(context.root, module, tracked)] as const)
));
const staleModules = Object.keys(moduleFingerprints).filter(module =>
  previousLock.module_fingerprints[module] !== moduleFingerprints[module]
);
console.log(`Изменённые модули до генерации: ${staleModules.length ? staleModules.join(", ") : "нет"}`);
// Собственные три output-файла генератора не делают исходный snapshot dirty.
// Иначе codemap.lock всегда сообщал бы working_tree_dirty=true сразу после
// записи codemap.html/json, даже если до генерации репозиторий был чистым.
const dirty = git(["status", "--porcelain"])
  .split(/\r?\n/)
  .filter(Boolean)
  .some(line => !line.slice(3).replaceAll('"', "").startsWith("docs/codemap/"));
const lock = {
  commit,
  working_tree_dirty: dirty,
  generation_time: generatedAt,
  generated_at: generatedAt,
  scanned_scope: previousLock.scanned_scope,
  excluded_directories: previousLock.excluded_directories,
  fingerprint_algorithm: "sha256(sorted git tracked path + NUL + sha256(current content), joined by LF)",
  module_fingerprints: moduleFingerprints
};
await writeFile(lockPath, `${JSON.stringify(lock, null, 2)}\n`, "utf8");
console.log(`codemap: ${model.nodes.length} nodes, ${model.edges.length} edges, ${model.flows.length} flows`);
}

async function updateNode(model: CodeMap, id: string, update: (node: NodeModel) => void | Promise<void>): Promise<void> {
  const node = model.nodes.find(item => item.id === id);
  if (!node) throw new Error(`codemap node ${id} не найден`);
  await update(node);
}

function add(values: string[], value: string): void {
  if (!values.includes(value)) values.push(value);
}

function addEvidence(values: Evidence[], evidencePath: string, symbol: string): void {
  if (!values.some(value => value.path === evidencePath && value.symbol === symbol)) {
    values.push({ path: evidencePath, symbol });
  }
}

async function fingerprintModule(root: string, module: string, files: string[]): Promise<string> {
  const entries = await Promise.all(files
    .filter(file => file === module || file.startsWith(`${module}/`))
    .sort()
    .map(async file => `${file}\0${sha256(await readFile(path.join(root, file)))}`));
  return sha256(Buffer.from(entries.join("\n"), "utf8"));
}

function sha256(content: Buffer): string {
  return createHash("sha256").update(content).digest("hex");
}

function gitForRoot(root: string, args: string[]): string {
  return execFileSync("git", [
    "-c", `safe.directory=${root.replaceAll("\\", "/")}`,
    ...args
  ], { cwd: root, encoding: "utf8" });
}

function escapeHtmlJson(value: string): string {
  return value.replaceAll("<", "\\u003c").replaceAll(">", "\\u003e");
}

/** Последовательные стадии: enrichment → evidence/topology gates → согласованная тройка. */
export async function generateCodeMap(): Promise<void> {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const docs = path.join(root, "docs", "codemap"), jsonPath = path.join(docs, "codemap.json");
  const htmlPath = path.join(docs, "codemap.html"), lockPath = path.join(docs, "codemap.lock");
  const git = (args: string[]) => gitForRoot(root, args);
  const generatedAt = new Date().toISOString(), commit = git(["rev-parse", "HEAD"]).trim();
  const model = JSON.parse(await readFile(jsonPath, "utf8")) as CodeMap;
  delete (model as CodeMap & { document_graph?: unknown }).document_graph;
  const tracked = git(["ls-files", "--cached", "--others", "--exclude-standard"]).split(/\r?\n/).filter(Boolean).filter(file => !["docs/codemap/codemap.html", "docs/codemap/codemap.json", "docs/codemap/codemap.lock"].includes(file));
  model.generated_at = generatedAt; model.generated_from_commit = commit;
  const context: CodemapContext = { root, model, tracked, jsonPath, htmlPath, lockPath, generatedAt, commit, git, updateNode: (id, update) => updateNode(model, id, update) };
  await normalizeLegacyEvidence(context);
  await updateMacScenarioModule(context);
  await updateAsyncArchiveModules(context);
  await updateMacWorkspaceModules(context);
  await updateMacPhysicalEvidence(context);
  await ensureGeneratorModules(context);
  await ensureMacRuntimeModules(context);
  await ensurePayloadIdentityModule(context);
  await ensureReverseEngineeringResearchModule(context);
  await updateMacNativeScenarios(context);
  await updateMacCandidateResearch(context);
  await updateMacCandidateSuites(context);
  await updateSharedAlgorithmModules(context);
  await updateWindowsReleaseSuites(context);
  await updateInvalidLicenseRelations(context);
  await updateReleaseFlows(context);
  await updateMicrosoftIntegration(context);
  await updateMicrosoftCfBatch(context);
  await updatePortableCfModules(context);
  await updateWarningAndHintModules(context);
  await updateAsyncRuntimeRelations(context);
  await updateArchitectureAndOwnedFlows(context);
  await mergeCfModuleGroups(context);
  await mergeCfRelationGroups(context);
  await updateGroupedFlowsAndLocks(context);
  await updateParityPortabilityModule(context);
  await updateNode(model, "runner-scripts", node => {
    add(node.entrypoints, "node --import tsx scripts/qa/task-phase.ts status --state state.json");
    add(node.tests, "tests/unit/qa-task-phase.spec.ts");
    addEvidence(node.evidence, "scripts/qa/task-phase.ts", "main");
    addEvidence(node.evidence, "src/qa/task-phases.ts", "summarizePlatforms");
    addEvidence(node.evidence, "src/qa/task-phases.ts", "gatePhase");
  });
  await updateNode(model, "runner-scripts", node => {
    add(node.entrypoints, "npm run test:core:headless");
    add(node.tests, "tests/source-core/release-delta.spec.ts");
    addEvidence(node.evidence, "scripts/run-core-headless.ts", "runSubprocess");
    addEvidence(node.evidence, "src/research/core-headless/source-runtime.ts", "loadCoreSource");
  });
  await validateSourceEvidence(context);
  const documentGraph = buildMarkdownGraph(root, tracked);
  await validateMapTopology(context, documentGraph);
  await writeModelAndHtml(context);
  await writeSnapshotLock(context);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await generateCodeMap();
