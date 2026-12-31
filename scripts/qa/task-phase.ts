import { readFile } from "node:fs/promises";
import process from "node:process";
import { PHASE_GATES, gatePhase, normalizeState, summarizePlatforms, type PlatformRow, type QaPhase, type TaskPhaseState } from "../../src/qa/task-phases.js";

const COMMANDS = ["status", ...PHASE_GATES.map(gate => gate.phase)] as const;
type Command = (typeof COMMANDS)[number];

function usage(): never {
  console.error(
    [
      "Использование: node --import tsx scripts/qa/task-phase.ts <command> --state <file> [--platforms <file>]",
      `Команды: ${COMMANDS.join(" | ")}`,
      "Команда только проверяет состояние и разрешает фазу; она не запускает проверки и не переходит к следующей фазе.",
    ].join("\n"),
  );
  process.exit(2);
}

function parseArgs(argv: string[]): { command: Command; statePath: string; platformsPath: string | null } {
  const [command, ...rest] = argv;
  if (!command || !COMMANDS.includes(command as Command)) usage();
  let statePath = "";
  let platformsPath: string | null = null;
  for (let index = 0; index < rest.length; index += 1) {
    const arg = rest[index];
    if (arg === "--state") statePath = rest[index + 1] ?? "";
    else if (arg === "--platforms") platformsPath = rest[index + 1] ?? "";
    else usage();
    index += 1;
  }
  if (!statePath) usage();
  return { command: command as Command, statePath, platformsPath };
}

async function loadJson<T>(file: string): Promise<T> {
  return JSON.parse(await readFile(file, "utf8")) as T;
}

async function main(): Promise<number> {
  const { command, statePath, platformsPath } = parseArgs(process.argv.slice(2));
  const state = await loadJson<TaskPhaseState | null>(statePath);

  if (command === "status") {
    const platformRows: PlatformRow[] | null = platformsPath ? await loadJson<PlatformRow[]>(platformsPath) : null;
    const summary = platformRows ? summarizePlatforms(platformRows) : null;
    console.log(
      JSON.stringify(
        {
          status: "STATUS",
          taskId: normalizeState(state).state?.task_id ?? null,
          lifecycle: state?.lifecycle ?? null,
          phases: PHASE_GATES.map(gate => ({ phase: gate.phase, entry: gate.entryLifecycle, produces: gate.producesLifecycle })),
          platforms: summary,
        },
        null,
        2,
      ),
    );
    return 0;
  }

  const decision = gatePhase(command as QaPhase, state);
  console.log(JSON.stringify({ status: decision.outcome === "RUN" ? "PHASE_ALLOWED" : "BLOCKED", ...decision }, null, 2));
  if (decision.outcome === "RUN") {
    const gate = PHASE_GATES.find(item => item.phase === command)!;
    console.error(
      [
        `Фаза ${command} разрешена. Ожидаемый результат: ${gate.requiredEvidence.join(", ")}.`,
        `Переход жизненного цикла ${gate.producesLifecycle} выполняет пользователь или контроллер после приёмки фазы.`,
        "Следующая фаза не запускается автоматически.",
      ].join("\n"),
    );
    return 0;
  }
  return 2;
}

try {
  process.exitCode = await main();
} catch (error) {
  console.error(JSON.stringify({ status: "BLOCKED", code: "STATE_UNREADABLE", detail: String(error) }));
  process.exitCode = 2;
}
