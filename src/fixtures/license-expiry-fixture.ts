export const LICENSE_EXPIRY_FIXTURE_SCHEMA = 1 as const;

export interface LicenseExpiryArmEvidence<TWatermark = unknown> {
  schemaVersion: typeof LICENSE_EXPIRY_FIXTURE_SCHEMA;
  status: "armed";
  armedAt: string;
  verifyNotBefore: string;
  presentationFile: string;
  presentationSha256: string;
  oleCount: number;
  initialRole: "ENTERPRISE";
  initialWatermark: TWatermark;
}

export function nextLocalDayStart(date: Date): Date {
  return new Date(
    date.getFullYear(), date.getMonth(), date.getDate() + 1, 0, 0, 0, 0
  );
}

export function validateLicenseExpiryFixture<TWatermark>(
  input: unknown,
  actual: {
    now: Date;
    presentationFile: string;
    presentationSha256: string;
    oleCount: number;
  }
): LicenseExpiryArmEvidence<TWatermark> {
  if (!isRecord(input) ||
      input.schemaVersion !== LICENSE_EXPIRY_FIXTURE_SCHEMA ||
      input.status !== "armed" ||
      input.initialRole !== "ENTERPRISE" ||
      typeof input.armedAt !== "string" ||
      typeof input.verifyNotBefore !== "string" ||
      typeof input.presentationFile !== "string" ||
      typeof input.presentationSha256 !== "string" ||
      typeof input.oleCount !== "number" ||
      !isRecord(input.initialWatermark)) {
    throw new Error(
      "LICENSE_EXPIRY_FIXTURE_UNVERIFIED: arm manifest неполон"
    );
  }
  if (input.presentationFile.includes("/") ||
      input.presentationFile.includes("\\") ||
      input.presentationFile === "") {
    throw new Error(
      "LICENSE_EXPIRY_FIXTURE_UNVERIFIED: небезопасное имя презентации"
    );
  }
  const verifyNotBefore = new Date(input.verifyNotBefore);
  if (!Number.isFinite(verifyNotBefore.valueOf())) {
    throw new Error(
      "LICENSE_EXPIRY_FIXTURE_UNVERIFIED: verifyNotBefore невалиден"
    );
  }
  if (actual.now < verifyNotBefore) {
    throw new Error(
      `LICENSE_EXPIRY_NOT_REACHED: проверка разрешена после ${input.verifyNotBefore}`
    );
  }
  if (input.presentationFile !== actual.presentationFile ||
      input.presentationSha256 !== actual.presentationSha256 ||
      input.oleCount !== actual.oleCount) {
    throw new Error(
      "LICENSE_EXPIRY_FIXTURE_MISMATCH: PPTX не соответствует arm manifest"
    );
  }
  return input as unknown as LicenseExpiryArmEvidence<TWatermark>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
