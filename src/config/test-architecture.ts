import { readFile } from "node:fs/promises";
import path from "node:path";

export type ArchitectureSuite = "framework" | "product";
export type ArchitectureLayer = "static-contract" | "unit" | "component-integration" | "ui" | "e2e";
export type ArchitecturePlatform = "windows" | "macos";
export type ArchitectureHost = "none" | "editor" | "r7-presentations" | "r7-spreadsheets" | "powerpoint" | "excel";
export type ArchitectureLifecycle = "accepted_regression" | "release_delta" | "known_issues" | "quarantine";
export type ArchitectureEvidence = "synthetic" | "source-static" | "source-execution" | "editor-bundle" | "installed-payload" | "native";
export interface ArchitectureAxes {
  suite: ArchitectureSuite; layer: ArchitectureLayer; platforms: ArchitecturePlatform[];
  hosts: ArchitectureHost[]; component: string | null; lifecycle: ArchitectureLifecycle;
  evidence: ArchitectureEvidence; reason: string;
  issue?: string; owner?: string; fixBy?: string; flakyEvidence?: string; strictExpectedFailure?: boolean;
}
export interface FileRule extends ArchitectureAxes { file: string; physicalFile?: string; overrides?: Array<Partial<ArchitectureAxes> & { title: string; reason: string; physicalFile?: string }>; }
export interface ArchitectureNode extends ArchitectureAxes { id: string; project: string; legacyFile: string; file: string; title: string; titlePath: string[]; }
export interface ArchitectureSelection { suite: ArchitectureSuite; layer?: ArchitectureLayer; platform?: ArchitecturePlatform | "shared" | "all"; host?: ArchitectureHost; component?: string; lifecycle?: ArchitectureLifecycle; native?: boolean; }
const suites = ["framework", "product"];
const layers = ["static-contract", "unit", "component-integration", "ui", "e2e"];
const platforms = ["windows", "macos"];
const hosts = ["none", "editor", "r7-presentations", "r7-spreadsheets", "powerpoint", "excel"];
const lifecycles = ["accepted_regression", "release_delta", "known_issues", "quarantine"];
const evidences = ["synthetic", "source-static", "source-execution", "editor-bundle", "installed-payload", "native"];
const axisKeys = ["suite", "layer", "platforms", "hosts", "component", "lifecycle", "evidence", "reason", "issue", "owner", "fixBy", "flakyEvidence", "strictExpectedFailure"];
function knownKeys(value: object, allowed: string[]): void {
  for (const key of Object.keys(value)) if (!allowed.includes(key)) throw new Error(`Неизвестное поле: ${key}`);
}
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Ожидался объект архитектуры");
  return value as Record<string, unknown>;
}
function member(value: unknown, allowed: readonly string[], name: string): void {
  if (typeof value !== "string" || !allowed.includes(value)) throw new Error(`Неизвестное ${name}: ${String(value)}`);
}
function validateAxes(value: ArchitectureAxes): void {
  member(value.suite, suites, "suite"); member(value.layer, layers, "layer"); member(value.lifecycle, lifecycles, "lifecycle"); member(value.evidence, evidences, "evidence");
  for (const [values, allowed, name] of [[value.platforms, platforms, "platforms"], [value.hosts, hosts, "hosts"]] as const) {
    if (!Array.isArray(values) || !values.length || new Set(values).size !== values.length) throw new Error(`Некорректный ${name}`);
    for (const item of values) member(item, allowed, name);
  }
  if (value.hosts.includes("none") && value.hosts.length !== 1) throw new Error("none несовместим с host");
  if (value.component !== null && (typeof value.component !== "string" || !value.component.trim())) throw new Error("Некорректный component");
  if (value.suite === "product" && value.component === null) throw new Error("Product требует component");
  if (typeof value.reason !== "string" || !value.reason.trim()) throw new Error("Отсутствует reason");
  for (const key of ["issue", "owner", "fixBy", "flakyEvidence"] as const) {
    if (value[key] !== undefined && (typeof value[key] !== "string" || !value[key]!.trim())) throw new Error(`Некорректный ${key}`);
  }
  if (value.strictExpectedFailure !== undefined && typeof value.strictExpectedFailure !== "boolean") throw new Error("Некорректный strictExpectedFailure");
  if (value.lifecycle === "known_issues" && (!value.issue || value.strictExpectedFailure !== true)) throw new Error("known_issues требует issue и strictExpectedFailure:true");
  if (value.lifecycle === "quarantine" && (!value.issue || !value.owner || !value.flakyEvidence || !/^\d{4}-\d{2}-\d{2}$/.test(value.fixBy ?? "") || Number.isNaN(Date.parse(value.fixBy!)))) throw new Error("quarantine требует issue/owner/flakyEvidence/fixBy");
}
function normalize(value: string): string {
  const file = value.replaceAll("\\", "/").replace(/^\.\//, "");
  if (file.startsWith("/") || /^[a-z]:/i.test(file) || file.split("/").includes("..")) throw new Error(`Небезопасный file: ${value}`);
  return file;
}
function validateRules(rules: FileRule[]): Map<string, FileRule> {
  const map = new Map<string, FileRule>(); const physicalFiles = new Set<string>();
  for (const rule of rules) {
    knownKeys(rule, [...axisKeys, "file", "physicalFile", "overrides"]);
    const file = normalize(rule.file); validateAxes(rule);
    if (map.has(file)) throw new Error(`Duplicate rule: ${file}`);
    const rulePhysicalFiles = new Set([rule.physicalFile, ...(rule.overrides ?? []).map(item => item.physicalFile)].filter((file): file is string => file !== undefined));
    for (const value of rulePhysicalFiles) {
      const physical = normalize(value);
      if (!/^(framework-tests|product-tests|shared-tests)\//.test(physical) || physicalFiles.has(physical)) throw new Error("Некорректный/duplicate physicalFile");
      physicalFiles.add(physical);
    }
    const titles = new Set<string>();
    for (const override of rule.overrides ?? []) {
      knownKeys(override, [...axisKeys, "title", "physicalFile"]);
      if (!override.title || titles.has(override.title)) throw new Error(`Duplicate/empty override: ${file}`);
      titles.add(override.title); validateAxes({ ...rule, ...override });
    }
    map.set(file, rule);
  }
  return map;
}
export async function loadArchitectureRules(root: string): Promise<FileRule[]> {
  const names = ["unit", "native", "other"];
  const groups = await Promise.all(names.map(async name => {
    const data = object(JSON.parse(await readFile(path.join(root, "configs", `test-architecture-${name}.json`), "utf8")));
    if (data.version !== 1 || !Array.isArray(data.files)) throw new Error(`Неверный registry: ${name}`);
    return data.files.filter(raw => object(raw).runner !== "python") as FileRule[];
  }));
  const rules = groups.flat(); validateRules(rules); return rules;
}
export function classifyInventory(report: unknown, rules: FileRule[], baseline?: Array<{ id: string; legacyFile: string }>): ArchitectureNode[] {
  const data = object(report); if (!Array.isArray(data.suites)) throw new Error("Отсутствует suites inventory");
  if (Array.isArray(data.errors) && data.errors.length) throw new Error("Ошибки collection inventory");
  const ruleMap = validateRules(rules); const baselineMap = new Map<string, string>();
  for (const node of baseline ?? []) {
    if (baselineMap.has(node.id)) throw new Error(`Duplicate baseline ID: ${node.id}`);
    baselineMap.set(node.id, normalize(node.legacyFile));
  }
  const result: ArchitectureNode[] = []; const ids = new Set<string>(); const usedOverrides = new Set<string>();
  const rootDir = typeof object(data.config ?? {}).rootDir === "string" ? String(object(data.config ?? {}).rootDir).replaceAll("\\", "/") : "";
  const visit = (raw: unknown, titles: string[]): void => {
    const suite = object(raw); const isFileSuite = suite.line === 0 || (typeof suite.title === "string" && /\.spec\.[cm]?[jt]s$/.test(suite.title));
    const nested = !isFileSuite && typeof suite.title === "string" && suite.title ? [...titles, suite.title] : titles;
    for (const rawSpec of Array.isArray(suite.specs) ? suite.specs : []) {
      const spec = object(rawSpec);
      if (typeof spec.id !== "string" || !spec.id || typeof spec.title !== "string" || typeof spec.file !== "string") throw new Error("Неполный spec inventory");
      const rawFile = spec.file.replaceAll("\\", "/");
      const file = normalize(!/^(tests|framework-tests|product-tests|shared-tests)\//.test(rawFile) && /(?:^|\/)tests\/?$/.test(rootDir) ? path.posix.normalize(`tests/${rawFile}`) : rawFile);
      const legacyFile = baselineMap.get(spec.id) ?? rules.find(rule => rule.physicalFile === file || rule.overrides?.some(item => item.physicalFile === file))?.file ?? file; const rule = ruleMap.get(legacyFile);
      if (!rule) throw new Error(`Missing classification: ${legacyFile}`);
      const override = rule.overrides?.find(item => item.title === spec.title);
      const physicalFile = override?.physicalFile ?? rule.physicalFile;
      if (physicalFile !== undefined && physicalFile !== file) throw new Error(`Physical mapping mismatch: ${legacyFile}`);
      if (override) usedOverrides.add(`${legacyFile}\0${override.title}`);
      const { file: ignoredFile, physicalFile: ignoredPhysical, overrides: ignoredOverrides, ...axes } = rule;
      const { title: ignoredTitle, physicalFile: ignoredOverridePhysical, ...overrideAxes } = override ?? {};
      void ignoredFile; void ignoredPhysical; void ignoredOverrides; void ignoredTitle; void ignoredOverridePhysical;
      const resolved = { ...axes, ...overrideAxes }; validateAxes(resolved);
      if (!Array.isArray(spec.tests) || !spec.tests.length) throw new Error(`Нет projects: ${spec.id}`);
      for (const rawTest of spec.tests) {
        const item = object(rawTest); const project = item.projectName ?? item.projectId;
        if (typeof project !== "string" || !project) throw new Error(`Нет project: ${spec.id}`);
        if (ids.has(spec.id)) throw new Error(`Duplicate ID: ${spec.id}`);
        ids.add(spec.id);
        result.push({ ...resolved, id: spec.id, project, legacyFile, file, title: spec.title, titlePath: [...nested, spec.title] });
      }
    }
    for (const child of Array.isArray(suite.suites) ? suite.suites : []) visit(child, nested);
  };
  for (const suite of data.suites) visit(suite, []);
  for (const rule of rules) for (const override of rule.overrides ?? []) {
    if (!usedOverrides.has(`${normalize(rule.file)}\0${override.title}`)) throw new Error(`Unmatched override: ${rule.file}::${override.title}`);
  }
  if (!result.length) throw new Error("Пустой inventory");
  return result;
}
export function selectArchitectureNodes(nodes: ArchitectureNode[], selection: ArchitectureSelection): ArchitectureNode[] {
  knownKeys(selection, ["suite", "layer", "platform", "host", "component", "lifecycle", "native"]);
  member(selection.suite, suites, "suite");
  if (selection.layer !== undefined) member(selection.layer, layers, "layer");
  if (selection.platform !== undefined) member(selection.platform, [...platforms, "shared", "all"], "platform");
  if (selection.host !== undefined) member(selection.host, hosts, "host");
  if (selection.lifecycle !== undefined) member(selection.lifecycle, lifecycles, "lifecycle");
  if (selection.native !== undefined && typeof selection.native !== "boolean") throw new Error("Некорректный native");
  if (selection.component !== undefined && (typeof selection.component !== "string" || !selection.component.trim())) throw new Error("Некорректный component selector");
  if (selection.host && !["none", "editor"].includes(selection.host) && !selection.native) throw new Error("Native host требует native:true");
  const selected = nodes.filter(node => {
    if (node.suite !== selection.suite) return false;
    if (selection.layer && node.layer !== selection.layer) return false;
    if (selection.platform === "shared" && !platforms.every(platform => node.platforms.includes(platform as ArchitecturePlatform))) return false;
    if (selection.platform && !["shared", "all"].includes(selection.platform) && !node.platforms.includes(selection.platform as ArchitecturePlatform)) return false;
    if (selection.host && !node.hosts.includes(selection.host)) return false;
    if (selection.component && node.component !== selection.component) return false;
    if (selection.lifecycle && node.lifecycle !== selection.lifecycle) return false;
    if (!selection.native && ["native", "installed-payload"].includes(node.evidence)) return false;
    if (selection.suite === "framework" && !selection.native && (!node.hosts.includes("none") || !["synthetic", "source-static"].includes(node.evidence))) return false;
    return true;
  });
  if (!selected.length) throw new Error("Пустая architecture selection");
  return selected;
}
