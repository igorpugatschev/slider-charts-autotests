/** Mac Office хранит Slider model в tags, связанных с конкретной картинкой. */
import path from "node:path";
import { readFile } from "node:fs/promises";
import { strFromU8, type Unzipped } from "fflate";
import { unzipArchive } from "./async-archive.js";
import { readOoxmlAttributes, parseOoxmlRelationships } from "./relationships.js";
type Relationship = Readonly<Record<string, string>>;

function tagTarget(picture: string, relations: readonly Relationship[], archive: Unzipped) {
  const refs = [...picture.matchAll(/<p:tags\b([^>]*)\/\s*>/g)];
  if (refs.length !== 1) throw Error("MAC_PPTX_TAG_REFERENCE_REQUIRED");
  const id = readOoxmlAttributes(refs[0]![1]!)["r:id"];
  const matches = relations.filter(r => r.Id === id);
  if (matches.length !== 1) throw Error("MAC_PPTX_TAG_RELATIONSHIP_REQUIRED");
  const rel = matches[0]!;
  if (rel.TargetMode === "External" || !rel.Type?.endsWith("/tags")) throw Error("MAC_PPTX_TAG_RELATIONSHIP_INVALID");
  const target = path.posix.normalize(path.posix.join("ppt/slides", rel.Target!));
  if (!/^ppt\/tags\/[^/]+\.xml$/.test(target) || !archive[target]) throw Error("MAC_PPTX_TAG_TARGET_INVALID");
  return archive[target]!;
}
function readTagModel(bytes: Uint8Array): Record<string, unknown> {
  const tags = [...strFromU8(bytes).matchAll(/<p:tag\b([^>]*)\/\s*>/g)].map(m => readOoxmlAttributes(m[1]!));
  const data = tags.filter(tag => tag.name === "SLIDER_CHART_DATA");
  if (data.length !== 1) throw Error("MAC_PPTX_MODEL_REQUIRED");
  const model: unknown = JSON.parse(data[0]!.val!);
  if (!model || typeof model !== "object") throw Error("MAC_PPTX_MODEL_INVALID");
  const result = model as Record<string, unknown>;
  if (!Array.isArray(result.datasets) || typeof result.id !== "string") throw Error("MAC_PPTX_MODEL_INVALID");
  return result;
}
function slideModels(slide: string, archive: Unzipped) {
  const relPath = `ppt/slides/_rels/${path.posix.basename(slide)}.rels`;
  const relations = archive[relPath] ? parseOoxmlRelationships(strFromU8(archive[relPath]!), relPath) : [];
  const models: Record<string, unknown>[] = [];
  for (const picture of strFromU8(archive[slide]!).matchAll(/<p:pic\b[\s\S]*?<\/p:pic>/g)) {
    const shape = readOoxmlAttributes(/<p:cNvPr\b([^>]*)>/.exec(picture[0])?.[1] ?? "");
    if (shape.name?.startsWith("SLIDERAI")) models.push(readTagModel(tagTarget(picture[0], relations, archive)));
  }
  return models;
}
export async function readMacPowerPointModels(document: string): Promise<Record<string, unknown>[]> {
  const archive = await unzipArchive(await readFile(document));
  return Object.keys(archive).filter(name => /^ppt\/slides\/slide\d+\.xml$/.test(name)).flatMap(slide => slideModels(slide, archive));
}
