/** Проверка фактических байтов evidence; GUI и product verdict не выполняются. */
import { createHash, randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { copyFile, lstat, mkdir, open, readdir, realpath, writeFile } from "node:fs/promises";
import path from "node:path";

export interface MacEvidenceRun { runId: string; scenarioId: string; artifactRoot: string; startedAt: string }
export interface MacEvidenceReference { path: string; sha256: string }
export interface MacEvidenceExpected extends MacEvidenceRun { host: "R7" | "Excel" | "PowerPoint"; documentPath: string; phase: string }
interface FileEvidence { role: string; path: string; sha256: string; size: number }
interface EvidenceReceipt extends MacEvidenceExpected { schemaVersion: 1; recordedAt: string; files: FileEvidence[] }
const sha = (value: unknown): value is string => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
const invalid = (reason: string): never => { throw new Error(`MAC_EVIDENCE_${reason}`); };
const records = new WeakMap<MacEvidenceRun, Array<{ reference: MacEvidenceReference; expected: MacEvidenceExpected }>>();

function within(root: string, file: string): string {
  if (typeof file !== "string" || !path.isAbsolute(file) || path.resolve(file) !== file) invalid("PATH_INVALID");
  const relative = path.relative(root, file);
  if (!relative || relative.split(path.sep).includes("..") || path.isAbsolute(relative)) invalid("OUTSIDE_WORKSPACE");
  return relative;
}
async function qualifyPath(root: string, file: string): Promise<void> {
  const relative = within(root, file);
  if (await realpath(root) !== root) invalid("ROOT_CHANGED");
  let current = root;
  for (const part of relative.split(path.sep)) {
    current = path.join(current, part);
    if ((await lstat(current)).isSymbolicLink()) invalid("SYMLINK");
  }
  if (await realpath(file) !== file) invalid("SYMLINK");
}

/** O_NONBLOCK не позволяет зависнуть на подменённом FIFO; проверка fd выполняется до read. */
export async function readMacEvidenceFile(root: string, file: string, text = false) {
  await qualifyPath(root, file);
  const beforePath = await lstat(file, { bigint: true });
  if (!beforePath.isFile() || beforePath.nlink !== 1n) invalid("NOT_PRIVATE_FILE");
  const handle = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const before = await handle.stat({ bigint: true });
    const signature = (stat: typeof before) => [stat.dev,stat.ino,stat.size,stat.mtimeNs,stat.ctimeNs,stat.nlink].join(":");
    if (!before.isFile() || signature(beforePath) !== signature(before)) invalid("FILE_CHANGED");
    const limit = text ? 1024 * 1024 : 512 * 1024 * 1024;
    if (before.size > BigInt(limit)) invalid("FILE_TOO_LARGE");
    const digest = createHash("sha256"), chunks: Buffer[] = [];
    const buffer = Buffer.alloc(1024 * 1024);
    let size = 0;
    for (;;) {
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, null);
      if (!bytesRead) break;
      size += bytesRead;
      if (size > limit) invalid("FILE_TOO_LARGE");
      digest.update(buffer.subarray(0, bytesRead));
      if (text) chunks.push(Buffer.from(buffer.subarray(0, bytesRead)));
    }
    await qualifyPath(root, file);
    const after = await handle.stat({ bigint: true }), afterPath = await lstat(file, { bigint: true });
    if (signature(before) !== signature(after) || signature(before) !== signature(afterPath) || BigInt(size) !== before.size) invalid("FILE_CHANGED");
    return { path: file, sha256: digest.digest("hex"), size, mtimeMs: Number(before.mtimeNs / 1_000_000n), text: text ? Buffer.concat(chunks).toString("utf8") : undefined };
  } finally { await handle.close(); }
}
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) invalid("SCHEMA_INVALID");
  return value as Record<string, unknown>;
}
function windowFor(run: MacEvidenceRun, now: number) {
  const start = Date.parse(run.startedAt);
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(run.runId) || !run.scenarioId ||
      !Number.isFinite(start) || start > now || now-start > 24*60*60*1000) invalid("RUN_STALE_OR_INVALID");
  return start;
}
/** Допуск свежести файловых меток времени.
 * Windows записывает mtime по системному таймеру с шагом ~15.6 мс: метка файла, созданного
 * в том же тике, отстаёт от Date.now() на десятки миллисекунд (измерено: до 10 мс).
 * Допуск 1 с покрывает granularity платформы и не меняет смысл окна запуска (24 ч);
 * отклонение часов на час и больше по-прежнему отклоняется.
 * Значение одинаково для всех платформ, чтобы вердикт по общему evidence совпадал
 * на Windows и macOS. */
