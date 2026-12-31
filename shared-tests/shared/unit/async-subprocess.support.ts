import { mkdtemp,rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { runSubprocess } from "../../../src/config/async-subprocess.js";


export const child = (code: string, options: Parameters<typeof runSubprocess>[2] = {}) => runSubprocess(process.execPath, ["-e", code], options);
export async function temporary(action: (root: string) => Promise<void>) {
  const root = await mkdtemp(path.join(os.tmpdir(), "async-subprocess-"));
  try { await action(root); } finally { await rm(root, { recursive: true, force: true }); }
}