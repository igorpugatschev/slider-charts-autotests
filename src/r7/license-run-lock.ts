import { randomUUID } from "node:crypto";
import { mkdir, open, readFile, rmdir, unlink } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import path from "node:path";

interface LockRecord { pid: number; label: string; startedAt: string; token?: string }
export type ReleaseRunLock = () => Promise<void>;

export async function withLicenseRunLock<T>(artifactRoot: string, label: string, action: () => T | Promise<T>): Promise<T> {
  const release = await holdLicenseRunLock(artifactRoot, label);
  try { return await action(); } finally { await release(); }
}
export async function holdLicenseRunLock(artifactRoot: string, label: string): Promise<ReleaseRunLock> {
  return await holdRunLock(artifactRoot, ".r7-license-run.lock", label, "R7_LICENSE_RUN_CONFLICT");
}
export async function holdR7ApplicationRunLock(artifactRoot: string, label: string): Promise<ReleaseRunLock> {
  return await holdRunLock(artifactRoot, ".r7-application-run.lock", label, "R7_APPLICATION_RUN_CONFLICT");
}

async function holdRunLock(root: string, filename: string, label: string, conflict: string): Promise<ReleaseRunLock> {
  await mkdir(root, {recursive:true});
  const file = path.join(root, filename), guard = `${file}.mutation`;
  // Атомарный mkdir сериализует чтение/удаление stale и публикацию владельца.
  // Неизвестный или оставшийся после crash guard блокирует запуск fail-closed.
  await enterMutation(guard, conflict);
  const token = randomUUID();
  try {
    const previous = await readOwner(file);
    if (previous && isProcessAlive(previous.pid)) throw new Error(`${conflict}: уже выполняется ${previous.label} (PID ${previous.pid})`);
    if (previous) await unlink(file);
    const handle = await open(file, "wx");
    try { await handle.writeFile(JSON.stringify({pid:process.pid,label,startedAt:new Date().toISOString(),token} satisfies LockRecord)); }
    finally { await handle.close(); }
  } finally { await rmdir(guard); }
  let releasing: Promise<void> | undefined;
  return () => releasing ??= release(file, guard, token, conflict);
}

async function enterMutation(guard: string, conflict: string, wait = false): Promise<void> {
  for (let attempt = 0; ; attempt++) {
    try { await mkdir(guard); return; }
    catch(error) {
      const code = (error as NodeJS.ErrnoException).code;
      // NTFS может отвечать EPERM, пока конкурентный rmdir ещё завершает удаление.
      // Только release уже ожидает guard; захвату permission error не прощается.
      const pendingDelete = wait && process.platform === "win32" && code === "EPERM";
      if (code !== "EEXIST" && !pendingDelete) throw error;
      if (!wait || attempt >= 100) {
        if (pendingDelete) throw error;
        throw new Error(`${conflict}: операция с lock ещё не завершена`, {cause:error});
      }
      await delay(10);
    }
  }
}
async function release(file: string, guard: string, token: string, conflict: string): Promise<void> {
  await enterMutation(guard, conflict, true);
  try {
    const owner = await readOwner(file);
    if (!owner) return;
    if (owner.pid !== process.pid || owner.token !== token) throw new Error("R7_RUN_LOCK_OWNER_CHANGED");
    await unlink(file);
  } finally { await rmdir(guard); }
}
async function readOwner(file: string): Promise<LockRecord | undefined> {
  let text: string;
  try { text = await readFile(file, "utf8"); }
  catch(error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined; throw error; }
  try {
    const value = JSON.parse(text) as LockRecord;
    if (Number.isInteger(value.pid) && value.pid > 0 && typeof value.label === "string" && typeof value.startedAt === "string") return value;
  } catch { /* Не удалять частично записанный или повреждённый lock. */ }
  throw new Error("R7_RUN_LOCK_INVALID_OWNER");
}
function isProcessAlive(pid: number): boolean {
  try { process.kill(pid, 0); return true; }
  catch(error) {
    if ((error as NodeJS.ErrnoException).code === "ESRCH") return false;
    if ((error as NodeJS.ErrnoException).code === "EPERM") return true;
    throw error;
  }
}
