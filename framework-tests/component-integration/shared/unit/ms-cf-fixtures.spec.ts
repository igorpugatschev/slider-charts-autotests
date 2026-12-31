import { expect, test } from '@playwright/test';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { strFromU8, unzipSync } from 'fflate';
import { CF_BASE, MS_CF_FIXTURES, createMsCfFixture, validateMsCfFixture, type CfFixtureName } from '../../../../src/desktop-office/ms-cf-fixtures.js';

async function isolated<T>(run: (directory: string) => Promise<T>): Promise<T> {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'ms-cf-unit-'));
  const resolved = path.resolve(directory);
  if (path.dirname(resolved) !== path.resolve(os.tmpdir()) || !path.basename(resolved).startsWith('ms-cf-unit-')) throw Error('Неверная область cleanup');
  try { return await run(directory); }
  finally {
    await rm(resolved, { recursive: true, force: true });
  }
}

test('Каталоги async: детерминизм, hash, настоящие нули, fg+bg, OOXML reader', async () => {
  const results = await Promise.allSettled((Object.keys(MS_CF_FIXTURES) as CfFixtureName[]).map(name => isolated(async directory => {
    const files = [path.join(directory, 'a.xlsx'), path.join(directory, 'b.xlsx')];
    const manifests = await Promise.all(files.map(file => createMsCfFixture(name, file)));
    const bytes = await Promise.all(files.map(file => readFile(file)));
    expect(bytes[0]).toEqual(bytes[1]); expect(manifests[0]).toEqual(manifests[1]);
    const manifest = manifests[0]!;
    expect(manifest.source_sha256).toBe(createHash('sha256').update(bytes[0]!).digest('hex'));
    expect(manifest.status).toBe('NATIVE_NOT_RUN');
    const workbook = new ExcelJS.Workbook(); await workbook.xlsx.readFile(files[0]!);
    const sheet = workbook.getWorksheet('Данные')!;
    expect(sheet.rowCount).toBe(4);
    expect(manifest.values.map((_, i) => sheet.getCell(2, i + 2).value)).toEqual(manifest.values);
    for (const row of [3, 4]) expect(manifest.values.map((_, i) => sheet.getCell(row, i + 2).value)).toEqual(manifest.values.map(() => 0));
    const zip = unzipSync(bytes[0]!), xml = strFromU8(zip['xl/worksheets/sheet1.xml']!), styles = strFromU8(zip['xl/styles.xml']!);
    expect(xml).toContain(`ref="${manifest.range}"`); expect(xml).not.toMatch(/<f[\s>]/);
    for (const fill of styles.match(/<patternFill\b[\s\S]*?<\/patternFill>/g) ?? []) {
      if (fill.includes('patternType="solid"')) {
        const fg = fill.match(/<fgColor rgb="([A-F\d]+)"\/>/)?.[1];
        expect(fg).toBeTruthy(); expect(fill).toContain(`<bgColor rgb="${fg}"/>`);
      }
    }
    expect(manifest.expected_colors).toHaveLength(manifest.values.length);
    expect(manifest.expected_modes).toHaveLength(manifest.values.length);
  })));
  expect(results.map(r => r.status)).toEqual(Array(4).fill('fulfilled'));
  for (const result of results) if (result.status === 'rejected') throw result.reason;
});

test('Inclusive и strict average имеют разные metadata и независимый literal', async () => isolated(async directory => {
  const file = path.join(directory, 'extra.xlsx'), m = await createMsCfFixture('extra12', file);
  expect(m.expected_colors).toEqual([CF_BASE, CF_BASE, '#FF0000', CF_BASE, CF_BASE, '#FF0000', CF_BASE, '#FF0000', '#FF0000', '#FF0000', '#FF0000', CF_BASE]);
  const xml = strFromU8(unzipSync(await readFile(file))['xl/worksheets/sheet1.xml']!);
  expect(xml).toMatch(/sqref="H2:J2"[\s\S]*?equalAverage="1"/);
  expect(xml).toMatch(/sqref="E2:G2"[\s\S]*?equalAverage="0"/);
}));

test('Числовые anchors0/4/10, минимум7категорий и padding model-only', async () => isolated(async directory => {
  const file = path.join(directory, 'scale.xlsx'), m = await createMsCfFixture('custom-scale', file);
  expect(m.values).toEqual([2, 4, 8, 0, 0, 0, 0]); expect(m.range).toBe('A1:H4');
  expect(m.expected_colors.slice(0, 3)).toEqual(['#007F80', '#00FF00', '#A95600']);
  expect(m.expected_modes.slice(3)).toEqual(Array(4).fill('model-only'));
  const xml = strFromU8(unzipSync(await readFile(file))['xl/worksheets/sheet1.xml']!);
  expect(xml).toContain('<cfvo type="num" val="0"/><cfvo type="num" val="4"/><cfvo type="num" val="10"/>');
}));

test('Percent/ties/zero/1LSB/font-only stop сохраняют квалифицированные границы', async () => isolated(async directory => {
  const file = path.join(directory, 'edges.xlsx'), m = await createMsCfFixture('edges20', file);
  expect(m.expected_colors.slice(15)).toEqual(['#000000', '#7F7F7F', '#FFFFFF', '#FF0000', '#FF0000']);
  expect(m.expected_modes.slice(15, 17)).toEqual(['model-only', 'quantization-review']);
  const xml = strFromU8(unzipSync(await readFile(file))['xl/worksheets/sheet1.xml']!);
  expect(xml).toContain('percent="1" rank="10"'); expect(xml).toContain('percent="1" rank="34"');
  expect(xml).toContain('stopIfTrue="1"'); expect(xml).toContain('stopIfTrue="0"');
}));

test('Повторная запись и одновременные writers не перезаписывают источник', async () => isolated(async directory => {
  const file = path.join(directory, 'race.xlsx');
  const results = await Promise.allSettled([createMsCfFixture('extra12', file), createMsCfFixture('extra12', file)]);
  expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
  expect(results.filter(r => r.status === 'rejected')).toHaveLength(1);
  const before = await readFile(file);
  await expect(createMsCfFixture('extra12', file)).rejects.toThrow();
  expect(await readFile(file)).toEqual(before);
}));

test('Неизвестный case, extension и нечисловые/неконечные входы отвергаются', async () => isolated(async directory => {
  await expect(createMsCfFixture('unknown' as CfFixtureName, path.join(directory, 'a.xlsx'))).rejects.toThrow('FIXTURE_INVALID');
  await expect(createMsCfFixture('extra12', path.join(directory, 'a.json'))).rejects.toThrow('FIXTURE_INVALID');
  for (const value of [true, '5', NaN, Infinity, -Infinity]) {
    const c = structuredClone(MS_CF_FIXTURES.extra12); c.values[0] = value as number;
    expect(() => validateMsCfFixture(c)).toThrow('конечные числа');
  }
  const c = structuredClone(MS_CF_FIXTURES.extra12); c.colors.pop();
  expect(() => validateMsCfFixture(c)).toThrow('размер');
}));
