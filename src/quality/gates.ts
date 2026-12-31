import path from "node:path";

export type QualityTool = "crapper" | "dryer";
export type QualityMode = "baseline" | "changed";

export interface QualityGateConfig {
  toolsDir: string;
  scope: string[];
  duplicationThreshold: number;
  complexityLimit: number;
  pythonFor: (tool: QualityTool) => string;
}

export interface QualityReportEntry {
  name: string;
  complexity: number;
  coverage: number | null;
  crap: number | null;
}

export interface QualityCrapperSummary {
  functions: number;
  overLimit: number;
  overCrap: number;
  top: QualityReportEntry[];
}

export interface QualityDryerPair {
  score: number;
  left: string;
  right: string;
}

export interface QualityDryerSummary {
  candidates: number;
  exactDuplicates: number;
  top: QualityDryerPair[];
}

const DEFAULT_SCOPE = ["src", "shared-tests", "scripts"];
const DEFAULT_DUPLICATION_THRESHOLD = 0.8;
const DEFAULT_COMPLEXITY_LIMIT = 15;
const DEFAULT_CRAP_LIMIT = 10;

/**
 * Пути и пороги гейтов качества. Инструменты принадлежат проекту, а
 * внешний каталог используется только по явному UB_TOOLS_DIR override.
 */
export function resolveQualityGateConfig(input: {
  repoRoot: string;
  env: Record<string, string | undefined>;
  platform: NodeJS.Platform;
}): QualityGateConfig {
  const windows = input.platform === "win32";
  const join = windows ? path.win32.join : path.posix.join;
  const resolve = windows ? path.win32.resolve : path.posix.resolve;
  const toolsDir =
    input.env.UB_TOOLS_DIR ?? resolve(input.repoRoot, "tools", "quality");
  const pythonFor = (tool: QualityTool): string =>
    join(toolsDir, tool, ".venv", windows ? "Scripts" : "bin", windows ? "python.exe" : "python");
  return {
    toolsDir,
    scope: [...DEFAULT_SCOPE],
    duplicationThreshold: DEFAULT_DUPLICATION_THRESHOLD,
    complexityLimit: DEFAULT_COMPLEXITY_LIMIT,
    pythonFor
  };
}

function buildCrapperModeArgs(
  config: QualityGateConfig,
  mode: QualityMode,
  coverage: "--no-coverage" | "--use-existing-coverage"
): string[] {
  const args = ["-m", "crapper", coverage];
  if (mode === "changed") {
    args.push("--changed");
    return args;
  }
  args.push(...config.scope);
  return args;
}

export function buildCrapperArgs(config: QualityGateConfig, mode: QualityMode): string[] {
  return buildCrapperModeArgs(config, mode, "--no-coverage");
}

export function buildDryerArgs(
  config: QualityGateConfig,
  mode: QualityMode
): string[] {
  const args = [
    "-m",
    "dryer",
    "--threshold",
    String(config.duplicationThreshold)
  ];
  if (mode === "changed") {
    args.push("--changed");
    return args;
  }
  args.push(...config.scope);
  return args;
}

/**
 * Таблица crapper: имя, пространство имён, сложность, покрытие, CRAP.
 * Колонки выровнены одиночным пробелом, а длинные имена выходят за ширину
 * колонки — делить отчёт можно только по одиночному пробелу.
 */
export function parseCrapperReport(
  report: string,
  complexityLimit: number,
  crapLimit: number = DEFAULT_CRAP_LIMIT
): QualityCrapperSummary {
  const entries: QualityReportEntry[] = [];
  for (const line of report.split(/\r?\n/)) {
    const parts = line.trim().split(/\s+/);
    if (parts.length < 5) continue;
    const [name, namespace, complexity, coverage, crap] = parts as [
      string,
      string,
      string,
      string,
      string
    ];
    if (!/^\d+(?:\.\d+)?$/.test(complexity)) continue;
    entries.push({
      name: `${namespace}.${name}`,
      complexity: Number(complexity),
      coverage: parsePercent(coverage),
      crap: parsePercent(crap)
    });
  }
  entries.sort((left, right) => right.complexity - left.complexity);
  return {
    functions: entries.length,
    overLimit: entries.filter(entry => entry.complexity > complexityLimit).length,
    overCrap: entries.filter(
      entry => entry.crap !== null && entry.crap >= crapLimit
    ).length,
    top: entries.slice(0, 10)
  };
}

function parsePercent(value: string | undefined): number | null {
  if (value === undefined || value === "N/A") return null;
  const parsed = Number(value.replace("%", ""));
  return Number.isFinite(parsed) ? parsed : null;
}

/** Каталог сырых V8-отчётов покрытия внутри репозитория: путь игнорируется git. */
export function coverageEnv(repoRoot: string): { NODE_V8_COVERAGE: string } {
  return { NODE_V8_COVERAGE: path.join(repoRoot, "coverage", "raw") };
}

/** Аргументы c8: сводный lcov по продуктовому коду из сырых V8-отчётов. */
export function buildC8Args(repoRoot: string, toolsDir: string): string[] {
  void toolsDir;
  return [
    "report",
    "--temp-directory",
    path.join(repoRoot, "coverage", "raw"),
    "--reports-dir",
    path.join(repoRoot, "coverage"),
    "--reporter=lcov",
    "--all",
    "--src",
    repoRoot,
    "--include",
    "src/**",
    "--include",
    "shared-tests/**",
    "--include",
    "scripts/**",
    "--extension",
    ".ts"
  ];
}

/** Путь к c8 внутри проектного каталога инструментов либо явного override. */
export function c8EntryPoint(toolsDir: string): string {
  return path.join(toolsDir, "c8", "node_modules", "c8", "bin", "c8.js");
}

/** crapper с готовым отчётом покрытия: CRAP вместо одной сложности. */
export function buildCrapperCoverageArgs(
  config: QualityGateConfig,
  mode: QualityMode
): string[] {
  return buildCrapperModeArgs(config, mode, "--use-existing-coverage");
}

/** Отчёт dryer: блоки «DUPLICATE score=…» с двумя файлами-участниками. */
export function parseDryerReport(report: string): QualityDryerSummary {
  const pairs: QualityDryerPair[] = [];
  const pattern = /DUPLICATE score=([\d.]+)\s*\n\s*(\S+)\s*\n\s*(\S+)/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(report)) !== null) {
    pairs.push({
      score: Number(match[1]),
      left: match[2]!,
      right: match[3]!
    });
  }
  pairs.sort((left, right) => right.score - left.score);
  return {
    candidates: pairs.length,
    exactDuplicates: pairs.filter(pair => pair.score === 1).length,
    top: pairs.slice(0, 10)
  };
}
