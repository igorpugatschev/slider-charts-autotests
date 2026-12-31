import { randomUUID } from "node:crypto";
import {USER_CHART_TYPE_CATALOG} from '../scenarios/charts/chart-type-catalog.js';
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { runSubprocess, type SubprocessOptions } from "./async-subprocess.js";
import { frameworkEnvironment } from "./framework-isolation.js";
import { classifyInventory, loadArchitectureRules, selectArchitectureNodes, type ArchitectureNode, type ArchitectureSelection } from "./test-architecture.js";

export type ArchitectureChild = { code: number | null; signal: string | null; log: string; truncated?: boolean };
export type ArchitectureSpawn = (command: string, args: readonly string[], options: SubprocessOptions) => Promise<ArchitectureChild>;
interface ChartVariant {type:string;ids:string[]}
export interface ArchitectureRunOptions { root: string; artifactRoot?: string; selection?: ArchitectureSelection; collectOnly?: boolean; workers?: number; env?: NodeJS.ProcessEnv; nodeIds?: readonly string[]; chartVariant?:ChartVariant }
export interface ArchitectureRunResult { runRoot: string; status: "PASS" | "FAIL" | "COLLECT_ONLY" | "RUN_ERROR"; exitCode: number; selected: number; ids: string[]; error?: string; durationMs: number; platform: NodeJS.Platform; nodeVersion: string; }
export function defaultArchitecturePlatform(platform: NodeJS.Platform = process.platform): "windows" | "macos" | "shared" { return platform === "win32" ? "windows" : platform === "darwin" ? "macos" : "shared"; }
function record(value: unknown): Record<string, unknown> { if (!value || typeof value !== "object" || Array.isArray(value)) throw Error("Неверный JSON отчёт"); return value as Record<string, unknown>; }
async function json(file: string): Promise<unknown> { return JSON.parse(await readFile(file, "utf8")) as unknown; }
function validateSelection(selection: ArchitectureSelection): void {
  try { selectArchitectureNodes([], selection); }
  catch (error) { if (!(error instanceof Error) || error.message !== "Пустая architecture selection") throw error; }
}
export function assertArchitectureBaseline(nodes: ArchitectureNode[], baseline: ArchitectureNode[]): void {
  const byId = new Map(nodes.map(node => [node.id, node])); const ids = new Set<string>();
  for (const expected of baseline) {
    if (ids.has(expected.id)) throw Error(`Duplicate baseline ID: ${expected.id}`); ids.add(expected.id);
    const actual = byId.get(expected.id);
    if (!actual || actual.project !== expected.project || actual.title !== expected.title || JSON.stringify(actual.titlePath) !== JSON.stringify(expected.titlePath)) throw Error(`Baseline identity mismatch: ${expected.id}`);
  }
}
export function architectureTestList(nodes: ArchitectureNode[], marker: string = randomUUID()): string {
  const lines: string[] = []; const entries = new Set<string>();
  for (const node of nodes) {
    if ([node.project, node.file, node.legacyFile, ...node.titlePath].some(value => /[\r\n›]/.test(value)) || node.project.includes("]") || /[\r\n›]/.test(marker)) throw Error("Небезопасный test-list selector");
    if (node.file !== node.legacyFile) {
      const entry = `[${node.project}] › ${path.posix.relative("tests", node.legacyFile)} › __ARCHITECTURE_LOAD_ONLY_${marker}__`;
      if (!entries.has(entry)) { lines.push(entry); entries.add(entry); }
    }
    lines.push(`[${node.project}] › ${path.posix.relative("tests", node.file)} › ${node.titlePath.join(" › ")}`);
  }
  return lines.join("\n") + "\n";
}
function assertSpecPassed(spec: Record<string, unknown>, identity: ArchitectureNode): void {
  if (!Array.isArray(spec.tests) || spec.tests.length !== 1) throw Error("Неверное число project results");
  const item = record(spec.tests[0]);
  if (spec.title !== identity.title || (item.projectName ?? item.projectId) !== identity.project ||
      item.expectedStatus !== "passed" || item.status !== "expected" || !Array.isArray(item.results) ||
      !item.results.length || item.results.some(result => record(result).status !== "passed"))
    throw Error(`Non-PASS execution: ${spec.id}`);
}
function executionPassed(report: unknown, selected: ArchitectureNode[]): void {
  const data = record(report); if (!Array.isArray(data.suites) || !Array.isArray(data.errors) || data.errors.length) throw Error("Ошибки/неполный execution report");
  const expected = new Map(selected.map(node => [node.id, node]));
  const visit = (raw: unknown): void => {
    const suite = record(raw);
    for (const rawSpec of Array.isArray(suite.specs) ? suite.specs : []) {
      const spec = record(rawSpec);
      const identity = typeof spec.id === "string" && expected.get(spec.id);
      if (!identity) throw Error(`Unexpected/duplicate execution ID: ${String(spec.id)}`);
      assertSpecPassed(spec, identity);
      expected.delete(identity.id);
    }
    for (const child of Array.isArray(suite.suites) ? suite.suites : []) visit(child);
  };
  for (const suite of data.suites) visit(suite);
  if (expected.size) throw Error("Missing selected execution IDs");
  checkStats(data, selected.length);
}
function checkStats(data: Record<string, unknown>, count: number): void {
  const stats = record(data.stats);
  if (stats.expected !== count || stats.unexpected !== 0 || stats.flaky !== 0 || stats.skipped !== 0) throw Error("Non-PASS execution stats");
}
function suiteSettings(options: ArchitectureRunOptions) {
  const selection: ArchitectureSelection = { platform: defaultArchitecturePlatform(), ...(options.selection ?? { suite: "framework" }) }; const workers = options.workers ?? (selection.native ? 1 : 2);
  validateSelection(selection);
  if (!Number.isSafeInteger(workers) || workers < 1 || workers > 8 || selection.native && workers !== 1) throw Error("workers: 1..8, native требует 1");
  return { selection, workers };
}
function renamedIds(nodes:ArchitectureNode[],baseline:ArchitectureNode[],rename:(n:ArchitectureNode)=>string) {
  const ids=new Map<string,string>();
  const adjusted=baseline.map(node=>{
    if(node.project!=='r7-desktop') return node;
    const title=rename(node);
    if(title===node.title) return node;
    const matches=nodes.filter(n=>n.project===node.project && n.legacyFile===node.legacyFile && n.title===title);
    if(matches.length!==1) throw Error(`Нет однозначного варианта: ${node.id} → ${title}`);
    const id=matches[0]!.id;
    ids.set(node.id,id);
    return {...node,id,title,titlePath:[...node.titlePath.slice(0,-1),title]};
  });
  assertArchitectureBaseline(nodes,adjusted);
  return ids;
}

