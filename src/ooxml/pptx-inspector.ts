import { unzipArchive } from "./async-archive.js";
import path from "node:path";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

import CFB from "cfb";
import { strFromU8 } from "fflate";

import {
  SLIDER_SHAPE_PREFIX,
  type SliderShape
} from "./slider-shape.js";
import {
  readPptxSnapshotEntry,
  type PptxSnapshot
} from "./pptx-snapshot.js";
import {
  parseOoxmlRelationships,
  readOoxmlAttributes
} from "./relationships.js";

export interface SlideImageFingerprint {
  slideNumber: number;
  target: string;
  sha256: string;
}
export async function inspectSliderShapes(
  pptxPath: string
): Promise<SliderShape[]> {
  return inspectSliderShapesArchive(await readLegacyArchive(pptxPath), false);
}
export function inspectSliderShapesFromSnapshot(
  snapshot: PptxSnapshot
): SliderShape[] {
  return inspectSliderShapesArchive(snapshotArchive(snapshot), true);
}

function inspectSliderShapesArchive(
  archive: Record<string, Uint8Array>,
  strict: boolean
): SliderShape[] {
  const slides = Object.keys(archive)
    .map(name => ({ name, match: /^ppt\/slides\/slide(\d+)\.xml$/.exec(name) }))
    .filter((entry): entry is { name: string; match: RegExpExecArray } =>
      entry.match !== null
    )
    .sort((left, right) => Number(left.match[1]) - Number(right.match[1]));
  const result: SliderShape[] = [];

  for (const slide of slides) {
    const slideNumber = Number(slide.match[1]);
    const xml = strFromU8(archive[slide.name]!);
    if (strict) {
      result.push(...readShapesInDocumentOrder(
        archive, xml, slideNumber, slide.name
      ));
    } else {
      result.push(...readLegacyShapes(xml, slideNumber, slide.name));
      result.push(...readOleShapes(
        archive,
        xml,
        slideNumber,
        slide.name
      ));
    }
  }
  return result;
}

export async function inspectSlideImageFingerprints(
  pptxPath: string
): Promise<SlideImageFingerprint[]> {
  return inspectSlideImageFingerprintsArchive(await readLegacyArchive(pptxPath), false);
}

export function inspectSlideImageFingerprintsFromSnapshot(
  snapshot: PptxSnapshot
): SlideImageFingerprint[] {
  return inspectSlideImageFingerprintsArchive(snapshotArchive(snapshot), true);
}

function inspectSlideImageFingerprintsArchive(
  archive: Record<string, Uint8Array>,
  strict: boolean
): SlideImageFingerprint[] {
  const result: SlideImageFingerprint[] = [];
  for (const name of Object.keys(archive).sort()) {
    const match = /^ppt\/slides\/_rels\/slide(\d+)\.xml\.rels$/.exec(name);
    if (!match) continue;
    const xml = strFromU8(archive[name]!);
    const relationships = strict
      ? parseOoxmlRelationships(xml, name)
      : [...xml.matchAll(/<Relationship\b([^>]*)\/?>/g)]
        .map(relationship => readOoxmlAttributes(relationship[1]!));
    for (const attributes of relationships) {
      if (!/\/image$/i.test(attributes.Type ?? "") || !attributes.Target) {
        continue;
      }
      const target = path.posix.normalize(
        path.posix.join("ppt/slides", attributes.Target)
      );
      const bytes = archive[target];
      if (!bytes) throw new Error(`${name}: изображение ${target} не найдено`);
      result.push({
        slideNumber: Number(match[1]),
        target,
        sha256: createHash("sha256").update(bytes).digest("hex")
      });
    }
  }
  return result;
}

function snapshotArchive(snapshot: PptxSnapshot): Record<string, Uint8Array> {
  return Object.fromEntries(snapshot.entryNames.map(name => {
    const bytes = readPptxSnapshotEntry(snapshot, name);
    if (!bytes) throw new Error(`PPTX_SNAPSHOT_ENTRY_MISSING:${name}`);
    return [name, bytes];
  }));
}

