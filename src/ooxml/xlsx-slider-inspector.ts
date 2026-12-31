/** Независимый oracle OLE-диаграмм Slider Diagram на листах XLSX; без GUI и продукта. */
import path from 'node:path';
import {readFile} from 'node:fs/promises';
import {strFromU8} from 'fflate';
import {unzipArchive} from './async-archive.js';
import {parseOleModel} from './pptx-inspector.js';
import {parseOoxmlRelationships,readOoxmlAttributes} from './relationships.js';

export interface XlsxSliderShape {
  model: Record<string, unknown>;
  sheetNumber: number;
  storage: 'ole';
  name: string;
}

type Archive = Awaited<ReturnType<typeof unzipArchive>>;

function oleRelationshipTargets(archive: Archive, relationshipPath: string) {
  const bytes = archive[relationshipPath];
  if (!bytes) return new Map<string, string>();
  const targets = new Map<string, string>();
  for (const attributes of parseOoxmlRelationships(strFromU8(bytes), relationshipPath)) {
    if (attributes.Id && attributes.Target && /\/oleObject$/i.test(attributes.Type ?? '')) {
      targets.set(attributes.Id, attributes.Target);
    }
  }
  return targets;
}

function sheetOleShapes(archive: Archive, sheetName: string, sheetNumber: number): XlsxSliderShape[] {
  const targets = oleRelationshipTargets(archive, `xl/worksheets/_rels/sheet${sheetNumber}.xml.rels`);
  if (!targets.size) return [];
  const xml = strFromU8(archive[sheetName]!);
  const shapes: XlsxSliderShape[] = [];
  for (const match of xml.matchAll(/<(?:[a-z]+:)?oleObject\b([^>]*)>/gi)) {
    const attributes = readOoxmlAttributes(match[1]!);
    const relationshipId = attributes['r:id'];
    const target = relationshipId ? targets.get(relationshipId) : undefined;
    if (!relationshipId || !target) continue;
    const entryName = path.posix.normalize(path.posix.join('xl/worksheets', target));
    const binary = archive[entryName];
    if (!binary) throw new Error(`${sheetName}: OLE ${entryName} не найден`);
    const model = parseOleModel(binary, sheetName);
    if (model) shapes.push({ model, sheetNumber, storage: 'ole', name: attributes.name ?? `ole:${relationshipId}` });
  }
  return shapes;
}

export async function inspectXlsxSliderShapes(file: string): Promise<XlsxSliderShape[]> {
  const archive = await unzipArchive(new Uint8Array(await readFile(file)));
  const sheets = Object.keys(archive)
    .map(name => ({ name, match: /^xl\/worksheets\/sheet(\d+)\.xml$/.exec(name) }))
    .filter((entry): entry is { name: string; match: RegExpExecArray } => entry.match !== null)
    .sort((left, right) => Number(left.match[1]) - Number(right.match[1]));
  return sheets.flatMap(sheet => sheetOleShapes(archive, sheet.name, Number(sheet.match[1])));
}

export function savedSheetObservation(shapes: XlsxSliderShape[]) {
  const [shape] = shapes;
  if (shapes.length !== 1 || !shape || shape.storage !== 'ole' || shape.sheetNumber !== 1)
    throw Error('Ожидалась одна OLE-диаграмма на первом листе');
  const datasets = shape.model.datasets as { values?: unknown[] }[] | undefined;
  const value = datasets?.[0]?.values?.[0];
  if (typeof value !== 'number') throw Error('В модели нет числового значения B2');
  return { type: shape.model.chartType as string, value, placement: 'sheet' as const };
}
