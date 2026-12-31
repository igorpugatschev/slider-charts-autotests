import { strToU8 } from 'fflate';
import { createHash } from 'node:crypto';
import { mkdtemp,readFile,rm,writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { type ArtifactBasis } from "../../../src/desktop-office/ms-cf-artifact-verifier.js";


export async function isolated<T>(run: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'cf-artifact-')), resolved = path.resolve(dir);
  if (path.dirname(resolved) !== path.resolve(os.tmpdir()) || !path.basename(resolved).startsWith('cf-artifact-')) throw Error('cleanup path');
  try { return await run(dir); } finally { await rm(resolved, { recursive: true, force: true }); }
}
export async function fixture(dir: string) {
  const source = path.join(dir, 'source.xlsx'); await writeFile(source, 'независимый источник');
  const basis: ArtifactBasis = { chartId: 'owned', sourcePath: source, sourceSha256: createHash('sha256').update(await readFile(source)).digest('hex'), range: 'A1:B4', values: [5], zeroRows: 2, cells: [{ color: '#FF0000', mode: 'exact' }] };
  const actual = { readOnly: true, directUnchanged: true, chartId: 'owned', datasets: [{ values: [5], colors: ['#FF0000'], fromTable: true, gradient: false }, { values: [0] }, { values: [0] }], links: [{ path: source, range: 'A1:B4' }], primary: { datasetIndex: 0, isSystem: false, visible: true, unique: true }, canvas: { width: 100, height: 100, chartWidth: 100, chartHeight: 100 }, samples: [{ index: 0, geometry: { left: 0, right: 90, top: 0, bottom: 90 }, pixels: [20, 30, 40].map(x => ({ x, y: 50, rgba: [255, 0, 0, 255] })) }] };
  return { basis, actual };
}
export const encode = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export const xml = (m: unknown) => strToU8(`<root model="${encode(JSON.stringify(m))}"/>`);

export const owner = { host: 'excel', pid: 123, startedUtc: '2026-10-20T00:00:00Z', document: 'C:/own/book.xlsx', chartId: 'owned' };