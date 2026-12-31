
import { expect,test } from '@playwright/test';
import { strToU8,zipSync } from 'fflate';
import { createHash } from 'node:crypto';
import { readFile,writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fixture,isolated,xml } from "../../../../shared-tests/shared/unit/ms-cf-artifact-verifier.support.js";
import { makeCfArtifactBasis,readCfSavedModel,runCfArtifactCommand,verifyCfArtifact,type ArtifactBasis } from "../../../../src/desktop-office/ms-cf-artifact-verifier.js";
import { createMsCfFixture } from "../../../../src/desktop-office/ms-cf-fixtures.js";
export function register01(){

test('SourceSHA и receiptSHA квалифицируются до продуктового FAIL', async () => isolated(async dir => {
  const { actual, basis } = await fixture(dir);
  expect((await verifyCfArtifact(actual, basis)).status).toBe('PASS');
  actual.datasets[0]!.colors = ['#123456'];
  expect((await verifyCfArtifact(actual, basis)).status).toBe('FAIL');
  expect((await verifyCfArtifact(actual, { ...basis, sourceSha256: '0'.repeat(64) })).status).toBe('TEST_PRECONDITION');
  expect((await verifyCfArtifact({ ...actual, sourceSha256: '0'.repeat(64) }, basis)).status).toBe('TEST_PRECONDITION');
  await writeFile(basis.sourcePath, 'changed');
  expect((await verifyCfArtifact(actual, basis)).status).toBe('TEST_PRECONDITION');
}));
}

export function register02(){

test('Malformed/missing evidence и unavailable source не становятся багом', async () => isolated(async dir => {
  const { actual, basis } = await fixture(dir);
  const results = await Promise.allSettled([verifyCfArtifact({}, {} as ArtifactBasis), verifyCfArtifact(actual, { ...basis, sourcePath: path.join(dir, 'absent') }), verifyCfArtifact(null, basis)]);
  for (const result of results) { expect(result.status).toBe('fulfilled'); if (result.status === 'fulfilled') { expect(result.value.status).toBe('TEST_PRECONDITION'); expect(result.value.nativeExecution).toBe('NOT_PROVEN_BY_REPLAY'); } }
}));
}

export function register03(){

test('Manifest basis strict shape, exact ID/SHA и отсутствие неявного legacy', async () => isolated(async dir => {
  const source = path.join(dir, 'generated.xlsx'), manifest = await createMsCfFixture('extra12', source);
  const basis = makeCfArtifactBasis(manifest, source, 'owned');
  expect(basis.chartId).toBe('owned'); expect(basis.sourceSha256).toBe(manifest.source_sha256);
  expect(basis.cells[7]).toEqual({ color: '#FF0000', mode: 'exact' }); expect(basis.offlineProtocol).toBeUndefined();
  expect(() => makeCfArtifactBasis({ ...manifest, expected_modes: [] }, source, 'owned')).toThrow('shape');
  expect(() => makeCfArtifactBasis({ ...manifest, values: [true, ...manifest.values.slice(1)] }, source, 'owned')).toThrow('shape');
}));
}

export function register04(){

test('OPC identical mirrors допустимы; conflicting target model отвергается', async () => isolated(async dir => {
  const file = path.join(dir, 'saved.pptx'), model = { id: 'owned', chartType: 'bar', datasets: [] };
  await writeFile(file, zipSync({ 'ppt/tags/tag1.xml': xml(model), 'ppt/slides/slide1.xml': xml({ datasets: [], chartType: 'bar', id: 'owned' }) }));
  expect(await readCfSavedModel(file, 'owned')).toEqual(model);
  await writeFile(file, zipSync({ 'ppt/tags/tag1.xml': xml(model), 'ppt/tags/tag2.xml': xml({ ...model, datasets: [1] }) }));
  await expect(readCfSavedModel(file, 'owned')).rejects.toThrow('неоднозначна');
}));
}

export function register05(){

test('OPC duplicate parts обнаруживаются до unzip dictionary overwrite', async () => isolated(async dir => {
  const file = path.join(dir, 'duplicate.pptx'), model = { id: 'owned', chartType: 'bar', datasets: [] };
  const bytes = Buffer.from(zipSync({ 'ppt/tags/tag1.xml': xml(model), 'ppt/tags/tag2.xml': xml(model) }));
  // Одинаковая длина filename: CRC данных не меняется; меняются local/central names.
  const needle = Buffer.from('ppt/tags/tag2.xml'), replacement = Buffer.from('ppt/tags/tag1.xml');
  for (let offset = bytes.indexOf(needle); offset !== -1; offset = bytes.indexOf(needle, offset + needle.length)) replacement.copy(bytes, offset);
  await writeFile(file, bytes);
  await expect(readCfSavedModel(file, 'owned')).rejects.toThrow('duplicate OPC');
}));
}

