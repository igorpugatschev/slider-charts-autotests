import { createHash } from "node:crypto";
import { lstat } from "node:fs/promises";
import path from "node:path";

import { strFromU8 } from "fflate";

import {
  inspectSlideImageFingerprintsFromSnapshot,
  inspectSliderShapesFromSnapshot
} from "./pptx-inspector.js";
import {
  createPptxSnapshot,
  readPptxSnapshotEntry,
  type PptxSnapshotLimits
} from "./pptx-snapshot.js";
import { parseOoxmlRelationships } from "./relationships.js";

export type PptxLockStatus = "PRESENT" | "ABSENT" | "UNREADABLE";

export interface PptxFileObservationOptions {
  readonly limits?: Partial<PptxSnapshotLimits>;
  readonly lockPaths?: readonly string[];
}

export interface Wave1FileOracleTraceability {
  readonly scenarioId: string;
  readonly fileOracleStatus: "SUPPORTING_FILE_ORACLE" | "ORACLE_REQUIRED";
  readonly fileCriteria: readonly string[];
  readonly requiresNativeEvidence: true;
  readonly changesRegistry: false;
}

export const WAVE_1_FILE_ORACLE_TRACEABILITY: readonly Wave1FileOracleTraceability[] =
  Object.freeze([
    trace("r7-desktop:01f70b369b679aaf2c7b-695ae25da9e8e1bf816b", [
      "byte-and-model-unchanged-after-discard", "shape-count-and-storage"
    ]),
    trace("r7-desktop:0658a3a77a24fb5be723-f1459cae7609a7bf0b0d", [
      "four-slider-ole-models", "cancelled-slide-has-no-slider-shape"
    ]),
    trace("r7-desktop:0cf264d3dfa69cccec24-29291f2a4b1283c77138", []),
    trace("r7-desktop:727a85b3565660a191b4-213f3c46ff3f44c59abd", [
      "final-dataset-and-model", "shape-count-and-storage"
    ]),
    trace("r7-desktop:938b6deb4f2d91680f8a-6f09b8d7a2877c3fdca1", [
      "byte-and-model-unchanged-after-crash", "saved-dataset"
    ]),
    trace("r7-desktop:976b5b1a236692736d10-0cc1c82a410c68966c4d", [
      "byte-unchanged-across-crash", "two-slider-ole-models", "saved-datasets"
    ]),
    trace("r7-desktop:aaa6829716ad120aad66-d7a8e0a442e0dce6ae3d", [])
  ]);

export async function observePptxFile(
  filePath: string,
  options: PptxFileObservationOptions = {}
) {
  const snapshot = await createPptxSnapshot(filePath, options.limits);
  const shapes = inspectSliderShapesFromSnapshot(snapshot);
  const images = inspectSlideImageFingerprintsFromSnapshot(snapshot);
  const packageCounts = inspectPackageOleCounts(snapshot);
  const orderedShapes = shapes.map(shape => {
    const dataset = datasetProjection(shape.model);
    return {
      slideNumber: shape.slideNumber,
      storage: shape.storage,
      shapeName: shape.shapeName,
      chartType: shape.chartType,
      modelSha256: hashCanonical(shape.model),
      datasetSha256: hashCanonical(dataset)
    };
  });
  const orderedImages = images.map(image => ({ ...image }));
  return Object.freeze({
    schemaVersion: 1 as const,
    source: Object.freeze({
      path: snapshot.sourcePath,
      byteLength: snapshot.byteLength,
      byteSha256: snapshot.byteSha256
    }),
    shapes: Object.freeze({
      sliderShapeCount: shapes.length,
      sliderOleShapeCount: shapes.filter(shape => shape.storage === "ole").length,
      legacySliderShapeCount: shapes.filter(shape => shape.storage === "legacy-shape").length,
      packageOleRelationshipCount: packageCounts.relationships,
      packageEmbeddingEntryCount: packageCounts.embeddings,
      modelSha256: hashCanonical(shapes.map(shape => shape.model)),
      datasetSha256: hashCanonical(shapes.map(shape => datasetProjection(shape.model))),
      ordered: Object.freeze(orderedShapes)
    }),
    images: Object.freeze({
      count: orderedImages.length,
      imageSha256: hashCanonical(orderedImages),
      ordered: Object.freeze(orderedImages)
    }),
    locks: Object.freeze(await observeLocks(options.lockPaths ?? [])),
    lifecycle: "NOT_PROVEN" as const
  });
}

