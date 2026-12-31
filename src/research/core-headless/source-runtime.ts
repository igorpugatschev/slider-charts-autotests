import { createHash } from "node:crypto";
import { readFile, realpath } from "node:fs/promises";
import path from "node:path";
import { Script, createContext } from "node:vm";
import { mergeWith } from "lodash-es";
import ts from "typescript";
import { runSubprocess } from "../../config/async-subprocess.js";
import { getWorkspacePaths } from "../../config/paths.js";

const files = {
  menu: "src/menus/customAnnotationsMenus.ts",
  controller: "src/controllers/chart/base/chartJSChartControllerBase.ts",
  colors: "src/utils/colorUtils.ts",
  annotations: "src/services/annotationsService.ts",
  client: "src/ms-office-specific/rpcClient.ts",
  server: "src/ms-office-specific/rpcServer.ts",
} as const;
type SourceKey = keyof typeof files;
export type SourceMutation = "axis-old-default" | "vertical-line-omitted" | "worker-ready-omitted";
type SourceFunction = (this: unknown, ...args: unknown[]) => unknown;
export interface SourceRuntime {
  getColor: SourceFunction;
  applyAnnotationsScheme: SourceFunction;
  getAnnotationsStyle: SourceFunction;
  getDefaults: SourceFunction;
  setDefaults: SourceFunction;
  mergeOptions: SourceFunction;
  mergeManyOptions: SourceFunction;
}
export interface RpcMessage { type: string; data: { command?: string; options?: unknown; id?: number } }
export interface SourceChannel {
  addEventListener(type: "message", handler: (event: { data: RpcMessage }) => void): void;
  postMessage(message: RpcMessage): void;
}
export interface SourceClient {
  getAll(options: { shouldHaveLinks: boolean }): Promise<unknown[]>;
  update(options: unknown): Promise<unknown>;
}
export interface SourceServer { service: unknown }
export interface LoadedCore {
  runtime: SourceRuntime;
  serverCode: string;
  axisColor(defaults: object, model: object): unknown;
  createClient(channel: SourceChannel): SourceClient;
  createServer(channel: SourceChannel, service: object): SourceServer;
  receipt: { payloadBinding: "UNBOUND"; fragmentExecution: true; fixtureDataService: true; evidenceClass: string; root: string; sha: string; dirty: boolean; files: { path: string; sha256: string }[]; mutation: SourceMutation | null };
}

/** Только точные функции из просмотренного source feed, без запуска entrypoint продукта. */
function functionText(text: string, name: string, className?: string): string {
  const ast = ts.createSourceFile("source.ts", text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  let root: ts.Node = ast;
  if (className) {
    const declaration = ast.statements.find(node => ts.isClassDeclaration(node) && node.name?.text === className);
    if (!declaration) throw new Error(`CORE_CLASS_MISSING:${className}`);
    root = declaration;
  }
  const matches: Array<ts.MethodDeclaration | ts.FunctionDeclaration> = [];
  const visit = (node: ts.Node): void => {
    if ((ts.isMethodDeclaration(node) || ts.isFunctionDeclaration(node)) && node.name?.getText(ast) === name) matches.push(node);
    ts.forEachChild(node, visit);
  };
  visit(root);
  const match = matches[0];
  if (matches.length !== 1 || !match?.body) throw new Error(`CORE_SYMBOL_NOT_UNIQUE:${className ?? ""}.${name}`);
  const declaration = ts.factory.createFunctionDeclaration(undefined, match.asteriskToken, name, match.typeParameters, match.parameters, match.type, match.body);
  return ts.createPrinter().printNode(ts.EmitHint.Unspecified, declaration, ast);
}

function compile(text: string, globals: Record<string, unknown>): Record<string, unknown> {
  const result = ts.transpileModule(text, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } });
  const exports: Record<string, unknown> = {};
  new Script(result.outputText).runInContext(createContext({ ...globals, exports }), { timeout: 1000 });
  return exports;
}

function changedSource(text: string, key: SourceKey, mutation?: SourceMutation): string {
  if (mutation === "axis-old-default" && key === "menu") return text.replace("controller.annotationsService.getDefaults('line').borderColor", "toFillObject('accent3', { setType: false, type: 'solid' })");
  if (mutation === "vertical-line-omitted" && key === "controller") return text.replace("update('verticalLine');", "");
  if (mutation === "worker-ready-omitted" && key === "server") return text.replace("broadcast.postMessage({ type: 'rpc.ready', data: {} });", "");
  return text;
}

