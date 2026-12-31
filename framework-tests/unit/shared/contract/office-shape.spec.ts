import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { OfficeShapeSchema, officeToPx, pxToOffice } from "../../../../src/contracts/office-shape.js";

test("valid OfficeShape fixture matches schema", () => {
  const payload = JSON.parse(readFileSync("data/contracts/office-shape.basic.json", "utf8"));
  const result = OfficeShapeSchema.safeParse(payload);

  expect(result.success).toBe(true);
});

test("office to px conversion uses product coefficient", () => {
  expect(officeToPx(30)).toBeCloseTo(80);
});

test("px to office conversion uses product coefficient", () => {
  expect(pxToOffice(80)).toBeCloseTo(30);
});