const FRESHNESS_MARGIN_MS = 1000;
function fresh(mtime: number, start: number, end: number) {
  if (mtime < start-FRESHNESS_MARGIN_MS || mtime > end+FRESHNESS_MARGIN_MS) invalid("FILE_STALE_OR_FUTURE");
}
async function identity(run: MacEvidenceRun, now: number): Promise<number> {
  const start = windowFor(run, now);
  const file = await readMacEvidenceFile(run.artifactRoot, path.join(run.artifactRoot,"case-identity.json"), true);
  fresh(file.mtimeMs, start, now);
  const actual = object(JSON.parse(file.text!));
  for (const name of ["runId","scenarioId","artifactRoot","startedAt"] as const) if (actual[name] !== run[name]) invalid("FOREIGN_IDENTITY");
  return start;
}
function expectedReceipt(value: unknown, expected: MacEvidenceExpected, now: number): EvidenceReceipt {
  const receipt=object(value);
  if (receipt.schemaVersion !== 1) invalid("SCHEMA_INVALID");
  for (const name of ["runId","scenarioId","artifactRoot","startedAt","host","documentPath","phase"] as const)
    if (receipt[name] !== expected[name]) invalid("FOREIGN_RECEIPT");
  within(expected.artifactRoot, expected.documentPath);
  const at=typeof receipt.recordedAt === "string" ? Date.parse(receipt.recordedAt) : NaN;
  if (!Number.isFinite(at) || at<Date.parse(expected.startedAt) || at>now) invalid("RECEIPT_STALE_OR_FUTURE");
  if (!Array.isArray(receipt.files) || !receipt.files.length || receipt.files.length>4096) return invalid("SCHEMA_INVALID");
  const paths=new Set<string>(), roles=new Set<string>();
  for (const value of receipt.files) {
    const file=object(value);
    if (typeof file.role!=="string" || !file.role || typeof file.path!=="string" || !sha(file.sha256) ||
        !Number.isSafeInteger(file.size) || Number(file.size)<0 || paths.has(file.path) || roles.has(file.role)) return invalid("SCHEMA_INVALID");
    within(expected.artifactRoot,file.path);
    paths.add(file.path);roles.add(file.role);
  }
  if (!roles.has("receipt")) invalid("RECEIPT_FILE_REQUIRED");
  return receipt as unknown as EvidenceReceipt;
}
export async function verifyMacEvidenceReceipt(reference: MacEvidenceReference, expected: MacEvidenceExpected) {
  expected=Object.freeze({...expected});
  reference=Object.freeze({...reference});
  const now=Date.now(), start=await identity(expected,now);
  if (!reference || !sha(reference.sha256)) invalid("EXPECTED_HASH_REQUIRED");
  const proof=await readMacEvidenceFile(expected.artifactRoot,reference.path,true);
  if (proof.sha256!==reference.sha256) invalid("RECEIPT_SHA256_MISMATCH");
  const receipt=expectedReceipt(JSON.parse(proof.text!),expected,now), at=Date.parse(receipt.recordedAt);
  fresh(proof.mtimeMs,at,now);
  let total=0;
  for (const file of receipt.files) {
    total+=file.size;if(total>2*1024*1024*1024)invalid("TOTAL_TOO_LARGE");
    if (file.path===reference.path) invalid("SELF_REFERENCE");
    const actual=await readMacEvidenceFile(expected.artifactRoot,file.path,file.role==="receipt");
    fresh(actual.mtimeMs,start,at);
    if (!actual.size && ["receipt","document-snapshot"].includes(file.role)) invalid("EMPTY_FILE");
    if (actual.sha256!==file.sha256 || actual.size!==file.size) invalid("FILE_SHA256_MISMATCH");
    if (file.role==="receipt") {
      // Если producer уже указал identity/time, нельзя переупаковать чужой JSON как новый.
      let raw: unknown;try {raw=JSON.parse(actual.text!);} catch {raw=undefined;}
      if (raw && typeof raw==="object" && !Array.isArray(raw)) {
        const data=raw as Record<string,unknown>;
        for (const name of ["runId","scenarioId","host","documentPath","artifactRoot"] as const)
          if (data[name]!==undefined && data[name]!==expected[name]) invalid("FOREIGN_RECEIPT");
        if (data.evidence_binding!==undefined) {
          const binding=object(data.evidence_binding);
          const bindingExpected={runId:expected.runId,scenarioId:expected.scenarioId,artifactRoot:expected.artifactRoot,
            documentBefore:expected.documentPath,documentAfter:expected.documentPath};
          for (const [name,value] of Object.entries(bindingExpected)) if (binding[name]!==value) invalid("FOREIGN_RECEIPT");
        }
        if (data.capturedAt!==undefined) {
          const captured=typeof data.capturedAt==="number" ? data.capturedAt : Date.parse(String(data.capturedAt));
          if (!Number.isFinite(captured) || captured<start || captured>at) invalid("RECEIPT_STALE_OR_FUTURE");
        }
      }
    }
  }
  // Повторное чтение proof и identity не допускает подмену во время обхода файлов.
  if ((await readMacEvidenceFile(expected.artifactRoot,reference.path)).sha256!==proof.sha256) invalid("FILE_CHANGED");
  await identity(expected,Date.now());
  return { status:"VERIFIED" as const, recordedAt:receipt.recordedAt, files:receipt.files };
}

