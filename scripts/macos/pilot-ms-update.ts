// Только проверенная пара 98876 → 98998. Не принимать команды и хеши из карточек.
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { lstat, readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { promisify } from "node:util";

const exec = promisify(execFile);
const pkg = join(homedir(), "Downloads", "SliderDiagram-MS-28670-98998.pkg");
const runtime = "/Library/Application Support/SliderDiagram/runtime";
const expected = {
  pkg: "d36d5998f788c9afba3bf56e6d8bda3ff81c611247847061ce05a7bb0e9f5e00",
  editor: "8f97837290f9292f720f4f7df836f096acb643e525b487880bef787d1799800b",
  ca: "ce5954e88649f4f3ccab932c87a9128950ecc0c2ad14d91c08d754d37e5bad11",
  busy: false, backup: false,
};

export function pilot(state: typeof expected, mode: string) {
  if (mode !== "--dry-run") throw Error("Только --dry-run");
  for (const key of Object.keys(expected) as (keyof typeof expected)[]) {
    if (state[key] !== expected[key]) throw Error(`Несовпадение: ${key}`);
  }
  return "MATCH";
}

async function digest(file: string) {
  if (!(await lstat(file)).isFile()) throw Error("Нужен обычный файл");
  return createHash("sha256").update(await readFile(file)).digest("hex");
}

async function exists(path: string) {
  try { await lstat(path); return true; }
  catch (e) { if ((e as NodeJS.ErrnoException).code === "ENOENT") return false; throw e; }
}

const hosts = "Microsoft Excel|Microsoft PowerPoint|DesktopEditors|R7Office|Installer|installer";

async function main() {
  if (process.platform !== "darwin" || process.argv.length > 3) throw Error("Только macOS, один режим");
  await exec("/usr/bin/arch", ["-x86_64", "/usr/bin/true"]);
  const { stdout } = await exec("/bin/ps", ["-axo", "comm="]);
  const pattern = new RegExp(`^(${hosts})$`);
  const state = {
    pkg: await digest(pkg),
    editor: await digest(join(runtime, "vendor/slider/slider-chart-editor.js")),
    ca: await digest(join(runtime, "cert/ca.crt")),
    busy: stdout.split("\n").some(line => pattern.test(basename(line.trim()))),
    backup: await exists("/private/tmp/sliderdiagram-ms-office-backup") ||
      await exists("/private/tmp/sliderdiagram-preserve-server"),
  };
  console.log(pilot(state, process.argv[2] ?? "--dry-run"));
}

if (basename(process.argv[1] ?? "") === "pilot-ms-update.ts") {
  main().catch(error => { console.error(error.stderr || error.message); process.exitCode = 1; });
}
