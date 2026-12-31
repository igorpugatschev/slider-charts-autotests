/**
 * CLI исследовательского адаптера agent-desktop.
 * Запуск: npx tsx scripts/research-desktop.ts <command> [flags]
 * Не участвует в обязательных прогонах и не является product oracle.
 */
import { AgentDesktopClient } from "../src/research/agent-desktop/client.js";
import type { EvidenceRun } from "../src/research/agent-desktop/evidence.js";
import { openEvidenceRun } from "../src/research/agent-desktop/evidence.js";
import type { WindowInventory } from "../src/research/agent-desktop/procedures.js";
import { inventoryWindow } from "../src/research/agent-desktop/procedures.js";

interface CliOptions {
  command: string;
  app: string;
  evidenceRoot: string;
  binPath: string | undefined;
  noEvidence: boolean;
}

function parseArgs(argv: string[]): CliOptions {
  const options: CliOptions = {
    command: argv[0] ?? "help",
    app: "",
    evidenceRoot: ".reports/research-agent-desktop",
    binPath: undefined,
    noEvidence: false
  };
  for (let index = 1; index < argv.length; index += 1) {
    const arg = argv[index];
    const next = argv[index + 1];
    if (arg === "--app" && next) {
      options.app = next;
      index += 1;
    } else if (arg === "--evidence" && next) {
      options.evidenceRoot = next;
      index += 1;
    } else if (arg === "--bin" && next) {
      options.binPath = next;
      index += 1;
    } else if (arg === "--no-evidence") {
      options.noEvidence = true;
    }
  }
  return options;
}

function print(value: unknown): void {
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}

function printInventory(inventory: WindowInventory): void {
  print({
    app: inventory.app,
    snapshotId: inventory.snapshotId,
    complete: inventory.complete,
    refCount: inventory.refCount,
    totalNodes: inventory.summary.totalNodes,
    interactiveNamed: inventory.summary.interactiveNamed,
    interactiveUnnamed: inventory.summary.interactiveUnnamed,
    webAreas: inventory.summary.webAreas,
    named: inventory.named,
    evidencePath: inventory.evidencePath,
    note: "наблюдение инструмента, не product contract"
  });
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  if (options.command === "help") {
    print({
      usage: "npx tsx scripts/research-desktop.ts <version|permissions|inventory> [--app <имя>] [--evidence <каталог>] [--bin <путь>] [--no-evidence]",
      note: "GUI не запускается этим скриптом; наблюдение требует A11y-разрешения и запущенного приложения"
    });
    return;
  }
  const evidence: EvidenceRun | undefined = options.noEvidence
    ? undefined
    : await openEvidenceRun({
        root: options.evidenceRoot,
        label: options.command,
        metadata: { app: options.app }
      });
  const client = new AgentDesktopClient({ binPath: options.binPath, evidence });
  if (options.command === "version") {
    print(await client.version());
    return;
  }
  if (options.command === "permissions") {
    print(await client.permissions());
    return;
  }
  if (options.command === "inventory") {
    if (!options.app) throw new Error("TEST_PRECONDITION: --app обязателен для inventory");
    const inventory = await inventoryWindow(client, { app: options.app, evidence });
    printInventory(inventory);
    return;
  }
  throw new Error(`TEST_PRECONDITION: неизвестная команда ${options.command}`);
}

await main();
