// Чистый comparator нормализованного direct-readonly evidence; не GUI и не E2E.
export type Rgba = readonly [number, number, number, number];
export type CellOracle = { color: string; mode: 'exact' | 'model-only' | 'quantization-review' };
export type Snapshot = {
  readOnly: true; directUnchanged: true; chartId: string;
  datasets: { values: number[]; colors: string[]; fromTable: boolean; gradient: boolean }[];
  links: { path: string; range: string }[];
  primary: { datasetIndex: number; isSystem: boolean; visible: boolean; unique: boolean };
  canvas: { width: number; height: number; chartWidth: number; chartHeight: number };
  samples: { index: number; geometry: { left: number; right: number; top: number; bottom: number }; pixels: { x: number; y: number; rgba: Rgba }[] }[];
};
export type Basis = { chartId: string; sourcePath: string; range: string; values: number[]; zeroRows: number; cells: CellOracle[] };
export type Verdict = { status: 'PASS' | 'FAIL' | 'TEST_PRECONDITION' | 'QUANTIZATION_REVIEW'; issues: string[]; coverage: 'RASTER' | 'MODEL_ONLY' | 'MIXED'; scope: string };
const hex = /^#[\da-f]{6}$/i;
const canonicalPath = (s: string) => s.replace(/\\/g, '/'); // Платформа не угадывается; точный путь задаёт вызывающий код.
const rgb = (s: string) => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16));
export function compareSnapshot(actual: Snapshot, basis: Basis): Verdict {
  const invalid: string[] = [], failures: string[] = [], review: string[] = [];
  const check = (ok: boolean, label: string) => { if (!ok) invalid.push(label); };
  const finite = (n: number) => typeof n === 'number' && Number.isFinite(n);
  try {
    check(actual.readOnly === true && actual.directUnchanged === true, 'direct-readonly receipt');
    check(typeof basis.sourcePath === 'string' && basis.sourcePath.trim().length > 0 && typeof basis.range === 'string' && basis.range.trim().length > 0, 'nonempty basis source/scope');
    check(Boolean(basis.chartId) && actual.chartId === basis.chartId, 'owned chart ID');
    check(basis.values.length > 0 && basis.values.every(finite) && basis.cells.length === basis.values.length, 'literal basis shape');
    check(Number.isInteger(basis.zeroRows) && basis.zeroRows >= 0, 'zero row count');
    check(actual.datasets.length === basis.zeroRows + 1, 'dataset count');
    check(actual.links.length === 1 && actual.links[0]!.range === basis.range && canonicalPath(actual.links[0]!.path) === canonicalPath(basis.sourcePath), 'source link scope/path');
    check(actual.primary.datasetIndex === 0 && actual.primary.isSystem === false && actual.primary.visible === true && actual.primary.unique === true, 'unique actual primary origin0');
    for (const [i, row] of actual.datasets.entries()) {
      const expected = i === 0 ? basis.values : basis.values.map(() => 0);
      check(row.values.length === expected.length && row.values.every((n, j) => finite(n) && n === expected[j]), `values row ${i}`);
    }
    const row = actual.datasets[0]!;
    check(row.fromTable === true && row.gradient === false, 'fromTable ON / gradient OFF');
    check(row.colors.length === basis.cells.length && row.colors.every(c => hex.test(c)), 'stored colors shape');
    const { width, height, chartWidth, chartHeight } = actual.canvas;
    check(Number.isInteger(width) && width > 0 && Number.isInteger(height) && height > 0 && finite(chartWidth) && chartWidth > 0 && finite(chartHeight) && chartHeight > 0, 'canvas dimensions');
    const indexes = actual.samples.map(s => s.index);
    check(new Set(indexes).size === indexes.length && indexes.every(i => Number.isInteger(i) && i >= 0 && i < basis.cells.length), 'sample indexes');
    for (const [i, expected] of basis.cells.entries()) {
      check(hex.test(expected.color) && ['exact', 'model-only', 'quantization-review'].includes(expected.mode), `oracle ${i}`);
      if (row.colors[i]?.toUpperCase() !== expected.color.toUpperCase()) {
        const storedDelta = hex.test(row.colors[i] ?? '') && hex.test(expected.color) ? Math.max(...rgb(expected.color).map((n, channel) => Math.abs(n - rgb(row.colors[i]!)[channel]!))) : Infinity;
        if (expected.mode === 'quantization-review' && storedDelta === 1) review.push(`stored one LSB ${i}`);
        else failures.push(`stored color ${i}`);
      }
      const sample = actual.samples.find(s => s.index === i);
      if (basis.values[i] === 0) check(expected.mode === 'model-only', `explicit model-only for zero ${i}`);
      if (basis.values[i] === 0 || expected.mode === 'model-only') {
        check(!sample || sample.pixels.length === 0, `no raster for zero/model-only ${i}`);
        if (basis.values[i] === 0 && sample) check(sample.geometry.top === sample.geometry.bottom, `zero height ${i}`);
        continue;
      }
      check(Boolean(sample), `sample missing ${i}`); if (!sample) continue;
      const g = sample.geometry;
      const validRect = Object.values(g).every(finite) && g.right > g.left && g.bottom > g.top && g.left >= 0 && g.top >= 0 && g.right <= chartWidth && g.bottom <= chartHeight;
      check(validRect, `segment rect ${i}`);
      check(sample.pixels.length === 3 && new Set(sample.pixels.map(p => `${p.x},${p.y}`)).size === 3, `three unique probes ${i}`);
      for (const pixel of sample.pixels) {
        const validPixel = Number.isInteger(pixel.x) && Number.isInteger(pixel.y) && pixel.x >= 0 && pixel.y >= 0 && pixel.x < width && pixel.y < height && pixel.x + .5 > g.left * width / chartWidth && pixel.x + .5 < g.right * width / chartWidth && pixel.y + .5 > g.top * height / chartHeight && pixel.y + .5 < g.bottom * height / chartHeight && pixel.rgba.length === 4 && pixel.rgba.every(n => Number.isInteger(n) && n >= 0 && n <= 255) && pixel.rgba[3] === 255;
        check(validPixel, `opaque interior probe ${i}`); if (!validPixel) continue;
        const delta = Math.max(...rgb(expected.color).map((n, channel) => Math.abs(n - pixel.rgba[channel]!)));
        if (delta) {
          if (expected.mode === 'quantization-review' && delta === 1) review.push(`one LSB ${i}`);
          else failures.push(`raster color ${i}`);
        }
      }
    }
  } catch { invalid.push('malformed evidence/basis'); }
  const coverageCells = Array.isArray(basis?.cells) ? basis.cells : [];
  return { status: invalid.length ? 'TEST_PRECONDITION' : failures.length ? 'FAIL' : review.length ? 'QUANTIZATION_REVIEW' : 'PASS', issues: [...invalid, ...failures, ...review], coverage: coverageCells.length > 0 && coverageCells.every(c => c?.mode === 'model-only') ? 'MODEL_ONLY' : coverageCells.some(c => c?.mode === 'model-only') ? 'MIXED' : 'RASTER', scope: 'Сравнение предоставленного snapshot; native выполнение и сохранение не доказываются' };
}
