import { execFile } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import ExcelJS from "exceljs";

const exec = promisify(execFile);
const ledgerPath = "fixtures/licenses/issued.json";
const sourcePath = "fixtures/licenses/slider-test-keys.xlsx.b64";
export const keyHash = (key: string) => createHash("sha256").update(key).digest("hex");
type Entry = { leaseId: string; owner: string; state: "reserved" | "used"; at: string };
type Ledger = { version: 1; entries: Record<string, Entry> };
type Candidate = { key: string; sheetName: string; row: number; column: number; used: boolean };
export type SharedLease = Omit<Candidate, "used"> & { leaseId: string; owner: string; remainingBeforeUse: number };
export type LedgerOptions = { remote?: string; owner?: string; attempts?: number };

// Каждая операция использует свой bare object store: рабочее дерево пользователя не меняется.
async function git(dir: string, args: string[], input?: string): Promise<string> {
  try {
    if (input !== undefined) {
      return await new Promise<string>((resolve, reject) => {
        const child = execFile("git", args, { cwd: dir, timeout: 30000,
          env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GIT_AUTHOR_NAME: "Slider test key ledger",
            GIT_AUTHOR_EMAIL: "qa-key-ledger@localhost", GIT_COMMITTER_NAME: "Slider test key ledger",
            GIT_COMMITTER_EMAIL: "qa-key-ledger@localhost" }, maxBuffer: 8 * 1024 * 1024 },
        (error, stdout) => error ? reject(new Error("KEY_LEDGER_GIT_FAILED")) : resolve(stdout.trim()));
        child.stdin?.on("error", () => undefined);
        child.stdin?.end(input);
      });
    }
    const result = await exec("git", args, { cwd: dir, timeout: 30000, maxBuffer: 8 * 1024 * 1024,
      env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GIT_AUTHOR_NAME: "Slider test key ledger",
        GIT_AUTHOR_EMAIL: "qa-key-ledger@localhost", GIT_COMMITTER_NAME: "Slider test key ledger",
        GIT_COMMITTER_EMAIL: "qa-key-ledger@localhost" } });
    return result.stdout.trim();
  } catch { throw new Error("KEY_LEDGER_GIT_FAILED"); }
}

function parseLedger(text: string): Ledger {
  const value = JSON.parse(text) as Ledger;
  if (value.version !== 1 || !value.entries || typeof value.entries !== "object" || Array.isArray(value.entries))
    throw new Error("KEY_LEDGER_INVALID");
  for (const [hash, entry] of Object.entries(value.entries)) {
    if (!/^[a-f0-9]{64}$/.test(hash) || !entry || !["reserved", "used"].includes(entry.state) ||
      typeof entry.leaseId !== "string" || typeof entry.owner !== "string" || typeof entry.at !== "string")
      throw new Error("KEY_LEDGER_INVALID");
  }
  return value;
}

export class SharedKeyLedger {
  constructor(private readonly options: LedgerOptions = {}) {}

  protected async publish(dir: string, commit: string) {
    await git(dir, ["push", "--quiet", "origin", `${commit}:refs/heads/main`]);
  }

