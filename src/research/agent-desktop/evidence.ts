/**
 * Evidence-каталог исследовательского прогона.
 * Snapshot/trace/screenshot содержат пользовательские данные, поэтому каталог обязан быть
 * вне Git-дерева либо внутри ignored `.reports`.
 */
import { access, appendFile, mkdir, writeFile } from "node:fs/promises";
import { dirname, join, resolve, sep } from "node:path";

export interface EvidenceCommandRecord {
  ts: string;
  argv: string[];
  ok: boolean;
  code: string | null;
  durationMs: number;
  stdoutBytes: number;
}

export interface EvidenceRunOptions {
  root: string;
  label: string;
  metadata?: Record<string, unknown>;
}

export interface EvidenceRun {
  readonly dir: string;
  pathFor(name: string): string;
  writeJson(name: string, value: unknown): Promise<string>;
  recordCommand(record: EvidenceCommandRecord): Promise<void>;
  finish(summary: Record<string, unknown>): Promise<void>;
}

export class EvidenceLocationError extends Error {
  constructor(dir: string) {
    super(`EVIDENCE_LOCATION_INSIDE_REPO: ${dir} — используйте каталог вне Git или ignored .reports`);
    this.name = "EvidenceLocationError";
  }
}

async function isInsideRepository(dir: string): Promise<boolean> {
  let current = resolve(dir);
  for (;;) {
    try {
      await access(join(current, ".git"));
      return true;
    } catch {
      // .git отсутствует — поднимаемся выше.
    }
    if (current === dirname(current)) return false;
    current = dirname(current);
  }
}

function isIgnoredReports(dir: string): boolean {
  return resolve(dir).split(sep).includes(".reports");
}

/** Каталог допустим, если он ignored `.reports` или вообще вне Git-репозитория. */
export async function assertEvidenceLocation(dir: string): Promise<string> {
  const absolute = resolve(dir);
  if (isIgnoredReports(absolute)) return absolute;
  if (await isInsideRepository(absolute)) throw new EvidenceLocationError(absolute);
  return absolute;
}

function timestampSlug(date: Date): string {
  return date.toISOString().replace(/[:.]/g, "-");
}

export async function openEvidenceRun(options: EvidenceRunOptions): Promise<EvidenceRun> {
  const now = new Date();
  const dir = await assertEvidenceLocation(join(options.root, `${options.label}-${timestampSlug(now)}`));
  await mkdir(dir, { recursive: true });
  const header = {
    kind: "agent-desktop-research-run",
    label: options.label,
    startedAt: now.toISOString(),
    tool: "agent-desktop",
    note: "наблюдение инструмента, не product contract",
    metadata: options.metadata ?? {}
  };
  await writeFile(join(dir, "run.json"), `${JSON.stringify(header, null, 2)}\n`, "utf8");
  const commandsFile = join(dir, "commands.jsonl");
  return {
    dir,
    pathFor(name: string): string {
      return join(dir, name);
    },
    async writeJson(name: string, value: unknown): Promise<string> {
      const target = join(dir, name);
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, `${JSON.stringify(value, null, 2)}\n`, "utf8");
      return target;
    },
    async recordCommand(record: EvidenceCommandRecord): Promise<void> {
      await appendFile(commandsFile, `${JSON.stringify(record)}\n`, "utf8");
    },
    async finish(summary: Record<string, unknown>): Promise<void> {
      const finishedAt = new Date().toISOString();
      await writeFile(join(dir, "summary.json"), `${JSON.stringify({ ...summary, finishedAt }, null, 2)}\n`, "utf8");
    }
  };
}
