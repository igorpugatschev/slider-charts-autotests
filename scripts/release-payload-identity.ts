/** Идентичность установленного payload релиза: манифест файлов и сравнение с пакетом.
 * Не выполняет GUI и не меняет установку. Итог — детерминированный JSON receipt. */
import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, realpath, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

interface Asset { path: string; sha256: string }
interface Reference { schemaVersion: number; /** Необязательная метка происхождения; не задаёт identity. */ sourceTask?: number; plugin: { version: string; guid?: string; files: Asset[] } }
const PLUGIN_GUID = "{CBDE4269-B6EB-4EDE-82F4-0DC75A77D64E}";
const sha256 = (bytes: Buffer): string => createHash("sha256").update(bytes).digest("hex");
const isSha256 = (value: unknown): value is string => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);

async function manifest(root: string): Promise<{ files: Map<string, string>; symlinks: string[] }> {
  const files = new Map<string, string>(), symlinks: string[] = [];
  const walk = async (folder: string): Promise<void> => {
    for (const entry of await readdir(folder, { withFileTypes: true })) {
      const full = path.join(folder, entry.name);
      const relative = path.relative(root, full).split(path.sep).join("/");
      if (entry.isSymbolicLink()) { symlinks.push(relative); continue; }
      if (entry.isDirectory()) { await walk(full); continue; }
      if (!entry.isFile()) continue;
      files.set(relative, sha256(await readFile(full)));
    }
  };
  await walk(root);
  return { files, symlinks };
}
async function pluginIdentity(root: string): Promise<{ version: string; guid: string | null }> {
  const config = JSON.parse(await readFile(path.join(root, "config.json"), "utf8")) as { version?: unknown; guid?: unknown };
  if (typeof config.version !== "string" || !config.version) throw new Error("PAYLOAD_CONFIG_INVALID");
  return { version: config.version, guid: typeof config.guid === "string" ? config.guid : null };
}
function compare(expected: Map<string, string>, actual: Map<string, string>) {
  const matched: string[] = [], missing: string[] = [], different: string[] = [], extra: string[] = [];
  for (const [file, sha] of expected) {
    const target = actual.get(file);
    if (target === undefined) missing.push(file);
    else if (target === sha) matched.push(file);
    else different.push(file);
  }
  for (const file of actual.keys()) if (!expected.has(file)) extra.push(file);
  return { matched: matched.length, missing, different, extra };
}
async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const flags = ["--installed", "--package", "--reference", "--out", "--source-task"];
  for (let index = 0; index < args.length; index += 2) {
    if (!flags.includes(args[index]!) || !args[index + 1] || args[index + 1]!.startsWith("--")) throw new Error(`Неизвестный или неполный аргумент: ${args[index] ?? ""}`);
  }
  const value = (flag: string): string | undefined => { const index = args.indexOf(flag); return index < 0 ? undefined : args[index + 1]; };
  const installedRoot = path.resolve(value("--installed") ?? path.join(process.env.LOCALAPPDATA ?? path.join(os.homedir(), "AppData", "Local"), "R7-Office", "Editors", "data", "sdkjs-plugins", PLUGIN_GUID));
  const packageRoot = value("--package") ? path.resolve(value("--package")!) : undefined;
  const referencePath = value("--reference") ? path.resolve(value("--reference")!) : undefined;
  const out = value("--out") ? path.resolve(value("--out")!) : undefined;
  const sourceTaskArg = value("--source-task");
  const sourceTask = sourceTaskArg === undefined ? undefined : Number(sourceTaskArg);
  if (sourceTask !== undefined && (!Number.isSafeInteger(sourceTask) || sourceTask < 1)) throw new Error("Некорректный --source-task");
  if (!packageRoot && !referencePath) throw new Error("Укажите --package или --reference");
  const installed = await realpath(installedRoot);
  const identity = await pluginIdentity(installed);
  const actual = await manifest(installed);
  let expectedFiles = new Map<string, string>();
  let expectedVersion: string;
  let referenceTask: number | undefined;
  if (packageRoot) {
    const packageIdentity = await pluginIdentity(await realpath(packageRoot));
    expectedVersion = packageIdentity.version;
    expectedFiles = (await manifest(await realpath(packageRoot))).files;
  } else {
    const reference = JSON.parse(await readFile(referencePath!, "utf8")) as Reference;
    referenceTask = reference.sourceTask;
    // Метка необязательна; при наличии должна быть валидной и не конфликтовать с CLI.
    if (referenceTask !== undefined && (!Number.isSafeInteger(referenceTask) || referenceTask < 1)) throw new Error("PAYLOAD_REFERENCE_INVALID");
    if (sourceTask !== undefined && referenceTask !== undefined && referenceTask !== sourceTask) throw new Error("PAYLOAD_REFERENCE_TASK_MISMATCH");
    if (reference.schemaVersion !== 1 || !reference.plugin?.version || !Array.isArray(reference.plugin.files) || !reference.plugin.files.length) throw new Error("PAYLOAD_REFERENCE_INVALID");
    for (const asset of reference.plugin.files) {
      if (typeof asset.path !== "string" || !asset.path || path.isAbsolute(asset.path) || asset.path.includes("\\") || !isSha256(asset.sha256)) throw new Error("PAYLOAD_ASSET_INVALID");
      expectedFiles.set(asset.path, asset.sha256);
    }
    expectedVersion = reference.plugin.version;
  }
  const comparison = compare(expectedFiles, actual.files);
  const digest = createHash("sha256").update([...actual.files.entries()].sort().map(([file, sha]) => `${sha}  ${file}`).join("\n")).digest("hex");
  const receipt = {
    schemaVersion: 1, sourceTask: sourceTask ?? referenceTask ?? null, platform: process.platform,
    installedRoot: installed, plugin: { version: identity.version, guid: identity.guid, files: actual.files.size, manifestSha256: digest, symlinks: actual.symlinks },
    expected: { source: packageRoot ? "package" : "reference", version: expectedVersion, files: expectedFiles.size },
    comparison: { ...comparison, matches: comparison.missing.length === 0 && comparison.different.length === 0 },
    scope: "Файлы payload плагина; сертификаты, службы, лицензия и payload→source commit не аттестуются"
  };
  const text = JSON.stringify(receipt, null, 2) + "\n";
  if (out) { await mkdir(path.dirname(out), { recursive: true }); await writeFile(out, text, { flag: "w" }); }
  process.stdout.write(text);
  if (!receipt.comparison.matches) process.exitCode = 1;
}
await main().catch((error: unknown) => { console.error(String(error instanceof Error ? error.message : error)); process.exitCode = 1; });