export async function captureMacEvidence(expected: MacEvidenceExpected, receiptPath: string, snapshotDocument = true): Promise<MacEvidenceReference> {
  expected=Object.freeze({...expected});
  const start=await identity(expected,Date.now());
  const folder=path.join(expected.artifactRoot,"proofs",randomUUID());
  await mkdir(folder,{recursive:true});
  const raw=await readMacEvidenceFile(expected.artifactRoot,receiptPath,true);
  fresh(raw.mtimeMs,start,Date.now());
  const files:FileEvidence[]=[{role:"receipt",path:receiptPath,sha256:raw.sha256,size:raw.size}];
  if (snapshotDocument) {
    const source=await readMacEvidenceFile(expected.artifactRoot,expected.documentPath);
    fresh(source.mtimeMs,start,Date.now());
    const snapshot=path.join(folder,`document${path.extname(expected.documentPath)}`);
    await copyFile(expected.documentPath,snapshot,constants.COPYFILE_EXCL);
    const copied=await readMacEvidenceFile(expected.artifactRoot,snapshot), after=await readMacEvidenceFile(expected.artifactRoot,expected.documentPath);
    if (source.sha256!==copied.sha256 || source.sha256!==after.sha256 || source.size!==copied.size) invalid("FILE_CHANGED");
    files.push({role:"document-snapshot",path:snapshot,sha256:copied.sha256,size:copied.size});
  }
  const proof:EvidenceReceipt={...expected,schemaVersion:1,recordedAt:new Date().toISOString(),files};
  const file=path.join(folder,"receipt.json");
  await writeFile(file,JSON.stringify(proof,null,2),{flag:"wx"});
  const reference={path:file,sha256:(await readMacEvidenceFile(expected.artifactRoot,file)).sha256};
  await verifyMacEvidenceReceipt(reference,expected);
  return reference;
}
export function registerMacEvidence(run: MacEvidenceRun, reference: MacEvidenceReference, expected: MacEvidenceExpected): void {
  const list=records.get(run) ?? [];list.push({reference:Object.freeze({...reference}),expected:Object.freeze({...expected})});records.set(run,list);
}
export async function verifyRecordedMacEvidence(run: MacEvidenceRun) {
  const list=records.get(run) ?? [];
  for (const record of list) await verifyMacEvidenceReceipt(record.reference,record.expected);
  return { status:list.length ? "VERIFIED" : "NOT_TESTED", receipts:list.map(record=>record.reference) };
}


/** Индексирует также screenshots и пользовательские JSON; status/audit создаются после seal. */
export async function sealMacArtifactIndex(run: MacEvidenceRun) {
  const start=await identity(run,Date.now()), files:FileEvidence[]=[];
  let total=0;
  const visit=async(folder:string,depth=0):Promise<void>=>{
    if(depth>32)invalid("DIRECTORY_DEPTH");
    for(const entry of (await readdir(folder,{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name))) {
      const file=path.join(folder,entry.name);
      if(entry.isSymbolicLink())invalid("SYMLINK");
      if(folder===run.artifactRoot && ["artifact-index.json","evidence-verification.json","case-status.json"].includes(entry.name))continue;
      if(entry.isDirectory()){await qualifyPath(run.artifactRoot,file);await visit(file,depth+1);continue;}
      if(!entry.isFile())invalid("NOT_PRIVATE_FILE");
      if(files.length>=4096)invalid("TOO_MANY_FILES");
      const actual=await readMacEvidenceFile(run.artifactRoot,file);fresh(actual.mtimeMs,start,Date.now());
      total+=actual.size;if(total>2*1024*1024*1024)invalid("TOTAL_TOO_LARGE");
      files.push({role:file===path.join(run.artifactRoot,"case-identity.json") ? "receipt" : `artifact-${files.length}`,path:file,sha256:actual.sha256,size:actual.size});
    }
  };
  await visit(run.artifactRoot);
  const expected:MacEvidenceExpected={...run,host:"R7",documentPath:path.join(run.artifactRoot,"case-identity.json"),phase:"workspace-files"};
  const proof:EvidenceReceipt={...expected,schemaVersion:1,recordedAt:new Date().toISOString(),files};
  const file=path.join(run.artifactRoot,"artifact-index.json");
  await writeFile(file,JSON.stringify(proof,null,2),{flag:"wx"});
  const reference={path:file,sha256:(await readMacEvidenceFile(run.artifactRoot,file)).sha256};
  await verifyMacEvidenceReceipt(reference,expected);
  return {reference,expected};
}
