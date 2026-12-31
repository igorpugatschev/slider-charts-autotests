import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect } from "@playwright/test";
import { inspectSliderShapes } from "../../../../src/ooxml/pptx-inspector.js";
import { test } from "../../../../tests/r7-macos/mac-test-support.js";

test("Mac-close-discards-only-owned-unsaved-document", async ({ mac }) => {
  const hash=async()=>createHash("sha256").update(await readFile(mac.file)).digest("hex");
  const original=await hash();
  await mac.create("bar");
  await mac.slider.setData([[null,"План","Факт"],["A",10,15],["B",24,18]]);
  await mac.slider.saveChart();
  expect(await mac.slider.readCurrentOleModelFingerprint()).toMatch(/^[a-f0-9]{64}$/);
  await mac.session.close({save:false});
  expect(await hash()).toBe(original);
  expect(await inspectSliderShapes(mac.file)).toHaveLength(0);
  await mac.open();
  expect(await mac.slider.readSlideCount()).toBe(1);
  expect(await hash()).toBe(original);
  mac.observations.push({expected:"unsaved changes discarded; original bytes preserved",originalSha256:original});
});
