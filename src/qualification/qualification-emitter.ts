import { createHash } from "node:crypto";
import { writeFile } from "node:fs/promises";
import path from "node:path";

import { readSafeMetadataFile } from "../payload/safe-metadata-reader.js";
import { adaptLegacyQualificationReceiptV1, type LegacyQualificationSummary } from "./legacy-qualification-adapter.js";
import type { QualificationObservation, QualificationReceiptV1 } from "./qualification-receipt.js";

export interface LegacyQualificationEmitterInput {
  frameworkRoot: string;
  manifestFile: string;
  outputFile: string;
  legacyFile: string;
  receiptId: string;
  recordedAt: string;
  producer: QualificationReceiptV1["producer"];
  target: QualificationReceiptV1["target"];
  capability: { id: string; adapter: { file: string; symbol: string } };
  framework: { sha: string; dirty: boolean; files: string[] };
  legacy: LegacyQualificationSummary;
  observations: readonly QualificationObservation[];
  limitations: QualificationReceiptV1["scope"]["limitations"];
  payloadBinding: QualificationReceiptV1["payloadBinding"];
}

const sha256 = (bytes: Buffer): string => createHash("sha256").update(bytes).digest("hex");

export async function runOptionalQualificationV1<T>(action: () => Promise<T>, warn: (message: string) => void = console.error): Promise<T | undefined> {
  try { return await action(); }
  catch { warn("QUALIFICATION_V1_NOT_WRITTEN"); return undefined; }
}

async function sourceHash(root: string, file: string): Promise<{ file: string; sha256: string }> {
  const bytes = await readSafeMetadataFile(path.join(root, file), 64 * 1024 * 1024);
  return { file, sha256: sha256(bytes) };
}

/** Записывает create-exclusive sibling V1, не изменяя legacy JSON и его exit semantics. */
export async function emitLegacyQualificationReceiptV1(input: LegacyQualificationEmitterInput): Promise<QualificationReceiptV1> {
  const [manifestBytes, legacyBytes, adapter, files] = await Promise.all([
    readSafeMetadataFile(input.manifestFile, 64 * 1024 * 1024),
    readSafeMetadataFile(input.legacyFile, 64 * 1024 * 1024),
    sourceHash(input.frameworkRoot, input.capability.adapter.file),
    Promise.all(input.framework.files.map(file => sourceHash(input.frameworkRoot, file)))
  ]);
  let revision: string;
  try {
    const manifest = JSON.parse(manifestBytes.toString("utf8")) as { revision?: unknown };
    if (typeof manifest.revision !== "string" || !manifest.revision) throw new Error();
    revision = manifest.revision;
  } catch { throw new Error("QUALIFICATION_EMITTER_MANIFEST_INVALID"); }
  const receipt = adaptLegacyQualificationReceiptV1({
    base: {
      receiptId: input.receiptId,
      recordedAt: input.recordedAt,
      producer: input.producer,
      manifest: { revision, sha256: sha256(manifestBytes) },
      target: input.target,
      capability: { id: input.capability.id, adapter: { ...input.capability.adapter, sha256: adapter.sha256 } },
      framework: { sha: input.framework.sha, dirty: input.framework.dirty, files },
      payloadBinding: input.payloadBinding
    },
    legacy: input.legacy,
    observations: input.observations,
    limitations: input.limitations,
    evidence: [{ id: "legacy", path: path.resolve(input.legacyFile), sha256: sha256(legacyBytes), evidenceClass: "NATIVE_RUNTIME", observedAt: input.recordedAt }]
  });
  await writeFile(input.outputFile, JSON.stringify(receipt, null, 2) + "\n", { flag: "wx" });
  return receipt;
}
