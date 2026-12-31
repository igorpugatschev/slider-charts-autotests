import { expect, test } from "@playwright/test";

import {
  getLegacyRoundingVisualFile,
  validateLegacyRoundingFixture
} from "../../../../../src/fixtures/legacy-rounding-fixture.js";

const valid = {
  schemaVersion: 3,
  capturedAt: "2026-08-22T00:00:00.000Z",
  legacyBuildId: "legacy-build",
  fingerprint: "runtime",
  shapeFingerprint: "shape",
  geometry: [{ radius: 20 }],
  control: { min: 0, max: 30, value: 20 },
  legacyPixelValue: 20,
  conversionBasis: "legacy-pixel-preserve-user-geometry",
  presentationSha256: "pptx-hash",
  oleCount: 1,
  visual: {
    file: "rounding-legacy-baseline.png",
    sha256: "png-hash",
    width: 800,
    height: 600,
    layers: 1,
    reviewStatus: "approved"
  }
} as const;

const integrity = {
  presentationSha256: "pptx-hash",
  oleCount: 1,
  visualFile: "rounding-legacy-baseline.png",
  visualSha256: "png-hash"
};

test("legacy rounding fixture принимает только согласованную approved-пару", () => {
  expect(getLegacyRoundingVisualFile(valid))
    .toBe("rounding-legacy-baseline.png");
  expect(validateLegacyRoundingFixture(valid, integrity)).toEqual(valid);
});

test("legacy rounding fixture отклоняет старый manifest без integrity metadata", () => {
  expect(() => getLegacyRoundingVisualFile({ geometry: [{}] }))
    .toThrow(/LEGACY_FIXTURE_INTEGRITY_UNVERIFIED/);
  expect(() => validateLegacyRoundingFixture({ geometry: [{}] }, integrity))
    .toThrow(/LEGACY_FIXTURE_INTEGRITY_UNVERIFIED/);
});

test("legacy rounding fixture запрещает PNG вне artifactRoot", () => {
  expect(() => getLegacyRoundingVisualFile({
    ...valid,
    visual: { ...valid.visual, file: "../baseline.png" }
  })).toThrow(/LEGACY_FIXTURE_INTEGRITY_UNVERIFIED/);
});

test("legacy rounding fixture требует независимого visual approval", () => {
  expect(() => validateLegacyRoundingFixture({
    ...valid,
    visual: { ...valid.visual, reviewStatus: "pending" }
  }, integrity)).toThrow(/LEGACY_FIXTURE_VISUAL_ORACLE_REQUIRED/);
});

test("техническая migration-проверка не зависит от visual approval", () => {
  expect(validateLegacyRoundingFixture({
    ...valid,
    visual: { ...valid.visual, reviewStatus: "pending" }
  }, integrity, { requireVisualApproval: false }))
    .toMatchObject({ schemaVersion: 3 });
});

test("legacy rounding fixture обнаруживает подмену PPTX или PNG", () => {
  expect(() => validateLegacyRoundingFixture(valid, {
    ...integrity,
    visualSha256: "other"
  })).toThrow(/LEGACY_FIXTURE_MISMATCH/);
});