function datasetProjection(model: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const key of ["categories", "data", "dataLabels", "datasets", "series"]) {
    if (Object.hasOwn(model, key)) result[key] = model[key];
  }
  return result;
}

function hashCanonical(value: unknown): string {
  return createHash("sha256").update(canonicalJson(value)).digest("hex");
}

function canonicalJson(value: unknown): string {
  if (value === null) return "null";
  if (typeof value === "string" || typeof value === "boolean") {
    return JSON.stringify(value);
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error("PPTX_CANONICAL_NON_JSON_NUMBER");
    return Object.is(value, -0) ? "-0" : JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).join(",")}]`;
  }
  if (typeof value === "object") {
    const object = value as Record<string, unknown>;
    const prototype = Object.getPrototypeOf(object) as object | null;
    if (prototype !== Object.prototype && prototype !== null) {
      throw new Error("PPTX_CANONICAL_NON_JSON_OBJECT");
    }
    return `{${Object.keys(object).sort().map(key => {
      const member = object[key];
      if (member === undefined) throw new Error("PPTX_CANONICAL_UNDEFINED");
      return `${JSON.stringify(key)}:${canonicalJson(member)}`;
    }).join(",")}}`;
  }
  throw new Error(`PPTX_CANONICAL_UNSUPPORTED:${typeof value}`);
}

function inspectPackageOleCounts(snapshot: Parameters<typeof readPptxSnapshotEntry>[0]): {
  relationships: number;
  embeddings: number;
} {
  let relationships = 0;
  for (const name of snapshot.entryNames.filter(entry => entry.endsWith(".rels"))) {
    const bytes = readPptxSnapshotEntry(snapshot, name)!;
    const xml = strFromU8(bytes);
    for (const attributes of parseOoxmlRelationships(xml, name)) {
      if (!/\/oleObject$/i.test(attributes.Type ?? "")) continue;
      relationships += 1;
      if (attributes.TargetMode === "External") {
        throw new Error(`${name}: PPTX_OLE_EXTERNAL_UNSUPPORTED`);
      }
      if (!attributes.Target) throw new Error(`${name}: PPTX_OLE_TARGET_MISSING`);
      const base = path.posix.dirname(path.posix.dirname(name));
      const target = path.posix.normalize(path.posix.join(base, attributes.Target));
      if (!snapshot.entryNames.includes(target)) {
        throw new Error(`${name}: PPTX_OLE_PART_MISSING:${target}`);
      }
    }
  }
  return {
    relationships,
    embeddings: snapshot.entryNames.filter(name =>
      name.startsWith("ppt/embeddings/") && !name.endsWith("/")
    ).length
  };
}

async function observeLocks(lockPaths: readonly string[]): Promise<Array<{
  path: string;
  status: PptxLockStatus;
}>> {
  return await Promise.all(lockPaths.map(async lockPath => {
    const resolved = path.resolve(lockPath);
    try {
      const stats = await lstat(resolved);
      return {
        path: resolved,
        status: stats.isFile() && !stats.isSymbolicLink()
          ? "PRESENT" as const
          : "UNREADABLE" as const
      };
    } catch (error) {
      return {
        path: resolved,
        status: (error as NodeJS.ErrnoException).code === "ENOENT"
          ? "ABSENT" as const
          : "UNREADABLE" as const
      };
    }
  }));
}

function trace(
  scenarioId: string,
  fileCriteria: readonly string[]
): Wave1FileOracleTraceability {
  return Object.freeze({
    scenarioId,
    fileOracleStatus: fileCriteria.length > 0
      ? "SUPPORTING_FILE_ORACLE" as const
      : "ORACLE_REQUIRED" as const,
    fileCriteria: Object.freeze([...fileCriteria]),
    requiresNativeEvidence: true,
    changesRegistry: false
  });
}