export function register06(){

test('XLSX drawing title; отсутствующий ID, damaged target JSON и DTD отвергаются', async () => isolated(async dir => {
  const file = path.join(dir, 'drawing.xlsx'), model = { id: 'owned', chartType: 'bar', datasets: [] };
  await writeFile(file, zipSync({ 'xl/drawings/drawing1.xml': xml(model) }));
  expect(await readCfSavedModel(file, 'owned')).toEqual(model);
  await expect(readCfSavedModel(file, 'other')).rejects.toThrow();
  await writeFile(file, zipSync({ 'xl/drawings/drawing1.xml': strToU8('<root title="{&quot;id&quot;:&quot;owned&quot;,broken}"/>') }));
  await expect(readCfSavedModel(file, 'owned')).rejects.toThrow('JSON');
  await writeFile(file, zipSync({ 'xl/drawings/drawing1.xml': strToU8('<!DOCTYPE root>' + new TextDecoder().decode(xml(model))) }));
  await expect(readCfSavedModel(file, 'owned')).rejects.toThrow('DTD');
}));
}

export function register07(){

test('Saved document match/mismatch независим от текущего snapshot', async () => isolated(async dir => {
  const { actual, basis } = await fixture(dir), file = path.join(dir, 'saved.pptx');
  const model = { id: 'owned', chartType: 'bar', datasets: actual.datasets.map((d, i) => ({ ...d, colors: i === 0 ? [{ colors: [{ fromTable: true }] }] : [] })), contexts: { style: { useGradient: false }, colorCells: [] }, dataLinks: actual.links };
  const raw = { ...actual, readOnly: 'direct serialize; no facade cache sync or setters', model, origin: actual.primary, stored: ['#FF0000'] };
  await writeFile(file, zipSync({ 'ppt/tags/tag1.xml': xml(model) }));
  expect((await verifyCfArtifact(raw, basis, file)).savedDocument).toBe('MATCH');
  await writeFile(file, zipSync({ 'ppt/tags/tag1.xml': xml({ ...model, dataLinks: [] }) }));
  const mismatch = await verifyCfArtifact(raw, basis, file);
  expect(mismatch.savedDocument).toBe('MISMATCH'); expect(mismatch.status).toBe('TEST_PRECONDITION');
  await writeFile(file, zipSync({ 'ppt/tags/tag1.xml': xml({ ...model, contexts: { style: { useGradient: false } } }) }));
  expect((await verifyCfArtifact(raw, basis, file)).savedDocument).toBe('UNQUALIFIED');
}));
}

export function register08(){

test('Prepare CLI создаёт parent/manifest и отказывает повторной записи', async () => isolated(async dir => {
  const file = path.join(dir, 'own/nested/source.xlsx'), args = ['prepare', '--case', 'extra12', '--output', file];
  expect(await runCfArtifactCommand(args)).toBe(0); const before = await readFile(file);
  const manifest = JSON.parse(await readFile(file.replace('.xlsx', '.manifest.json'), 'utf8')) as { source_sha256: string };
  expect(manifest.source_sha256).toBe(createHash('sha256').update(before).digest('hex'));
  expect(await runCfArtifactCommand(args)).toBe(2); expect(await readFile(file)).toEqual(before);
}));
}

export function register12(){

test('Verify CLI пишет replay metadata/exitcode и не перезаписывает evidence', async () => isolated(async dir => {
  const { actual, basis } = await fixture(dir), manifest = path.join(dir, 'basis.json'), receipt = path.join(dir, 'receipt.json'), output = path.join(dir, 'own/result.json');
  await writeFile(manifest, JSON.stringify({ values: basis.values, expected_colors: ['#FF0000'], expected_modes: ['exact'], source_sha256: basis.sourceSha256, range: basis.range, zero_rows: 2 }));
  await writeFile(receipt, JSON.stringify(actual));
  const args = ['verify', '--manifest', manifest, '--receipt', receipt, '--source', basis.sourcePath, '--chart-id', 'owned', '--output', output];
  expect(await runCfArtifactCommand(args)).toBe(0);
  const before = await readFile(output), result = JSON.parse(before.toString()) as { nativeExecution: string; savedDocument: string };
  expect(result.nativeExecution).toBe('NOT_PROVEN_BY_REPLAY'); expect(result.savedDocument).toBe('NOT_RUN');
  expect(await runCfArtifactCommand(args)).toBe(2); expect(await readFile(output)).toEqual(before);
}));
}

export function register13(){

test('Legacy flags требуют явного offline и никогда не доказывают native', async () => isolated(async dir => {
  const { actual, basis } = await fixture(dir);
  const raw = { readOnly: 'direct serialize; no facade cache sync or setters', directUnchanged: true,
    model: { id: 'owned', datasets: [{ values: [5], colors: [{ colors: [{ fromTable: true }] }] }, { values: [0], colors: [] }, { values: [0], colors: [] }], contexts: { style: { useGradient: false } }, dataLinks: actual.links },
    stored: ['#FF0000'], origin: { datasetIndex: 0, isSystem: false }, canvas: actual.canvas, samples: actual.samples };
  expect((await verifyCfArtifact(raw, basis)).status).toBe('TEST_PRECONDITION');
  const result = await verifyCfArtifact(raw, { ...basis, offlineProtocol: 'legacy-direct-receipt-v1' });
  expect(result.status).toBe('PASS'); expect(result.offline).toBe(true); expect(result.nativeExecution).toBe('NOT_PROVEN_BY_REPLAY');
}));
}
