import assert from 'node:assert/strict';
import { test as playwrightTest } from '@playwright/test';
import { compareSnapshot, type Basis, type Snapshot } from '../../../../../src/desktop-office/ms-cf-snapshot-oracle.js';
// Все входы синтетические. Unit PASS не является native PASS.
function fixture(): { actual: Snapshot; basis: Basis } {
  const colors = ['#0000FF', '#00FF00', '#FF0000'];
  return { basis: { chartId: 'owned', sourcePath: 'C:/fixtures/source.xlsx', range: 'A1:D4', values: [2, 4, 8], zeroRows: 2, cells: colors.map(color => ({ color, mode: 'exact' })) }, actual: {
    readOnly: true, directUnchanged: true, chartId: 'owned', datasets: [
      { values: [2, 4, 8], colors, fromTable: true, gradient: false },
      ...[0, 1].map(() => ({ values: [0, 0, 0], colors: [], fromTable: false, gradient: false }))],
    links: [{ path: 'C:/fixtures/source.xlsx', range: 'A1:D4' }], primary: { datasetIndex: 0, isSystem: false, visible: true, unique: true },
    canvas: { width: 120, height: 100, chartWidth: 120, chartHeight: 100 },
    samples: colors.map((color, index) => ({ index, geometry: { left: index * 40, right: index * 40 + 30, top: 10, bottom: 90 }, pixels: [8, 12, 16].map(x => ({ x: index * 40 + x, y: 50, rgba: [...[1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16)), 255] as [number, number, number, number] })) }))
  } };
}
function test(name: string, change: (f: ReturnType<typeof fixture>) => void, expected: string) { playwrightTest(name, () => { const f = fixture(); change(f); assert.equal(compareSnapshot(f.actual, f.basis).status, expected, name); }); }
test('Точное исходное состояние', () => {}, 'PASS');
test('BF40 вместо зелёного при 2/4/8', f => { for (const p of f.actual.samples[1]!.pixels) p.rgba = [0, 191, 64, 255]; }, 'FAIL');
test('Расхождение цвета D', f => { for (const p of f.actual.samples[2]!.pixels) p.rgba = [18, 52, 86, 255]; }, 'FAIL');
test('Расхождение цвета K независимо от модели', f => { for (const p of f.actual.samples[0]!.pixels) p.rgba = [255, 0, 0, 255]; }, 'FAIL');
test('Один LSB требует ревью', f => { f.basis.cells[1]!.mode = 'quantization-review'; for (const p of f.actual.samples[1]!.pixels) p.rgba = [0, 254, 0, 255]; }, 'QUANTIZATION_REVIEW');
test('Один LSB в точном режиме — FAIL', f => { for (const p of f.actual.samples[1]!.pixels) p.rgba = [0, 254, 0, 255]; }, 'FAIL');
test('NaN прямоугольника', f => { f.actual.samples[0]!.geometry.left = NaN; }, 'TEST_PRECONDITION');
test('Выход за bitmap', f => { f.actual.samples[0]!.pixels[0]!.x = 120; }, 'TEST_PRECONDITION');
test('Проба вне сегмента', f => { f.actual.samples[0]!.pixels[0]!.x = 35; }, 'TEST_PRECONDITION');
test('Полупрозрачная проба выделения', f => { f.actual.samples[0]!.pixels[0]!.rgba = [0, 0, 255, 231]; }, 'TEST_PRECONDITION');
test('Неверный origin', f => { f.actual.primary.datasetIndex = 1; }, 'TEST_PRECONDITION');
test('Несовпадение диапазона', f => { f.actual.links[0]!.range = 'A1:C4'; }, 'TEST_PRECONDITION');
test('Несовпадение пути', f => { f.actual.links[0]!.path = 'C:/other.xlsx'; }, 'TEST_PRECONDITION');
test('Чужая диаграмма', f => { f.actual.chartId = 'other'; }, 'TEST_PRECONDITION');
test('Ненулевой контрольный ряд', f => { f.actual.datasets[2]!.values[0] = 1; }, 'TEST_PRECONDITION');
test('Неверный gradient/fromTable', f => { f.actual.datasets[0]!.gradient = true; }, 'TEST_PRECONDITION');
test('Неподтверждённый readonly', f => { f.actual.directUnchanged = false as true; }, 'TEST_PRECONDITION');
test('Только модель без raster', f => { f.basis.cells[0]!.mode = 'model-only'; f.actual.samples[0]!.pixels = []; }, 'PASS');
test('Явный ноль без raster', f => { f.basis.values[0] = 0; f.basis.cells[0]!.mode='model-only'; f.actual.datasets[0]!.values[0] = 0; f.actual.samples[0]!.geometry.bottom = 10; f.actual.samples[0]!.pixels = []; }, 'PASS');
test('Raster нулевого сегмента запрещён', f => { f.basis.values[0] = 0; f.actual.datasets[0]!.values[0] = 0; f.actual.samples[0]!.geometry.bottom = 10; }, 'TEST_PRECONDITION');
test('Stored и pixels 128 против native127', f => { f.basis.cells[1] = {color:'#7F7F7F',mode:'quantization-review'}; f.actual.datasets[0]!.colors[1]='#808080'; for(const p of f.actual.samples[1]!.pixels)p.rgba=[128,128,128,255]; }, 'QUANTIZATION_REVIEW');
test('Базовый цвет вместо красного', f => { f.actual.datasets[0]!.colors[2]='#123456';for(const p of f.actual.samples[2]!.pixels)p.rgba=[18,52,86,255]; }, 'FAIL');
test('Повтор индекса сегмента', f => { f.actual.samples[1]!.index=0; }, 'TEST_PRECONDITION');
test('Повтор координат пробы', f => { f.actual.samples[0]!.pixels[1] = {...f.actual.samples[0]!.pixels[0]!}; }, 'TEST_PRECONDITION');
test('Отсутствующая проба', f => { f.actual.samples[0]!.pixels.pop(); }, 'TEST_PRECONDITION');
test('Пустой путь источника', f => { f.basis.sourcePath=''; }, 'TEST_PRECONDITION');
playwrightTest('Явный объём только модели',()=>{const f=fixture();f.basis.cells.forEach(c=>c.mode='model-only');f.actual.samples.forEach(s=>s.pixels=[]);const result=compareSnapshot(f.actual,f.basis);assert.equal(result.status,'PASS');assert.equal(result.coverage,'MODEL_ONLY');});


playwrightTest('Некорректный basis не выбрасывает исключение',()=>{const f=fixture();assert.equal(compareSnapshot(f.actual,null as unknown as Basis).status,'TEST_PRECONDITION');assert.equal(compareSnapshot(f.actual,{} as Basis).status,'TEST_PRECONDITION');});
test('Ноль без явного model-only отклоняется',f=>{f.basis.values[0]=0;f.actual.datasets[0]!.values[0]=0;f.actual.samples[0]!.pixels=[];f.actual.samples[0]!.geometry.bottom=10;},'TEST_PRECONDITION');
playwrightTest('Явный ноль даёт смешанный объём',()=>{const f=fixture();f.basis.values[0]=0;f.basis.cells[0]!.mode='model-only';f.actual.datasets[0]!.values[0]=0;f.actual.samples[0]!.pixels=[];f.actual.samples[0]!.geometry.bottom=10;const r=compareSnapshot(f.actual,f.basis);assert.equal(r.status,'PASS');assert.equal(r.coverage,'MIXED');});
