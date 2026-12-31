export const LEGACY_ROUNDING_FIXTURE_SCHEMA = 3 as const;

export interface LegacyRoundingVisualEvidence {
  file: string;
  sha256: string;
  width: number;
  height: number;
  layers: number;
  reviewStatus: "pending" | "approved";
}

export interface LegacyRoundingEvidence<TGeometry = unknown> {
  schemaVersion: typeof LEGACY_ROUNDING_FIXTURE_SCHEMA;
  capturedAt: string;
  legacyBuildId: string;
  fingerprint: string;
  shapeFingerprint: string;
  geometry: TGeometry[];
  control: { min: number; max: number; value: number };
  legacyPixelValue: number;
  conversionBasis: "legacy-pixel-preserve-user-geometry";
  presentationSha256: string;
  oleCount: number;
  visual: LegacyRoundingVisualEvidence;
}

export interface LegacyRoundingFixtureIntegrity {
  presentationSha256: string;
  oleCount: number;
  visualFile: string;
  visualSha256: string;
}

export interface LegacyRoundingFixtureValidationOptions {
  requireVisualApproval?: boolean;
}

export function getLegacyRoundingVisualFile(input: unknown): string {
  if (!isRecord(input) ||
      input.schemaVersion !== LEGACY_ROUNDING_FIXTURE_SCHEMA ||
      !isRecord(input.visual) ||
      typeof input.visual.file !== "string" ||
      input.visual.file === "" ||
      input.visual.file.includes("/") ||
      input.visual.file.includes("\\")) {
    throw new Error(
      "LEGACY_FIXTURE_INTEGRITY_UNVERIFIED: manifest не содержит " +
      "безопасное имя PNG schemaVersion=3"
    );
  }
  return input.visual.file;
}

export function validateLegacyRoundingFixture<TGeometry>(
  input: unknown,
  actual: LegacyRoundingFixtureIntegrity,
  options: LegacyRoundingFixtureValidationOptions = {}
): LegacyRoundingEvidence<TGeometry> {
  if (!isRecord(input) ||
      input.schemaVersion !== LEGACY_ROUNDING_FIXTURE_SCHEMA) {
    throw new Error(
      "LEGACY_FIXTURE_INTEGRITY_UNVERIFIED: нужен baseline schemaVersion=3"
    );
  }
  getLegacyRoundingVisualFile(input);
  const visual = input.visual;
  if (!isRecord(visual) ||
      typeof input.capturedAt !== "string" ||
      typeof input.legacyBuildId !== "string" ||
      input.legacyBuildId.trim() === "" ||
      typeof input.presentationSha256 !== "string" ||
      typeof input.oleCount !== "number" ||
      typeof visual.file !== "string" ||
      typeof visual.sha256 !== "string") {
    throw new Error(
      "LEGACY_FIXTURE_INTEGRITY_UNVERIFIED: manifest не содержит " +
      "build identity, PPTX/OLE и PNG metadata"
    );
  }
  if (options.requireVisualApproval !== false &&
      visual.reviewStatus !== "approved") {
    throw new Error(
      "LEGACY_FIXTURE_VISUAL_ORACLE_REQUIRED: PNG baseline не утверждён"
    );
  }
  if (input.presentationSha256 !== actual.presentationSha256 ||
      input.oleCount !== actual.oleCount ||
      visual.file !== actual.visualFile ||
      visual.sha256 !== actual.visualSha256) {
    throw new Error(
      "LEGACY_FIXTURE_MISMATCH: PPTX или PNG не соответствует manifest"
    );
  }
  if (!Array.isArray(input.geometry) || input.geometry.length === 0 ||
      !isRecord(input.control) ||
      typeof input.fingerprint !== "string" ||
      typeof input.shapeFingerprint !== "string" ||
      typeof input.legacyPixelValue !== "number" ||
      input.conversionBasis !== "legacy-pixel-preserve-user-geometry") {
    throw new Error(
      "LEGACY_FIXTURE_INTEGRITY_UNVERIFIED: отсутствует geometry/oracle"
    );
  }
  return input as unknown as LegacyRoundingEvidence<TGeometry>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