export function enterpriseIds(nodes:ArchitectureNode[],baseline:ArchitectureNode[]) {
  return renamedIds(nodes,baseline,n=>/^tests\/r7-desktop\/(?:bar|percent)-visual-baseline\.spec\.ts$/.test(n.legacyFile)
    ? n.title.replace(' FREE ',' ENTERPRISE ') : n.title);
}

function variantTitle(change:ChartVariant) {
  const chart=USER_CHART_TYPE_CATALOG.find(c=>c.chartType===change.type);
  if(!chart) throw Error(`Нет типа: ${change.type}`);
  return (n:ArchitectureNode)=>change.ids.includes(n.id)
    ? n.title.replace(/^(?:Гистограмма с накоплением|100% гистограмма с накоплением):/,`${chart.displayName}:`)
    : n.title;
}

export function chartVariantIds(nodes:ArchitectureNode[],baseline:ArchitectureNode[],change:ChartVariant) {
  return renamedIds(nodes,baseline,variantTitle(change));
}

async function variantRules(root:string,baseline:ArchitectureNode[],change?:ChartVariant) {
  const rules=await loadArchitectureRules(root);
  if(!change) return rules;
  const title=variantTitle(change);
  for(const rule of rules) {
    for(const override of rule.overrides??[]) {
      const original=baseline.find(n=>n.legacyFile===rule.file && n.title===override.title);
      if(original) override.title=title(original);
    }
  }
  return rules;
}

