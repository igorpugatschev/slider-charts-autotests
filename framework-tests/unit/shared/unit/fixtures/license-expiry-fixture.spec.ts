import { expect, test } from "@playwright/test";

import {
  nextLocalDayStart,
  validateLicenseExpiryFixture
} from "../../../../../src/fixtures/license-expiry-fixture.js";

const manifest = {
  schemaVersion: 1,
  status: "armed",
  armedAt: "2026-08-22T10:00:00.000Z",
  verifyNotBefore: "2026-08-23T00:00:00.000Z",
  presentationFile: "bar-license-expiry.pptx",
  presentationSha256: "pptx-hash",
  oleCount: 1,
  initialRole: "ENTERPRISE",
  initialWatermark: { exportWithWatermark: false }
} as const;

const actual = {
  now: new Date("2026-08-23T00:00:00.001Z"),
  presentationFile: "bar-license-expiry.pptx",
  presentationSha256: "pptx-hash",
  oleCount: 1
};

test("expiry fixture вычисляет начало следующего локального дня", () => {
  const result = nextLocalDayStart(new Date(2026, 7, 22, 15, 30));
  expect(result).toEqual(new Date(2026, 7, 23, 0, 0));
});

test("expiry fixture принимает ENTERPRISE arm после временной границы", () => {
  expect(validateLicenseExpiryFixture(manifest, actual)).toEqual(manifest);
});

test("expiry fixture запрещает преждевременный verify", () => {
  expect(() => validateLicenseExpiryFixture(manifest, {
    ...actual,
    now: new Date("2026-08-22T23:59:59.999Z")
  })).toThrow(/LICENSE_EXPIRY_NOT_REACHED/);
});

test("expiry fixture обнаруживает подмену PPTX", () => {
  expect(() => validateLicenseExpiryFixture(manifest, {
    ...actual,
    presentationSha256: "other"
  })).toThrow(/LICENSE_EXPIRY_FIXTURE_MISMATCH/);
});
