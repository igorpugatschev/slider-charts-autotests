// Artifact-only CF guards. Ни replay, ни ownership receipt не запускают Office.
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { mkdir, open, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { strFromU8, unzipSync } from 'fflate';
import { compareSnapshot, type Basis, type Snapshot, type Verdict } from './ms-cf-snapshot-oracle.js';
import { createMsCfFixture, type CfFixtureName } from './ms-cf-fixtures.js';

export type ArtifactBasis = Basis & { sourceSha256: string; offlineProtocol?: 'legacy-direct-receipt-v1' };
export type CfHostBinding={host:'powerpoint'|'excel';pid:number;executable:string};
export type CfHostProof={listenerPid:number;listenerExecutable:string;chain:{pid:number;parentPid:number;executable:string}[]};
/** OS parent chain, а не host query string, связывает CDP с конкретным Office. */
export function assertCfHostAssignment(binding:CfHostBinding,port:number):void{
 if(!['powerpoint','excel'].includes(binding.host)||port!==(binding.host==='powerpoint'?9335:9336)||!Number.isSafeInteger(binding.pid)||binding.pid<1||!path.win32.isAbsolute(binding.executable)||path.win32.basename(binding.executable).toUpperCase()!==(binding.host==='powerpoint'?'POWERPNT.EXE':'EXCEL.EXE'))throw Error('TEST_PRECONDITION: host binding/port');
}
export function assertCfHostBinding(binding:CfHostBinding,port:number,proof:CfHostProof):void{
 assertCfHostAssignment(binding,port);
 if(!proof||!Number.isSafeInteger(proof.listenerPid)||proof.listenerPid<1||path.win32.basename(proof.listenerExecutable).toLowerCase()!=='msedgewebview2.exe'||!Array.isArray(proof.chain)||proof.chain.length<2||proof.chain.length>16)throw Error('TEST_PRECONDITION: listener proof');
 const seen=new Set<number>();for(const [i,item]of proof.chain.entries()){if(!Number.isSafeInteger(item.pid)||item.pid<1||!Number.isSafeInteger(item.parentPid)||item.parentPid<0||seen.has(item.pid)||!path.win32.isAbsolute(item.executable)||i>0&&proof.chain[i-1]!.parentPid!==item.pid)throw Error('TEST_PRECONDITION: owner chain');seen.add(item.pid);}
 const first=proof.chain[0]!,last=proof.chain.at(-1)!;if(first.pid!==proof.listenerPid||!sameCfLocalPath(first.executable,proof.listenerExecutable)||last.pid!==binding.pid||!sameCfLocalPath(last.executable,binding.executable))throw Error('TEST_PRECONDITION: wrong Office owner');
}
export type ArtifactVerdict = Verdict & { savedDocument: 'NOT_RUN' | 'MATCH' | 'MISMATCH' | 'UNQUALIFIED'; nativeExecution: 'NOT_PROVEN_BY_REPLAY'; offline: boolean };
/** Drive-qualified Windows paths нечувствительны к регистру; POSIX/Mac сохраняют его. */
export function sameCfLocalPath(left: string, right: string): boolean {
  const canonical = (value: string) => {
    const slash = value.replace(/\\/g, '/').replace(/^\/(?=[A-Za-z]:\/)/, '');
    return /^[A-Za-z]:\//.test(slash) ? path.win32.normalize(slash).toLowerCase() : path.posix.normalize(slash);
  };
  return typeof left === 'string' && typeof right === 'string' && Boolean(left) && Boolean(right) && canonical(left) === canonical(right);
}
export function isCfInstalledEditorTarget(url: string, editorFile: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'file:' || parsed.host || !editorFile) return false;
    return sameCfLocalPath(decodeURIComponent(parsed.pathname), editorFile);
  } catch { return false; }
}
function record(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw Error('TEST_PRECONDITION: нужен объект');
  return value as Record<string, unknown>;
}
function array(value: unknown): unknown[] { if (!Array.isArray(value)) throw Error('TEST_PRECONDITION: нужен массив'); return value; }
function text(value: unknown): string { if (typeof value !== 'string' || !value.trim()) throw Error('TEST_PRECONDITION: нужна строка'); return value; }
const hash = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
export function makeCfArtifactBasis(manifest: unknown, source: string, chartId: string, offline = false): ArtifactBasis {
  const m = record(manifest), values = array(m.values), colors = array(m.expected_colors), modes = array(m.expected_modes);
  if (!values.length || !values.every(v => typeof v === 'number' && Number.isFinite(v)) || values.length !== colors.length || values.length !== modes.length) throw Error('TEST_PRECONDITION: manifest shape');
  if (!colors.every(c => typeof c === 'string' && /^#[\da-f]{6}$/i.test(c)) || !modes.every(m => ['exact', 'model-only', 'quantization-review'].includes(String(m)))) throw Error('TEST_PRECONDITION: manifest colors/modes');
  if (!Number.isInteger(m.zero_rows) || (m.zero_rows as number) < 0 || !/^[\da-f]{64}$/i.test(text(m.source_sha256))) throw Error('TEST_PRECONDITION: manifest hash/zeroRows');
  return { chartId: text(chartId), sourcePath: path.resolve(text(source)), sourceSha256: text(m.source_sha256), range: text(m.range), values: values as number[], zeroRows: m.zero_rows as number,
    cells: colors.map((color, i) => ({ color, mode: modes[i] })) as Basis['cells'], ...(offline ? { offlineProtocol: 'legacy-direct-receipt-v1' as const } : {}) };
}
function adapt(raw: unknown, basis: ArtifactBasis): Snapshot {
  const r = record(raw);
  if (!Object.hasOwn(r, 'model')) return r as unknown as Snapshot;
  const m = record(r.model), origin = record(r.origin), contexts = record(m.contexts), style = record(contexts.style);
  const offline = basis.offlineProtocol === 'legacy-direct-receipt-v1';
  return {
    readOnly: (r.readOnly === 'direct serialize; no facade cache sync or setters') as true,
    directUnchanged: r.directUnchanged as true, chartId: m.id as string,
    datasets: array(m.datasets).map((entry, i) => {
      const d = record(entry), colors = array(d.colors);
      return { values: d.values as number[], colors: (i === 0 ? r.stored : []) as string[], gradient: style.useGradient as boolean,
        fromTable: colors.length > 0 && colors.every(c => record(array(record(c).colors)[0]).fromTable === true) };
    }),
    links: m.dataLinks as Snapshot['links'],
    primary: { ...origin, visible: origin.visible ?? (offline ? true : undefined), unique: origin.unique ?? (offline ? true : undefined) } as Snapshot['primary'],
    canvas: r.canvas as Snapshot['canvas'], samples: array(r.samples).map(s => { const p = record(s); return { index: p.i ?? p.index, geometry: p.geometry, pixels: p.pixels }; }) as Snapshot['samples']
  };
}
function decodeXml(value: string): string {
  return value.replace(/&(#x[\da-f]+|#\d+|quot|apos|lt|gt|amp);/gi, (_, entity: string) => {
    if (entity.startsWith('#')) return String.fromCodePoint(parseInt(entity.slice(entity[1]?.toLowerCase() === 'x' ? 2 : 1), entity[1]?.toLowerCase() === 'x' ? 16 : 10));
    return ({ quot: '"', apos: "'", lt: '<', gt: '>', amp: '&' } as Record<string, string>)[entity.toLowerCase()]!;
  });
}
function stable(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(stable).join(',') + ']';
  if (value && typeof value === 'object') return '{' + Object.entries(value).sort(([a], [b]) => a < b ? -1 : 1).map(([k, v]) => JSON.stringify(k) + ':' + stable(v)).join(',') + '}';
  return JSON.stringify(value);
}
/** PPTX tags/shape title и XLSX drawing title; одинаковые зеркала допустимы. */
export async function readCfSavedModel(file: string, chartId: string): Promise<Record<string, unknown>> {
  text(chartId);
  const bytes = await readFile(file);
  if (bytes.length > 64 * 1024 * 1024) throw Error('TEST_PRECONDITION: слишком большой OPC');
  const names = new Set<string>();
  const parts = unzipSync(bytes, { filter: part => {
    if (names.has(part.name)) throw Error('TEST_PRECONDITION: duplicate OPC part');
    names.add(part.name);
    if (part.originalSize > 16 * 1024 * 1024) throw Error('TEST_PRECONDITION: oversized OPC part');
    return /^ppt\/(?:tags\/tag\d+|slides\/slide\d+)\.xml$|^xl\/drawings\/drawing\d+\.xml$/.test(part.name);
  } });
  const found = new Map<string, Record<string, unknown>>();
  for (const bytes of Object.values(parts)) {
    const xml = strFromU8(bytes);
    if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw Error('TEST_PRECONDITION: запрещён DTD');
    const candidates = [...xml.matchAll(/\b[\w:.-]+\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map(m => decodeXml(m[1] ?? m[2]!));
    candidates.push(...[...xml.matchAll(/>([^<]+)</g)].map(m => decodeXml(m[1]!)));
    for (const candidate of candidates) {
      if (!candidate.trimStart().startsWith('{')) continue;
      let parsed: unknown;
      try { parsed = JSON.parse(candidate, (_key, value: unknown) => { if (typeof value === 'number' && !Number.isFinite(value)) throw Error('nonfinite model'); return value; }); }
      catch { if (candidate.includes(chartId)) throw Error('TEST_PRECONDITION: повреждён JSON целевой модели'); else continue; }
      const model = record(parsed);
      if (model.id === chartId && Object.hasOwn(model, 'datasets') && Object.hasOwn(model, 'chartType')) found.set(stable(model), model);
    }
  }
  if (found.size !== 1) throw Error('TEST_PRECONDITION: модель отсутствует или неоднозначна');
  return found.values().next().value!;
}
export async function verifyCfArtifact(raw: unknown, basis: ArtifactBasis, document?: string): Promise<ArtifactVerdict> {
  const invalid = (issue: string): ArtifactVerdict => ({ status: 'TEST_PRECONDITION', issues: [issue], coverage: 'RASTER', scope: 'Только предоставленное evidence', savedDocument: 'NOT_RUN', nativeExecution: 'NOT_PROVEN_BY_REPLAY', offline: basis?.offlineProtocol === 'legacy-direct-receipt-v1' });
  let snapshot: Snapshot;
  try {
    if (!/^[\da-f]{64}$/i.test(text(basis.sourceSha256)) || hash(await readFile(text(basis.sourcePath))).toLowerCase() !== basis.sourceSha256.toLowerCase()) return invalid('source file hash');
    const receiptHash = record(raw).sourceSha256;
    if (receiptHash !== undefined && text(receiptHash).toLowerCase() !== basis.sourceSha256.toLowerCase()) return invalid('receipt source hash');
    snapshot = adapt(raw, basis);
  } catch { return invalid('malformed evidence/basis or unavailable source'); }
  const result: ArtifactVerdict = { ...compareSnapshot(snapshot, basis), savedDocument: 'NOT_RUN', nativeExecution: 'NOT_PROVEN_BY_REPLAY', offline: basis.offlineProtocol === 'legacy-direct-receipt-v1' };
  if (document) {
    try {
      const saved = await readCfSavedModel(document, basis.chartId), model = record(record(raw).model);
      for (const candidate of [saved, model]) {
        if (!Object.hasOwn(candidate, 'datasets') || !Object.hasOwn(candidate, 'dataLinks') || !Object.hasOwn(record(candidate.contexts), 'colorCells')) throw Error('saved model required fields');
      }
      const equal = isDeepStrictEqual(saved.datasets, model.datasets) && isDeepStrictEqual(record(saved.contexts).colorCells, record(model.contexts).colorCells) && isDeepStrictEqual(saved.dataLinks, model.dataLinks);
      result.savedDocument = equal ? 'MATCH' : 'MISMATCH';
      if (!equal) { result.status = 'TEST_PRECONDITION'; result.issues.push('snapshot не соответствует сохранённому документу'); }
    } catch { result.savedDocument = 'UNQUALIFIED'; result.status = 'TEST_PRECONDITION'; result.issues.push('saved model unqualified'); }
  }
  return result;
}
/** Pure ownership receipt contract; значения должны быть получены native seam, не выдуманы. */
export function assertCfOwnership(expected: unknown, actual: unknown): void {
  const e = record(expected), a = record(actual);
  for (const v of [e, a]) if (!['excel', 'powerpoint'].includes(String(v.host)) || !Number.isInteger(v.pid) || (v.pid as number) <= 0 || !Number.isFinite(Date.parse(text(v.startedUtc))) || !/Z$|[+-]\d\d:\d\d$/.test(text(v.startedUtc)) || !text(v.document) || !text(v.chartId)) throw Error('TEST_PRECONDITION: ownership fields');
  if (e.host !== a.host || e.pid !== a.pid || Date.parse(text(e.startedUtc)) !== Date.parse(text(a.startedUtc)) || !sameCfLocalPath(text(e.document), text(a.document)) || e.chartId !== a.chartId || a.unique !== true || a.windowPid !== a.pid) throw Error('TEST_PRECONDITION: ownership mismatch');
}
export async function runCfArtifactCommand(argv: string[]): Promise<number> {
  try {
    const command = argv[0], args = new Map<string, string>();
    for (let i = 1; i < argv.length; i += 2) {
      if (!argv[i]?.startsWith('--') || !argv[i + 1] || args.has(argv[i]!)) throw Error('TEST_PRECONDITION: CLI args');
      args.set(argv[i]!, argv[i + 1]!);
    }
    const get = (name: string) => text(args.get('--' + name));
    const output = get('output');
    if (command === 'prepare') {
      await mkdir(path.dirname(path.resolve(output)), { recursive: true });
      const destination = output.replace(/\.xlsx$/i, '.manifest.json');
      if (destination === output) throw Error('TEST_PRECONDITION: output extension');
      const manifest = await open(destination, 'wx');
      try { await manifest.writeFile(JSON.stringify(await createMsCfFixture(get('case') as CfFixtureName, output), null, 2) + '\n', 'utf8'); }
      finally { await manifest.close(); }
      return 0;
    }
    if (command !== 'verify') throw Error('TEST_PRECONDITION: CLI command');
    const parse = async (file: string) => JSON.parse((await readFile(file, 'utf8')).replace(/^\uFEFF/, '')) as unknown;
    const basis = makeCfArtifactBasis(await parse(get('manifest')), get('source'), get('chart-id'), args.get('--legacy-offline') === 'true');
    const result = await verifyCfArtifact(await parse(get('receipt')), basis, args.get('--document'));
    await mkdir(path.dirname(path.resolve(output)), { recursive: true });
    await writeFile(output, JSON.stringify(result, null, 2) + '\n', { flag: 'wx' });
    return { PASS: 0, FAIL: 1, TEST_PRECONDITION: 2, QUANTIZATION_REVIEW: 3 }[result.status];
  } catch { return 2; }
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) process.exitCode = await runCfArtifactCommand(process.argv.slice(2));