async function git(root: string, args: string[]): Promise<string> {
  const result = await runSubprocess("git", ["-C", root, ...args]);
  if (result.code !== 0 || result.truncated) throw new Error("CORE_SOURCE_GIT_UNAVAILABLE");
  return result.stdout.trim();
}

export async function loadCoreSource(mutation?: SourceMutation): Promise<LoadedCore> {
  const root = await realpath(getWorkspacePaths().sliderChartsCore);
  const sha = await git(root, ["rev-parse", "HEAD"]);
  const raw = await Promise.all(Object.entries(files).map(async ([key, file]) => ({ key: key as SourceKey, path: file, text: await readFile(path.join(root, file), "utf8") })));
  const source = Object.fromEntries(raw.map(item => [item.key, changedSource(item.text, item.key, mutation)])) as Record<SourceKey, string>;
  const selected = [
    ...["toMergedFill", "mergeExtendedColor", "ensureIsGradientFill", "fillOrDefault", "toFillObject"].map(name => functionText(source.colors, name)),
    functionText(source.annotations, "customizer"),
    ...["mergeOptions", "mergeManyOptions", "getDefaults", "setDefaults"].map(name => functionText(source.annotations, name, "AnnotationsService")),
    functionText(source.menu, "getColor", "CustomAnnotationsMenus"),
    ...["applyAnnotationsScheme", "getAnnotationsStyle"].map(name => functionText(source.controller, name, "ChartJSChartControllerBase")),
  ];
  const controller = { annotationsService: { getDefaults: (): object => ({}) } };
  const scope: Record<string, unknown> = { mergeWith, controller, AnnotationsService: {} };
  const runtime = compile(`${selected.join("\n")}\nObject.assign(exports, {getColor, applyAnnotationsScheme, getAnnotationsStyle, getDefaults, setDefaults, mergeOptions, mergeManyOptions});`, scope) as unknown as SourceRuntime;
  // Ссылки остаются в том же VM-контексте; зависимости — реальные source merge и lodash.
  Object.assign(scope.AnnotationsService as object, { mergeOptions: runtime.mergeOptions, mergeManyOptions: runtime.mergeManyOptions });
  const rpcGlobals = { process: { env: { RELEASE: true } }, console: { log: () => {}, warn: () => {}, error: () => {} } };
  const client = compile(source.client, rpcGlobals);
  const Client = client.RPCClient as new (channel: SourceChannel, mediator: object) => SourceClient;
  const makeServer = (channel: SourceChannel, service: object): SourceServer => {
    const module = compile(source.server, { ...rpcGlobals, require: (name: string) => {
      if (name === "./chartsUpdateService") return { ChartsUpdateService: class { constructor() { return service; } } };
      if (name === "./utils") return { px2office: () => { throw new Error("NATIVE_SAVE_OUT_OF_SCOPE"); } };
      throw new Error(`CORE_UNEXPECTED_IMPORT:${name}`);
    } });
    const Server = module.RPCServer as new (channel: SourceChannel, login: object, mediator: object, format: string) => SourceServer;
    return new Server(channel, {}, {}, "svg");
  };
  const unchanged = await Promise.all(raw.map(async item => item.text === await readFile(path.join(root, item.path), "utf8")));
  if (unchanged.includes(false) || sha !== await git(root, ["rev-parse", "HEAD"])) throw new Error("CORE_SOURCE_CHANGED");
  return {
    runtime,
    serverCode: ts.transpileModule(source.server, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText,
    axisColor: (defaults, model) => {
      controller.annotationsService.getDefaults = () => ({ borderColor: defaults });
      return runtime.getColor("axis", model);
    },
    createClient: channel => new Client(channel, {}),
    createServer: makeServer,
    receipt: { payloadBinding: "UNBOUND", fragmentExecution: true, fixtureDataService: true, evidenceClass: "source-execution", root, sha, dirty: Boolean(await git(root, ["status", "--porcelain"])), files: raw.map(item => ({ path: item.path, sha256: createHash("sha256").update(item.text).digest("hex") })), mutation: mutation ?? null },
  };
}
