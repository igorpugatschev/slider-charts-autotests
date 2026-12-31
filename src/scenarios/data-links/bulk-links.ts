import { inspectSliderShapes } from '../../ooxml/pptx-inspector.js';

export interface BulkInput {
  sheet: string; range: string; cell: string; before: number; after: number;
  books: {rows: number; names: number; slides: number}[];
}
export interface LinkSnapshot {
  slide: number; source: string; sheet: string; range: string; value: number;
}
export interface LinksAdapter {
  prepare(input: BulkInput): Promise<{sources: string[]; initial: LinkSnapshot[]}>;
  replace(input: BulkInput): Promise<void>;
  updateAll(): Promise<number>;
  saveAndRead(): Promise<LinkSnapshot[]>;
  reopenAndRead(): Promise<LinkSnapshot[]>;
  close(): Promise<void>;
}

export async function readBulkSlides(file: string): Promise<LinkSnapshot[]> {
  return (await inspectSliderShapes(file)).map(({slideNumber,model}) => {
    const links = model.dataLinks;
    const values = Array.isArray(model.datasets) && model.datasets[0]?.values;
    if (!Array.isArray(links) || links.length !== 1 || !Array.isArray(values))
      throw Error(`Неполная модель на слайде ${slideNumber}`);
    const {path:source,sheet,range} = links[0];
    if (![source,sheet,range].every(v=>typeof v==='string' && v) || !Number.isFinite(values[0]))
      throw Error(`Неполная связь на слайде ${slideNumber}`);
    return {slide:slideNumber, source, sheet, range, value:values[0]};
  });
}

function expectedSources(input: BulkInput, sources: string[]) {
  if (input.cell !== 'B2' || input.range !== 'A1:J10' || !sources.length ||
      sources.length !== input.books.length || new Set(sources).size !== sources.length ||
      sources.some(s=>!s.trim()) || input.before === input.after)
    throw Error('Неверное описание источников FB-21196-04');
  return input.books.flatMap(({slides},i) => {
    if (!Number.isSafeInteger(slides) || slides < 1) throw Error('Неверное число слайдов');
    return Array<string>(slides).fill(sources[i]!);
  });
}

export function linkErrors(input: BulkInput, sources: string[], rows: LinkSnapshot[], value: number): number[] {
  const expected = expectedSources(input,sources);
  const seen = new Set<number>(), bad = new Set<number>();
  for (const row of rows) {
    if (seen.has(row.slide) || row.source !== expected[row.slide-1] || row.value !== value ||
        row.sheet !== input.sheet || row.range !== input.range) bad.add(row.slide);
    seen.add(row.slide);
  }
  expected.forEach((_,i)=>{ if (!seen.has(i+1)) bad.add(i+1); });
  return [...bad].sort((a,b)=>a-b);
}

export async function runBulkLinks(adapter: LinksAdapter, input: BulkInput): Promise<void> {
  let failure: unknown;
  try {
    const {sources,initial} = await adapter.prepare(input);
    const before = linkErrors(input,sources,initial,input.before);
    if (before.length) throw Error(`До обновления: ${before}`);
    await adapter.replace(input);
    const current = await adapter.updateAll();
    const saved = linkErrors(input,sources,await adapter.saveAndRead(),input.after);
    const reopened = linkErrors(input,sources,await adapter.reopenAndRead(),input.after);
    if (current !== initial.length || saved.length || reopened.length)
      throw Error(`Актуальны ${current}/${initial.length}; ошибки после сохранения: ${saved}; после открытия: ${reopened}`);
  } catch (error) {
    failure = error;
    throw error;
  } finally {
    try { await adapter.close(); }
    catch (error) {
      if (failure !== undefined) throw new AggregateError([failure,error],'Ошибка сценария и очистки');
      throw error;
    }
  }
}