async function readLegacyArchive(
  pptxPath: string
): Promise<Record<string, Uint8Array>> {
  return await unzipArchive(new Uint8Array(await readFile(pptxPath)));
}

function readShapesInDocumentOrder(
  archive: Record<string, Uint8Array>,
  slideXml: string,
  slideNumber: number,
  slideName: string
): SliderShape[] {
  const oleMatches = [...slideXml.matchAll(/<p:oleObj\b([^>]*)>/g)];
  const relationships = oleMatches.length > 0
    ? readOleRelationships(archive, slideNumber, slideName)
    : new Map<string, string>();
  const ordered: Array<{ index: number; shape: SliderShape }> = [];
  for (const match of slideXml.matchAll(/<p:cNvPr\b([^>]*)\/?>/g)) {
    const attributes = readOoxmlAttributes(match[1]!);
    const shapeName = attributes.name ?? "";
    if (!shapeName.startsWith(SLIDER_SHAPE_PREFIX) || !attributes.title) continue;
    ordered.push({
      index: match.index,
      shape: toShape(
        parseModel(attributes.title, slideName), slideNumber,
        "legacy-shape", shapeName
      )
    });
  }
  for (const match of oleMatches) {
    const attributes = readOoxmlAttributes(match[1]!);
    const relationshipId = attributes["r:id"];
    if (!relationshipId) throw new Error(`${slideName}: OLE relationship id отсутствует`);
    const target = relationships.get(relationshipId);
    if (!target) throw new Error(`${slideName}: OLE relationship ${relationshipId} не найден`);
    const entryName = path.posix.normalize(path.posix.join("ppt/slides", target));
    const binary = archive[entryName];
    if (!binary) throw new Error(`${slideName}: OLE ${entryName} не найден`);
    const model = parseOleModel(binary, slideName);
    if (!model) continue;
    ordered.push({
      index: match.index,
      shape: toShape(
        model, slideNumber, "ole", attributes.name ?? `ole:${relationshipId}`
      )
    });
  }
  return ordered.sort((left, right) => left.index - right.index)
    .map(entry => entry.shape);
}

function readOleRelationships(
  archive: Record<string, Uint8Array>,
  slideNumber: number,
  slideName: string
): Map<string, string> {
  const relationshipPath = `ppt/slides/_rels/slide${slideNumber}.xml.rels`;
  const relationshipBytes = archive[relationshipPath];
  if (!relationshipBytes) {
    throw new Error(`${slideName}: relationships отсутствуют`);
  }
  const relationships = new Map<string, string>();
  for (const attributes of parseOoxmlRelationships(
    strFromU8(relationshipBytes), relationshipPath
  )) {
    if (attributes.Id && attributes.Target && /\/oleObject$/i.test(
      attributes.Type ?? ""
    )) {
      relationships.set(attributes.Id, attributes.Target);
    }
  }
  return relationships;
}

function readLegacyShapes(
  xml: string,
  slideNumber: number,
  slideName: string
): SliderShape[] {
  const result: SliderShape[] = [];
  for (const match of xml.matchAll(/<p:cNvPr\b([^>]*)\/?>/g)) {
    const attributes = readOoxmlAttributes(match[1]!);
    const shapeName = attributes.name ?? "";
    if (!shapeName.startsWith(SLIDER_SHAPE_PREFIX) || !attributes.title) {
      continue;
    }
    result.push(toShape(
      parseModel(attributes.title, slideName),
      slideNumber,
      "legacy-shape",
      shapeName
    ));
  }
  return result;
}

