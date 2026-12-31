/**
 * Чтение моделей диаграмм Slider Diagram из сохранённого документа Office.
 *
 * Модель хранится в пакете дважды: в атрибуте title фигуры и в пользовательской
 * метке SLIDER_CHART_DATA (`ppt/tags/tagN.xml` для PowerPoint, `xl/tags/tagN.xml`
 * для Excel). Это независимый от редактора источник для оракула: сохранили
 * документ — читаем фактическое состояние модели.
 *
 *   node scripts/ms-office/read-document-models.mjs --file <pptx|xlsx> --out <json>
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { inflateRawSync } from "node:zlib";

function parseArguments(argv) {
  const options = { file: null, out: null };
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === "--file") { options.file = argv[++index]; }
    else if (argv[index] === "--out") { options.out = argv[++index]; }
    else throw new Error(`UNKNOWN_FLAG: ${argv[index]}`);
  }
  if (!options.file) throw new Error("--file is required");
  return options;
}

/** Минимальный разбор zip: центральный каталог + inflate записей. */
function readZipEntries(buffer) {
  const entries = new Map();
  let eocd = -1;
  for (let offset = buffer.length - 22; offset >= 0; offset -= 1) {
    if (buffer.readUInt32LE(offset) === 0x06054b50) { eocd = offset; break; }
  }
  if (eocd < 0) throw new Error("ZIP_EOCD_NOT_FOUND");
  const count = buffer.readUInt16LE(eocd + 10);
  let pointer = buffer.readUInt32LE(eocd + 16);
  for (let index = 0; index < count; index += 1) {
    if (buffer.readUInt32LE(pointer) !== 0x02014b50) throw new Error("ZIP_CENTRAL_DIRECTORY_BROKEN");
    const method = buffer.readUInt16LE(pointer + 10);
    const compressedSize = buffer.readUInt32LE(pointer + 20);
    const nameLength = buffer.readUInt16LE(pointer + 28);
    const extraLength = buffer.readUInt16LE(pointer + 30);
    const commentLength = buffer.readUInt16LE(pointer + 32);
    const localOffset = buffer.readUInt32LE(pointer + 42);
    const name = buffer.toString("utf8", pointer + 46, pointer + 46 + nameLength);
    const localNameLength = buffer.readUInt16LE(localOffset + 26);
    const localExtraLength = buffer.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    const raw = buffer.subarray(dataStart, dataStart + compressedSize);
    entries.set(name, method === 0 ? raw : inflateRawSync(raw));
    pointer += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

function decodeEntities(text) {
  return text
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

async function run() {
  const options = parseArguments(process.argv.slice(2));
  const buffer = await readFile(options.file);
  const entries = readZipEntries(buffer);
  const report = { file: options.file, charts: [], tags: [] };

  // Карта tagN.xml -> модель
  const tagModels = new Map();
  for (const [name, data] of entries) {
    if (!/(^|\/)(ppt|xl)\/tags\/tag\d+\.xml$/.test(name)) continue;
    const xml = data.toString("utf8");
    const match = xml.match(/name="SLIDER_CHART_DATA"\s+val="([\s\S]*?)"\s*\/>/);
    if (!match) continue;
    try {
      const model = JSON.parse(decodeEntities(match[1]));
      tagModels.set(name, model);
    } catch { /* не модель диаграммы */ }
  }

  // Карта slideN.xml / sheetN -> tag через relationship и title фигуры
  for (const [name, data] of entries) {
    const isSlide = /^ppt\/slides\/slide\d+\.xml$/.test(name);
    const isSheetDrawing = /^xl\/drawings\/drawing\d+\.xml$/.test(name);
    if (!isSlide && !isSheetDrawing) continue;
    const xml = data.toString("utf8");
    const titles = [...xml.matchAll(/title="([\s\S]*?)"/g)].map((item) => decodeEntities(item[1]));
    for (const title of titles) {
      if (!title.startsWith("{")) continue;
      try {
        const model = JSON.parse(title);
        report.charts.push({ container: name, id: model.id, chartType: model.chartType, model });
      } catch { /* не JSON-модель */ }
    }
  }

  report.tags = [...tagModels.entries()].map(([name, model]) => ({ container: name, id: model.id, chartType: model.chartType }));
  for (const tag of tagModels.values()) {
    if (report.charts.some((chart) => chart.id === tag.id)) continue;
    report.charts.push({ container: "tag", id: tag.id, chartType: tag.chartType, model: tag });
  }
  report.ok = report.charts.length > 0;

  const text = JSON.stringify(report, null, 2);
  if (options.out) {
    await mkdir(path.dirname(path.resolve(options.out)), { recursive: true });
    await writeFile(options.out, `${text}\n`);
  }
  console.log(JSON.stringify({ ok: report.ok, charts: report.charts.map((chart) => ({ container: chart.container, id: chart.id, chartType: chart.chartType })) }, null, 2));
  process.exitCode = report.ok ? 0 : 1;
}

await run().catch((error) => {
  console.log(JSON.stringify({ ok: false, reason: "READER_ERROR", error: String(error) }, null, 2));
  process.exitCode = 1;
});
