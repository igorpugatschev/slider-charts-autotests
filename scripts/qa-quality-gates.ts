import { access, mkdir } from "node:fs/promises";
import path from "node:path";

import { runSubprocess } from "../src/config/async-subprocess.js";
import {
  buildC8Args,
  buildCrapperArgs,
  buildCrapperCoverageArgs,
  buildDryerArgs,
  c8EntryPoint,
  coverageEnv,
  parseCrapperReport,
  parseDryerReport,
  resolveQualityGateConfig,
  type QualityMode,
  type QualityTool
} from "../src/quality/gates.js";

interface Options {
  tools: QualityTool[];
  mode: QualityMode;
  coverage: boolean;
}

function parseOptions(argv: readonly string[]): Options {
  const tools: QualityTool[] = [];
  let mode: QualityMode = "baseline";
  let coverage = false;
  for (const argument of argv) {
    if (argument === "--coverage") {
      coverage = true;
      continue;
    }
    if (argument.startsWith("--tool=")) {
      const value = argument.slice("--tool=".length);
      if (value === "crapper" || value === "dryer") {
        tools.push(value);
        continue;
      }
      if (value === "all") {
        tools.push("crapper", "dryer");
        continue;
      }
      throw new Error(`Неизвестный инструмент: ${value}`);
    }
    if (argument.startsWith("--mode=")) {
      const value = argument.slice("--mode=".length);
      if (value === "baseline" || value === "changed") {
        mode = value;
        continue;
      }
      throw new Error(`Неизвестный режим: ${value}`);
    }
    throw new Error(`Неизвестный аргумент: ${argument}`);
  }
  if (tools.length === 0) tools.push("crapper", "dryer");
  return { tools, mode, coverage };
}

const options = parseOptions(process.argv.slice(2));
const repoRoot = process.cwd();
const config = resolveQualityGateConfig({
  repoRoot,
  env: process.env,
  platform: process.platform
});

const childEnv: NodeJS.ProcessEnv = {
  ...process.env,
  PYTHONIOENCODING: "utf-8",
  PYTHONUTF8: "1"
};

let failed = false;

/** Собирает покрытие unit-набора и сводит его в lcov для crapper. */
async function ensureCoverage(
  repoRoot: string,
  env: NodeJS.ProcessEnv
): Promise<boolean> {
  const raw = coverageEnv(repoRoot).NODE_V8_COVERAGE;
  await mkdir(raw, { recursive: true });
  const cli = path.join(
    repoRoot,
    "node_modules",
    "@playwright",
    "test",
    "cli.js"
  );
  console.log("[quality] покрытие: прогон unit-набора с NODE_V8_COVERAGE");
  const tests = await runSubprocess(
    process.execPath,
    [cli, "test", "--project=unit", "--reporter=line"],
    {
      cwd: repoRoot,
      env: { ...env, ...coverageEnv(repoRoot) },
      timeoutMs: 30 * 60 * 1000,
      maxOutputBytes: 8 * 1024 * 1024
    }
  );
  const tail = tests.stdout.trim().split(/\r?\n/).slice(-3).join(" | ");
  console.log(`[quality] покрытие: ${tail}`);
  if (tests.code !== 0) {
    console.error("[quality] покрытие: unit-набор не зелёный, CRAP не считается");
    return false;
  }
  const c8 = c8EntryPoint(config.toolsDir);
  const present = await access(c8).then(
    () => true,
    () => false
  );
  if (!present) {
    console.error(`[quality] покрытие: не найден c8 ${c8}`);
    return false;
  }
  const report = await runSubprocess(
    process.execPath,
    [c8, ...buildC8Args(repoRoot, config.toolsDir)],
    { cwd: repoRoot, env, timeoutMs: 20 * 60 * 1000, maxOutputBytes: 4 * 1024 * 1024 }
  );
  if (report.code !== 0) {
    console.error(`[quality] покрытие: c8 завершился с кодом ${report.code}`);
    console.error(report.stderr.slice(0, 2000));
    return false;
  }
  const lcov = path.join(repoRoot, "coverage", "lcov.info");
  const ready = await access(lcov).then(
    () => true,
    () => false
  );
  if (!ready) {
    console.error(`[quality] покрытие: отчёт ${lcov} не создан`);
    return false;
  }
  console.log(`[quality] покрытие: ${lcov}`);
  return true;
}