  private async transaction<T>(change: (ledger: Ledger, candidates: Candidate[]) => { result: T; write: boolean }): Promise<T> {
    const dir = await mkdtemp(path.join(os.tmpdir(), "slider-key-ledger-"));
    try {
      // Production origin фиксирован: fork не должен незаметно стать отдельным пулом.
      const remote = this.options.remote ?? "https://gitlab.example.internal/autotests/charts-autotests.git";
      await git(dir, ["init", "--bare", "--quiet"]);
      await git(dir, ["remote", "add", "origin", remote]);
      for (let attempt = 0; attempt < (this.options.attempts ?? 12); attempt++) {
        await git(dir, ["fetch", "--quiet", "origin", "main"]);
        const parent = await git(dir, ["rev-parse", "FETCH_HEAD"]);
        const files = await git(dir, ["ls-tree", "--name-only", parent, "--", ledgerPath]);
        if (!files) throw new Error("KEY_LEDGER_MISSING: локальная выдача запрещена");
        const ledger = parseLedger(await git(dir, ["show", `${parent}:${ledgerPath}`]));
        const workbook = new ExcelJS.Workbook();
        const encoded = await git(dir, ["show", `${parent}:${sourcePath}`]);
        if (!/^[A-Za-z0-9+/=\s]+$/.test(encoded)) throw new Error("KEY_POOL_INVALID");
        await workbook.xlsx.load(Buffer.from(encoded, "base64") as unknown as Parameters<typeof workbook.xlsx.load>[0]);
        const unique = new Map<string, Candidate>();
        for (const sheet of workbook.worksheets) sheet.eachRow((row, r) => row.eachCell((cell, c) => {
          const key = typeof cell.value === "string" ? cell.value.trim() : "";
          if (key.length < 20 || /\s/.test(key)) return;
          const hash = keyHash(key), previous = unique.get(hash);
          unique.set(hash, { key, sheetName: sheet.name, row: r, column: c, used: previous?.used === true || cell.font?.strike === true });
        }));
        const candidates = [...unique.values()];
        let seeded = false;
        for (const candidate of candidates) if (candidate.used && !ledger.entries[keyHash(candidate.key)]) {
          ledger.entries[keyHash(candidate.key)] = { leaseId: "legacy", owner: "baseline", state: "used", at: new Date().toISOString() };
          seeded = true;
        }
        const { result, write } = change(ledger, candidates);
        if (!write && !seeded) return result;
        await git(dir, ["read-tree", parent]);
        const blob = await git(dir, ["hash-object", "-w", "--stdin"], JSON.stringify(ledger, null, 2) + "\n");
        await git(dir, ["update-index", "--add", "--cacheinfo", `100644,${blob},${ledgerPath}`]);
        const tree = await git(dir, ["write-tree"]);
        const commit = await git(dir, ["commit-tree", tree, "-p", parent, "-m", "tests: обновить общий реестр выдачи ключей"]);
        try {
          // Без force: конкурентный commit main делает push non-fast-forward.
          await this.publish(dir, commit);
          return result;
        } catch {
          // Включая потерянный ответ после успешного push: повтор читает тот же leaseId.
        }
      }
      throw new Error("KEY_LEDGER_CONTENTION: выдача не подтверждена, активация запрещена");
    } finally { await rm(dir, { recursive: true, force: true }); }
  }

  async status() {
    return this.transaction((ledger, candidates) => {
      const used = candidates.filter(c => ledger.entries[keyHash(c.key)]).length;
      return { result: { total: candidates.length, used, remaining: candidates.length - used }, write: false };
    });
  }

  async acquire(): Promise<SharedLease> {
    const leaseId = randomUUID(), owner = this.options.owner ?? `${os.hostname()}:${process.platform}:${process.pid}`;
    return this.transaction((ledger, candidates) => {
      const priorEntry = Object.entries(ledger.entries).find(([, entry]) => entry.leaseId === leaseId);
      const prior = priorEntry && candidates.find(c => keyHash(c.key) === priorEntry[0]);
      if (priorEntry && !prior) throw new Error("KEY_POOL_CHANGED: зарезервированный ключ отсутствует в книге");
      const available = candidates.filter(c => !ledger.entries[keyHash(c.key)]);
      const next = prior ?? available[0];
      if (!next) throw new Error("ENTERPRISE_KEY_POOL_EXHAUSTED");
      if (!prior) ledger.entries[keyHash(next.key)] = { leaseId, owner, state: "reserved", at: new Date().toISOString() };
      return { result: { key: next.key, sheetName: next.sheetName, row: next.row, column: next.column,
        leaseId, owner, remainingBeforeUse: available.length + (prior ? 1 : 0) }, write: !prior };
    });
  }

  async markUsed(lease: SharedLease) {
    await this.transaction((ledger) => {
      const entry = ledger.entries[keyHash(lease.key)];
      if (!entry || entry.leaseId !== lease.leaseId || entry.owner !== lease.owner)
        throw new Error("KEY_LEDGER_LEASE_MISMATCH");
      const write = entry.state !== "used";
      entry.state = "used";
      return { result: undefined, write };
    });
    return this.status();
  }
}
