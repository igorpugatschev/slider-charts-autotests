// Переносимый вход CF; генерация книги не является native/product PASS.
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { buildMsCfBatchFixtures, msCfBatchCells } from '../fixtures/ms-cf-batch-fixture.js';

export const CF_BASE = '#123456';
const R = '#FF0000', B = '#0000FF', G = '#00FF00';
export type CfFixtureName = 'extra12' | 'edges20' | 'custom-scale' | 'remaining29';
type Mode = 'exact' | 'model-only' | 'quantization-review';
export type CfFixtureCase = { values: number[]; colors: string[]; caseIds: string[]; modes?: Mode[] };
export type CfFixtureManifest = {
  scenario: CfFixtureName; sheet: string; range: string; values: number[]; zero_rows: number;
  control_values: number[][]; expected_colors: string[]; expected_modes: Mode[];
  case_ids: string[]; source_sha256: string; status: 'NATIVE_NOT_RUN'; oracle_basis: string;
};
const ids = (...groups: [string, number][]) => groups.flatMap(([name, count]) => Array<string>(count).fill(name));
const remaining = msCfBatchCells();
export const MS_CF_FIXTURES: Record<CfFixtureName, CfFixtureCase> = {
  extra12: {
    values: [5, 5, 8, 2, 5, 8, 2, 5, 8, 15, 25, 12],
    colors: [CF_BASE, CF_BASE, R, CF_BASE, CF_BASE, R, CF_BASE, R, R, R, R, CF_BASE],
    caseIds: ids(['unique-values', 3], ['above-average-strict', 3], ['above-average-inclusive', 3], ['contains-text-5', 3])
  },
  edges20: {
    values: [2, 5, 8, 2, 5, 8, 2, 5, 8, 2, 5, 8, 9, 9, 7, 0, 5, 10, 5, 5],
    colors: [CF_BASE, CF_BASE, R, CF_BASE, CF_BASE, R, R, R, R, R, CF_BASE, CF_BASE, R, R, CF_BASE, '#000000', '#7F7F7F', '#FFFFFF', R, R],
    caseIds: ids(['top10-percent', 3], ['top34-percent', 3], ['top100-percent', 3], ['bottom10-percent', 3], ['ties-top1', 3], ['two-point-scale', 3], ['font-stop-true', 1], ['font-stop-false', 1]),
    modes: [...Array<Mode>(15).fill('exact'), 'model-only', 'quantization-review', 'exact', 'exact', 'exact']
  },
  'custom-scale': {
    values: [2, 4, 8, 0, 0, 0, 0], colors: ['#007F80', G, '#A95600', CF_BASE, CF_BASE, CF_BASE, CF_BASE],
    caseIds: ids(['custom-numeric-scale', 3], ['padding-outside-scope', 4]),
    modes: ['quantization-review', 'exact', 'quantization-review', ...Array<Mode>(4).fill('model-only')]
  },
  remaining29: { values: remaining.map(c => c.value), colors: remaining.map(c => c.expected), caseIds: remaining.map(c => c.case) }
};
export function validateMsCfFixture(c: CfFixtureCase): void {
  const n = c.values.length;
  if (n < 7 || c.colors.length !== n || c.caseIds.length !== n || (c.modes && c.modes.length !== n)) throw Error('FIXTURE_INVALID: размер каталога');
  if (!c.values.every(v => typeof v === 'number' && Number.isFinite(v))) throw Error('FIXTURE_INVALID: нужны конечные числа');
  if (!c.colors.every(v => /^#[\da-f]{6}$/i.test(v))) throw Error('FIXTURE_INVALID: цвет');
}
function column(n: number): string { let s = ''; while (n) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); } return s; }
const scale = (values: number[], colors: string[]) => `<colorScale>${values.map(v => `<cfvo type="num" val="${v}"/>`).join('')}${colors.map(c => `<color rgb="FF${c.slice(1)}"/>`).join('')}</colorScale>`;
function rules(name: CfFixtureName): { blocks: string; dxfs: string[] } {
  const dxfs: string[] = [];
  const fill = (color: string) => `<fill><patternFill patternType="solid"><fgColor rgb="FF${color.slice(1)}"/><bgColor rgb="FF${color.slice(1)}"/></patternFill></fill>`;
  const rule = (scope: string, kind: string, priority: number, attrs = '', content = '', color: string | null = R, font = false) => {
    const dxf = color ? ` dxfId="${dxfs.length}"` : '';
    if (color) dxfs.push(`<dxf>${font ? `<font><color rgb="FF${color.slice(1)}"/></font>` : fill(color)}</dxf>`);
    return `<conditionalFormatting sqref="${scope}"><cfRule type="${kind}" priority="${priority}"${dxf}${attrs ? ' ' + attrs : ''}>${content}</cfRule></conditionalFormatting>`;
  };
  const chunks: string[] = [];
  if (name === 'extra12') chunks.push(
    rule('B2:D2', 'uniqueValues', 1),
    rule('E2:G2', 'aboveAverage', 2, 'aboveAverage="1" equalAverage="0"'),
    rule('H2:J2', 'aboveAverage', 3, 'aboveAverage="1" equalAverage="1"'),
    rule('K2:M2', 'containsText', 4, 'operator="containsText" text="5"', '<formula>NOT(ISERROR(SEARCH("5",K2)))</formula>')
  );
  if (name === 'custom-scale') chunks.push(rule('B2:D2', 'colorScale', 1, '', scale([0, 4, 10], [B, G, R]), null));
  if (name === 'edges20') {
    for (const [scope, rank, bottom, priority] of [['B2:D2', 10, false, 1], ['E2:G2', 34, false, 2], ['H2:J2', 100, false, 3], ['K2:M2', 10, true, 4]] as const) chunks.push(rule(scope, 'top10', priority, `percent="1" rank="${rank}"${bottom ? ' bottom="1"' : ''}`));
    chunks.push(rule('N2:P2', 'top10', 5, 'rank="1"'), rule('Q2:S2', 'colorScale', 6, '', scale([0, 10], ['#000000', '#FFFFFF']), null));
    for (const [scope, stop, priority] of [['T2', 1, 7], ['U2', 0, 9]] as const) {
      chunks.push(rule(scope, 'cellIs', priority, `stopIfTrue="${stop}" operator="equal"`, '<formula>5</formula>', B, true));
      chunks.push(rule(scope, 'cellIs', priority + 1, 'operator="equal"', '<formula>5</formula>'));
    }
  }
  return { blocks: chunks.join(''), dxfs };
}
async function workbookParts(name: CfFixtureName, c: CfFixtureCase): Promise<Record<string, Uint8Array>> {
  if (name === 'remaining29') {
    // Существующий генератор остаётся единственным источником batch29 rules.
    const temporary = await mkdtemp(path.join(os.tmpdir(), 'ms-cf-port-'));
    const resolved = path.resolve(temporary);
    if (path.dirname(resolved) !== path.resolve(os.tmpdir()) || !path.basename(resolved).startsWith('ms-cf-port-')) throw Error('FIXTURE_INVALID: cleanup path');
    try {
      await buildMsCfBatchFixtures(path.join(temporary, 'batch'));
      const parts = unzipSync(await readFile(path.join(temporary, 'batch/cf-remaining-batch-baseline.xlsx')));
      parts['xl/styles.xml'] = strToU8(strFromU8(parts['xl/styles.xml']!).replace(/(<fgColor rgb="([A-Fa-f\d]+)"\/>)(?!<bgColor)/g, '$1<bgColor rgb="$2"/>'));
      return parts;
    } finally {
      await rm(resolved, { recursive: true, force: true });
    }
  }
  const w = new ExcelJS.Workbook(); w.creator = 'Slider Diagram QA'; w.created = new Date('1980-01-01T00:00:00Z'); w.modified = w.created;
  const sheet = w.addWorksheet('Данные');
  sheet.addRow(['Проверка', ...c.caseIds.map((id, i) => `${id}:${i + 1}`)]);
  sheet.addRow(['Данные', ...c.values]);
  sheet.addRow(['Нулевой ряд 1', ...c.values.map(() => 0)]); sheet.addRow(['Нулевой ряд 2', ...c.values.map(() => 0)]);
  c.values.forEach((_, i) => { sheet.getCell(2, i + 2).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF123456' }, bgColor: { argb: 'FF123456' } }; });
  const parts = unzipSync(new Uint8Array(await w.xlsx.writeBuffer())), cf = rules(name);
  const xml = strFromU8(parts['xl/worksheets/sheet1.xml']!);
  parts['xl/worksheets/sheet1.xml'] = strToU8(xml.replace('<pageMargins', cf.blocks + '<pageMargins'));
  const styles = strFromU8(parts['xl/styles.xml']!);
  parts['xl/styles.xml'] = strToU8(styles.replace(/<dxfs\b[^>]*\/>|<dxfs\b[\s\S]*?<\/dxfs>/, `<dxfs count="${cf.dxfs.length}">${cf.dxfs.join('')}</dxfs>`));
  return parts;
}
/** Async создание нового файла. wx запрещает перезапись и гонку двух writers. */
export async function createMsCfFixture(name: CfFixtureName, output: string): Promise<CfFixtureManifest> {
  if (!Object.hasOwn(MS_CF_FIXTURES, name) || typeof output !== 'string' || path.extname(output).toLowerCase() !== '.xlsx') throw Error('FIXTURE_INVALID: scenario/output');
  const c = structuredClone(MS_CF_FIXTURES[name]); validateMsCfFixture(c);
  const parts = await workbookParts(name, c);
  const sorted = Object.fromEntries(Object.entries(parts).sort(([a], [b]) => a.localeCompare(b, 'en')));
  const bytes = zipSync(sorted, { level: 0, mtime: new Date(1980, 0, 1) });
  await writeFile(output, bytes, { flag: 'wx' });
  return {
    scenario: name, sheet: 'Данные', range: `A1:${column(c.values.length + 1)}4`, values: c.values,
    zero_rows: 2, control_values: [c.values.map(() => 0), c.values.map(() => 0)],
    expected_colors: c.colors, expected_modes: c.modes ?? c.values.map(v => v === 0 ? 'model-only' : 'exact'), case_ids: c.caseIds,
    source_sha256: createHash('sha256').update(bytes).digest('hex'), status: 'NATIVE_NOT_RUN',
    oracle_basis: name === 'remaining29' ? 'Литералы OOXML; новый fg+bg batch29 требует native Excel reference' : 'Независимый Excel DisplayFormat reference 15.10.2026; новая книга NATIVE_NOT_RUN'
  };
}