async function collectedInventory(root: string, collectReport: string, options:ArchitectureRunOptions) {
  const document = record(await json(path.join(root, "configs/test-architecture-baseline.json")));
  if (document.version !== 1 || !Array.isArray(document.nodes)) throw Error("Неверный baseline registry");
  const baseline = document.nodes as ArchitectureNode[];
  const nodes = classifyInventory(await json(collectReport), await variantRules(root,baseline,options.chartVariant), baseline);
  if(options.nodeIds && options.selection?.suite==='product' && options.chartVariant){
    const ids=chartVariantIds(nodes,baseline,options.chartVariant);
    return {nodes,ids:options.nodeIds.map(id=>ids.get(id)??id)};
  }
  if(options.nodeIds && options.selection?.suite==='product' && options.env?.SLIDER_R7_ROLE==='ENTERPRISE'){
    const ids=enterpriseIds(nodes,baseline);
    return {nodes,ids:options.nodeIds.map(id=>ids.get(id)??id)};
  }
  assertArchitectureBaseline(nodes, baseline);
  return {nodes,ids:options.nodeIds};
}
function restrictNodes(nodes: ArchitectureNode[], ids?: readonly string[]) {
  if (!ids) return nodes;
  const allowed = new Set(ids);
  if (!ids.length || allowed.size !== ids.length) throw Error('Пустая выборка или повтор ID');
  const result = nodes.filter(node=>allowed.delete(node.id));
  if (allowed.size) throw Error(`Нет ID в профиле: ${[...allowed]}`);
  return result;
}
function checkChild(child: ArchitectureChild, stage: string) {
  if (child.code !== 0 || child.signal || child.truncated) throw Error(`${stage} child failed/truncated`);
}
export async function runArchitectureSuite(options: ArchitectureRunOptions, spawn: ArchitectureSpawn = runSubprocess): Promise<ArchitectureRunResult> {
  const start = performance.now(); const root = path.resolve(options.root);
  const { selection, workers } = suiteSettings(options);
  const runRoot = path.join(path.resolve(options.artifactRoot ?? path.join(root, "artifacts", "architecture-regression")), randomUUID());
  await mkdir(runRoot, { recursive: true }); let selected: ArchitectureNode[] = [];
  let result: ArchitectureRunResult;
  try {
    const sourceEnv = options.env ?? process.env;
    // Дочерние процессы разных прогонов не должны читать незавершённые модули друг друга.
    const env = {
      ...(selection.suite === "framework" ? { ...frameworkEnvironment(sourceEnv), CHARTS_FRAMEWORK_ISOLATED: "true", CHARTS_FRAMEWORK_ROOT: root } : sourceEnv),
      PWTEST_CACHE_DIR: path.join(runRoot, "transform-cache"),
    };
    const isolation = selection.suite === "framework" ? ["--import", pathToFileURL(path.join(root, "scripts/framework-isolation-preload.mjs")).href] : [];
    const cli = path.join(root, "node_modules/@playwright/test/cli.js");
    const collectReport = path.join(runRoot, "collection.json");
    const child = await spawn(process.execPath, [...isolation, cli, "test", "--list", "--reporter=json"], { cwd: root, env: { ...env, PLAYWRIGHT_JSON_OUTPUT_NAME: collectReport }, maxOutputBytes: 4 * 1024 * 1024 });
    await writeFile(path.join(runRoot, "collection.log"), child.log, { flag: "wx" });
    checkChild(child, "Collection");
    const {nodes,ids} = await collectedInventory(root, collectReport,options);
    selected = restrictNodes(selectArchitectureNodes(nodes, selection),ids);
    await writeFile(path.join(runRoot, "inventory.json"), JSON.stringify(nodes, null, 2) + "\n", { flag: "wx" });
    await writeFile(path.join(runRoot, "selection.json"), JSON.stringify({ selection, nodes: selected }, null, 2) + "\n", { flag: "wx" });
    if (options.collectOnly) result = { runRoot, status: "COLLECT_ONLY", exitCode: 0, selected: selected.length, ids: selected.map(node => node.id), durationMs: performance.now() - start, platform: process.platform, nodeVersion: process.version };
    else {
      const listFile = path.join(runRoot, "selected.test-list"); await writeFile(listFile, architectureTestList(selected), { flag: "wx" });
      const report = path.join(runRoot, "report.json");
      const execution = await spawn(process.execPath, [...isolation, cli, "test", `--test-list=${listFile}`, `--workers=${workers}`, "--reporter=line,json", `--output=${path.join(runRoot, "results")}`], { cwd: root, env: { ...env, PLAYWRIGHT_JSON_OUTPUT_NAME: report }, maxOutputBytes: 4 * 1024 * 1024, onOutput: output => { (output.stream === "stdout" ? process.stdout : process.stderr).write(output.text); } });
      await writeFile(path.join(runRoot, "execution.log"), execution.log, { flag: "wx" });
      checkChild(execution, "Execution");
      executionPassed(await json(report), selected);
      result = { runRoot, status: "PASS", exitCode: 0, selected: selected.length, ids: selected.map(node => node.id), durationMs: performance.now() - start, platform: process.platform, nodeVersion: process.version };
    }
  } catch (error) {
    result = { runRoot, status: selected.length ? "FAIL" : "RUN_ERROR", exitCode: 1, selected: selected.length, ids: selected.map(node => node.id), error: String(error), durationMs: performance.now() - start, platform: process.platform, nodeVersion: process.version };
  }
  await writeFile(path.join(runRoot, "summary.json"), JSON.stringify(result, null, 2) + "\n", { flag: "wx" });
  return result;
}
export function parseArchitectureArguments(args: string[]): Pick<ArchitectureRunOptions, "selection" | "collectOnly" | "workers"> {
  const selection: ArchitectureSelection = { suite: "framework", platform: defaultArchitecturePlatform() }; const result: Pick<ArchitectureRunOptions, "selection" | "collectOnly" | "workers"> = { selection };
  const seen = new Set<string>();
  for (let index = 0; index < args.length; index++) {
    const flag = args[index]!;
    if (seen.has(flag)) throw Error(`Duplicate flag: ${flag}`); seen.add(flag);
    if (flag === "--native") { selection.native = true; continue; }
    if (flag === "--collect-only") { result.collectOnly = true; continue; }
    if (!["--suite", "--layer", "--platform", "--host", "--component", "--lifecycle", "--workers"].includes(flag)) throw Error(`Unknown flag: ${flag}`);
    const value = args[++index]; if (!value || value.startsWith("--")) throw Error(`Missing value: ${flag}`);
    if (flag === "--workers") { if (!/^[1-8]$/.test(value)) throw Error("workers: 1..8"); result.workers = Number(value); }
    else Object.assign(selection, { [flag.slice(2)]: value });
  }
  validateSelection(selection);
  return result;
}
