import { createHash } from "node:crypto";
import { access, readFile, realpath } from "node:fs/promises";
import path from "node:path";
import os from "node:os";

interface Asset { path: string; sha256: string }
interface Service { kind: string; sha256: string; packageSha256: string; packageVersion: string }
interface Reference {
  schemaVersion: number;
  /** Необязательная метка происхождения; не задаёт identity. */
  sourceTask?: number;
  r7PackageSha256: string;
  plugin: { version: string; guid: string; files: Asset[] };
  services: Service[];
}

const isSha256 = (value: unknown): value is string => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
const isValidSourceTask = (value: unknown): boolean => value === undefined ||
  typeof value === "number" && Number.isSafeInteger(value) && value > 0;

function assertReference(reference: Reference): void {
  if (reference.schemaVersion !== 1 || !isValidSourceTask(reference.sourceTask) || !isSha256(reference.r7PackageSha256) ||
      !Array.isArray(reference.plugin?.files) || !reference.plugin.files.length || !reference.plugin.version ||
      !Array.isArray(reference.services) || !reference.services.length) throw new Error("MAC_PAYLOAD_REFERENCE_INVALID");
  assertAssets(reference.plugin.files);
  assertServices(reference.services);
}

function assertAssets(files: Asset[]): void {
  const seen = new Set<string>();
  for (const asset of files) {
    if (typeof asset.path !== "string" || !asset.path || asset.path.includes("\\") || path.posix.isAbsolute(asset.path) ||
        asset.path.split("/").some(part => !part || part === "." || part === "..") || seen.has(asset.path) ||
        /(^|\/)(\.env(?:\..*)?|auth\.json|.*(?:secret|token).*|.*\.(?:key|pem))$/i.test(asset.path) || !isSha256(asset.sha256)) {
      throw new Error("MAC_PAYLOAD_ASSET_INVALID");
    }
    seen.add(asset.path);
  }
}

function assertServices(services: Service[]): void {
  for (const item of services) {
    if (!isSha256(item.sha256) || !isSha256(item.packageSha256) || !["r7", "ms"].includes(item.kind)) {
      throw new Error("MAC_PAYLOAD_SERVICE_REFERENCE_INVALID");
    }
  }
}

async function matchAssets(root: string, files: Asset[]) {
  let matched = 0;
  const missing: string[] = [], different: string[] = [];
  for (const asset of files) {
    try {
      const target = await realpath(path.join(root, asset.path));
      const relative = path.relative(root, target);
      if (relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
        throw new Error("MAC_PAYLOAD_SYMLINK_ESCAPE");
      }
      if (sha256(await readFile(target)) === asset.sha256) matched++;
      else different.push(asset.path);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      missing.push(asset.path);
    }
  }
  return { matched, missing, different };
}

const sharedServiceExecutable = "/Library/Application Support/SliderDiagram/runtime/slider-diagram-macos";
const legacyServiceExecutable = "/Applications/SliderDiagram/slider-diagram-macos";

// Новая установка держит общий server binary в /Library, старая — в /Applications.
async function resolveServiceExecutable(explicit?: string): Promise<string> {
  if (explicit) return explicit;
  if (process.env.SLIDER_MAC_SERVICE_EXECUTABLE) return process.env.SLIDER_MAC_SERVICE_EXECUTABLE;
  try {
    await access(sharedServiceExecutable);
    return sharedServiceExecutable;
  } catch {
    return legacyServiceExecutable;
  }
}

export async function verifyMacPayload(referencePath: string, roots: {
  pluginRoot?: string; serviceExecutable?: string;
} = {}) {
  const pluginRoot = roots.pluginRoot ?? path.join(os.homedir(), "Library/Application Support/ru.nkt.r7-office-signature/data/sdkjs-plugins/{CBDE4269-B6EB-4EDE-82F4-0DC75A77D64E}");
  const serviceExecutable = await resolveServiceExecutable(roots.serviceExecutable);
  const reference = JSON.parse(await readFile(referencePath, "utf8")) as Reference;
  assertReference(reference);
  const root = await realpath(pluginRoot);
  const { matched, missing, different } = await matchAssets(root, reference.plugin.files);
  const serviceSha256 = sha256(await readFile(serviceExecutable));
  const serviceSource = reference.services.find(item => item.sha256 === serviceSha256);
  return {
    sourceTask: reference.sourceTask ?? null, r7PackageSha256: reference.r7PackageSha256,
    plugin: { version: reference.plugin.version, expected: reference.plugin.files.length, matched, missing, different,
      matches: matched === reference.plugin.files.length },
    service: { sha256: serviceSha256, matchesKnownPackage: Boolean(serviceSource), source: serviceSource ?? null },
    scope: "Файлы плагина и общий server binary; сертификаты, настройки и payload→source commit не аттестованы"
  };
}

function sha256(value: Buffer): string { return createHash("sha256").update(value).digest("hex"); }