for (const tool of options.tools) {
  const python = config.pythonFor(tool);
  const present = await access(python).then(
    () => true,
    () => false
  );
  if (!present) {
    console.error(
      `[quality] ${tool}: не найден интерпретатор ${python}. Установите инструмент в ${config.toolsDir} или задайте UB_TOOLS_DIR.`
    );
    process.exitCode = 2;
    continue;
  }
  let args: string[];
  if (tool === "crapper" && options.coverage) {
    const covered = await ensureCoverage(repoRoot, childEnv);
    if (!covered) {
      process.exitCode = 2;
      continue;
    }
    args = buildCrapperCoverageArgs(config, options.mode);
  } else {
    args =
      tool === "crapper"
        ? buildCrapperArgs(config, options.mode)
        : buildDryerArgs(config, options.mode);
  }
  const result = await runSubprocess(python, args, {
    cwd: repoRoot,
    env: childEnv,
    timeoutMs: 15 * 60 * 1000,
    maxOutputBytes: 16 * 1024 * 1024
  });
  if (result.timedOut) {
    console.error(`[quality] ${tool}: превышено время выполнения`);
    process.exitCode = 2;
    continue;
  }
  if (result.code !== 0 && !result.stdout) {
    console.error(`[quality] ${tool}: инструмент завершился с кодом ${result.code}`);
    console.error(result.stderr.slice(0, 2000));
    process.exitCode = 2;
    continue;
  }
  if (tool === "crapper") {
    const summary = parseCrapperReport(result.stdout, config.complexityLimit);
    console.log(
      `[quality] crapper: функций ${summary.functions}, сложность выше ${config.complexityLimit}: ${summary.overLimit}, CRAP выше 10: ${summary.overCrap}`
    );
    for (const entry of summary.top) {
      const coverage = entry.coverage === null ? "n/a" : `${entry.coverage}%`;
      const crap = entry.crap === null ? "n/a" : entry.crap.toFixed(1);
      console.log(
        `  CC=${String(entry.complexity).padStart(3)}  cov=${coverage.padStart(7)}  CRAP=${crap.padStart(9)}  ${entry.name}`
      );
    }
    if (options.mode === "changed" && summary.overLimit > 0) {
      console.error(
        `[quality] crapper: ${summary.overLimit} функций выше предела ${config.complexityLimit} в изменённых файлах`
      );
      failed = true;
    }
    if (options.mode === "changed" && summary.overCrap > 0) {
      console.error(
        `[quality] crapper: ${summary.overCrap} функций с CRAP не ниже 10 в изменённых файлах`
      );
      failed = true;
    }
    continue;
  }
  const summary = parseDryerReport(result.stdout);
  console.log(
    `[quality] dryer: пар-кандидатов ${summary.candidates}, точных дубликатов ${summary.exactDuplicates}`
  );
  for (const pair of summary.top) {
    console.log(`  ${pair.score.toFixed(2)}  ${pair.left}`);
    console.log(`        ${pair.right}`);
  }
  if (options.mode === "changed" && summary.exactDuplicates > 0) {
    console.error(
      `[quality] dryer: ${summary.exactDuplicates} точных дубликатов в изменённых файлах`
    );
    failed = true;
  }
}

if (failed) {
  console.error(
    `[quality] гейт не пройден (режим ${options.mode}). Отчёт: ${path.join(repoRoot, ".metrics")}`
  );
  process.exitCode = 1;
} else {
  console.log(`[quality] гейт пройден (режим ${options.mode})`);
}
