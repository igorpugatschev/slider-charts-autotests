import { execFile } from "node:child_process";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { expect, test } from "@playwright/test";
import ExcelJS from "exceljs";
import { SharedKeyLedger, keyHash } from "../../../../../src/r7/slider/shared-key-ledger.js";

const exec = promisify(execFile);
const fake = (n: number) => `FAKE-ONLY-NOT-A-LICENSE-${n.toString().padStart(10, "0")}`;
async function fixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), "ledger-test-"));
  const remote = path.join(root, "remote.git"), writer = path.join(root, "writer");
  const git = async (cwd: string, ...args: string[]) => (await exec("git", args, { cwd })).stdout.trim();
  await git(root, "init", "--bare", remote);
  await mkdir(writer);
  await git(writer, "init", "-b", "main");
  await git(writer, "config", "user.name", "Ledger test");
  await git(writer, "config", "user.email", "ledger-test@localhost");
  await git(writer, "remote", "add", "origin", remote);
  await mkdir(path.join(writer, "fixtures/licenses"), { recursive: true });
  const book = new ExcelJS.Workbook(), sheet = book.addWorksheet("test");
  for (let i = 1; i <= 6; i++) sheet.getCell(i, 1).value = fake(i);
  sheet.getCell(1, 1).font = { strike: true };
  sheet.getCell(7, 1).value = fake(1); // Дубликат used/free не возвращает ключ в пул.
  await writeFile(path.join(writer, "fixtures/licenses/slider-test-keys.xlsx.b64"), Buffer.from(await book.xlsx.writeBuffer()).toString("base64"));
  await writeFile(path.join(writer, "fixtures/licenses/issued.json"), JSON.stringify({ version: 1, entries: {} }));
  await git(writer, "add", ".");
  await git(writer, "commit", "-m", "fixture");
  await git(writer, "push", "origin", "main");
  return { root, remote, writer, git,
    pool: (owner: string) => new SharedKeyLedger({ remote, owner }),
    ledger: async () => JSON.parse(await git(writer, "--git-dir", remote, "show", "main:fixtures/licenses/issued.json")) as
      { version: number; entries: Record<string, { leaseId: string; owner: string; state: string }> } };
}

test("две независимые выдачи CAS не возвращают один ключ и не затрагивают чужой commit", async () => {
  test.setTimeout(90000);
  const f = await fixture();
  try {
    const [a, b] = await Promise.all([f.pool("windows").acquire(), f.pool("mac").acquire()]);
    expect(a.key).not.toBe(b.key);
    expect([a.key, b.key]).not.toContain(fake(1));
    const ledger = await f.ledger();
    expect(ledger.entries[keyHash(a.key)]).toMatchObject({ leaseId: a.leaseId, owner: "windows", state: "reserved" });
    expect(ledger.entries[keyHash(b.key)]).toMatchObject({ leaseId: b.leaseId, owner: "mac", state: "reserved" });
    expect(ledger.entries[keyHash(fake(1))]?.state).toBe("used");
    await expect(f.pool("mac").markUsed({ ...a, owner: "forged" })).rejects.toThrow("LEASE_MISMATCH");
    await f.pool("windows").markUsed(a);
    await f.pool("windows").markUsed(a); // Повтор завершения идемпотентен.
    await f.git(f.writer, "pull", "--ff-only", "origin", "main");
    await writeFile(path.join(f.writer, "unrelated.txt"), "ordinary main commit");
    await f.git(f.writer, "add", "unrelated.txt");
    await f.git(f.writer, "commit", "-m", "unrelated");
    await f.git(f.writer, "push", "origin", "main");
    const c = await f.pool("new-process").acquire();
    expect([a.key, b.key, fake(1)]).not.toContain(c.key); // Заброшенный b не освобождён.
    expect(await f.git(f.writer, "--git-dir", f.remote, "show", "main:unrelated.txt")).toBe("ordinary main commit");
    await expect(f.pool("reader").status()).resolves.toEqual({ total: 6, used: 4, remaining: 2 });
  } finally { await rm(f.root, { recursive: true, force: true }); }
});

test("исчерпание, повреждённый реестр и отсутствие remote запрещают выдачу", async () => {
  test.setTimeout(90000);
  const f = await fixture();
  try {
    await Promise.all(Array.from({ length: 5 }, (_, i) => f.pool(`runner-${i}`).acquire()));
    await expect(f.pool("exhausted").acquire()).rejects.toThrow("EXHAUSTED");
    await f.git(f.writer, "pull", "--ff-only", "origin", "main");
    await writeFile(path.join(f.writer, "fixtures/licenses/issued.json"), '{"version":99,"entries":{}}');
    await f.git(f.writer, "add", ".");
    await f.git(f.writer, "commit", "-m", "invalid schema");
    await f.git(f.writer, "push", "origin", "main");
    await expect(f.pool("invalid").acquire()).rejects.toThrow("KEY_LEDGER_INVALID");
    await expect(new SharedKeyLedger({ remote: path.join(f.root, "missing.git") }).acquire()).rejects.toThrow("KEY_LEDGER_GIT_FAILED");
    expect(await readFile(path.join(f.writer, "fixtures/licenses/issued.json"), "utf8")).toContain('"version":99');
  } finally { await rm(f.root, { recursive: true, force: true }); }
});

test("потерянный ответ push не резервирует второй ключ, удаление кандидата запрещает повтор", async () => {
  test.setTimeout(90000);
  for (const removeCandidate of [false, true]) {
    const f = await fixture();
    try {
      class LostAcknowledgement extends SharedKeyLedger {
        protected override async publish(dir: string, commit: string) {
          await super.publish(dir, commit); // Сервер действительно принял запись.
          if (removeCandidate) {
            await f.git(f.writer, "pull", "--ff-only", "origin", "main");
            const book = new ExcelJS.Workbook(), sheet = book.addWorksheet("test");
            sheet.getCell(1, 1).value = fake(3); // Выданный fake(2) исчез из книги.
            await writeFile(path.join(f.writer, "fixtures/licenses/slider-test-keys.xlsx.b64"), Buffer.from(await book.xlsx.writeBuffer()).toString("base64"));
            await f.git(f.writer, "add", ".");
            await f.git(f.writer, "commit", "-m", "replace workbook after accepted reservation");
            await f.git(f.writer, "push", "origin", "main");
          }
          throw new Error("simulated lost push acknowledgement");
        }
      }
      const promise = new LostAcknowledgement({ remote: f.remote, owner: "mac" }).acquire();
      if (removeCandidate) await expect(promise).rejects.toThrow("KEY_POOL_CHANGED");
      else expect((await promise).key).toBe(fake(2));
      const entries = Object.values((await f.ledger()).entries);
      expect(entries.filter(entry => entry.state === "reserved")).toHaveLength(1);
    } finally { await rm(f.root, { recursive: true, force: true }); }
  }
});