function readOleShapes(
  archive: Record<string, Uint8Array>,
  slideXml: string,
  slideNumber: number,
  slideName: string
): SliderShape[] {
  const relationshipPath =
    `ppt/slides/_rels/slide${slideNumber}.xml.rels`;
  const relationshipBytes = archive[relationshipPath];
  if (!relationshipBytes) {
    return [];
  }
  const relationships = new Map<string, string>();
  const relationshipXml = strFromU8(relationshipBytes);
  for (const match of relationshipXml.matchAll(/<Relationship\b([^>]*)\/?>/g)) {
    const attributes = readOoxmlAttributes(match[1]!);
    if (attributes.Id && attributes.Target && /oleObject/i.test(
      attributes.Type ?? ""
    )) {
      relationships.set(attributes.Id, attributes.Target);
    }
  }

  const result: SliderShape[] = [];
  for (const match of slideXml.matchAll(/<p:oleObj\b([^>]*)>/g)) {
    const attributes = readOoxmlAttributes(match[1]!);
    const relationshipId = attributes["r:id"];
    const target = relationshipId
      ? relationships.get(relationshipId)
      : undefined;
    if (!target) {
      continue;
    }
    const entryName = path.posix.normalize(
      path.posix.join("ppt/slides", target)
    );
    const binary = archive[entryName];
    if (!binary) {
      throw new Error(`${slideName}: OLE ${entryName} не найден`);
    }
    const model = parseOleModel(binary, slideName);
    if (!model) {
      continue;
    }
    result.push(toShape(
      model,
      slideNumber,
      "ole",
      attributes.name ?? `ole:${relationshipId}`
    ));
  }
  return result;
}

const compoundSignature = Buffer.from("d0cf11e0a1b11ae1", "hex");

function olePayload(binary: Uint8Array): Buffer {
  const bytes = Buffer.from(binary);
  if (!bytes.subarray(0, compoundSignature.length).equals(compoundSignature)) return bytes;
  // В Р-7 секторы Ole10Native могут разделяться служебными секторами FAT.
  const stream = CFB.find(CFB.read(bytes, { type: "buffer" }), "\x01Ole10Native");
  return stream ? Buffer.from(stream.content) : bytes;
}

export function parseOleModel(
  binary: Uint8Array,
  slideName: string
): Record<string, unknown> | undefined {
  const text = olePayload(binary).toString("utf8");
  for (let start = text.indexOf("{"); start >= 0;
    start = text.indexOf("{", start + 1)) {
    const json = readBalancedJson(text, start);
    if (!json) {
      continue;
    }
    try {
      const model = JSON.parse(json) as Record<string, unknown>;
      if (typeof model.chartType === "string") {
        return model;
      }
    } catch {
      // В OLE могут находиться посторонние JSON-фрагменты.
    }
  }
  if (text.includes('"chartType"')) {
    throw new Error(`${slideName}: повреждён JSON Slider Diagram в OLE`);
  }
  return undefined;
}

function readBalancedJson(text: string, start: number): string | undefined {
  let depth = 0;
  let quoted = false;
  let escaped = false;
  for (let index = start; index < text.length; index += 1) {
    const char = text[index]!;
    if (quoted) {
      if (escaped) {
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === '"') {
        quoted = false;
      }
      continue;
    }
    if (char === '"') {
      quoted = true;
    } else if (char === "{") {
      depth += 1;
    } else if (char === "}") {
      depth -= 1;
      if (depth === 0) {
        return text.slice(start, index + 1);
      }
    }
  }
  return undefined;
}

function parseModel(value: string, slideName: string): Record<string, unknown> {
  try {
    return JSON.parse(value) as Record<string, unknown>;
  } catch (error) {
    throw new Error(`${slideName}: повреждён JSON Slider Diagram`, {
      cause: error
    });
  }
}

function toShape(
  model: Record<string, unknown>,
  slideNumber: number,
  storage: SliderShape["storage"],
  shapeName: string
): SliderShape {
  return {
    slideNumber,
    storage,
    shapeName,
    chartType: String(model.chartType ?? ""),
    schemaVersion: Number(model.version ?? 0),
    editorVersion: String(model.editorVersion ?? ""),
    model
  };
}
