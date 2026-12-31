import { createHash } from "node:crypto";
import path from "node:path";
import { readFile, stat } from "node:fs/promises";

import { expect, test } from "@playwright/test";
import { unzipSync } from "fflate";

import { createBlankPresentation } from "../../../../../src/presentation/blank-presentation.js";

test("создаёт однослайдовую PPTX-заготовку для regression deck", async () => {
  const testInfo = test.info();
  const outputPath = testInfo.outputPath("blank-bar-regression.pptx");

  await createBlankPresentation(outputPath);

  expect((await stat(outputPath)).isFile()).toBe(true);
  const archive = unzipSync(new Uint8Array(await readFile(outputPath)));
  const slideParts = Object.keys(archive).filter(
    name => /^ppt\/slides\/slide\d+\.xml$/.test(name)
  );
  expect(slideParts).toEqual(["ppt/slides/slide1.xml"]);
});


test("различает metadata собственных blank fixtures, сохраняя пустой слайд", async () => {
  const files = ["проверка-A & 1.pptx", "проверка-B & 2.pptx"].map(name =>
    test.info().outputPath(name)
  );
  await Promise.all(files.map(file => createBlankPresentation(file)));
  const bytes = await Promise.all(files.map(file => readFile(file)));
  const archives = bytes.map(data => unzipSync(new Uint8Array(data)));
  const decoder = new TextDecoder();
  for (const [index, archive] of archives.entries()) {
    const core = decoder.decode(archive["docProps/core.xml"]);
    expect(core).toContain("<dc:title>" + path.basename(files[index]!).replaceAll("&", "&amp;") + "</dc:title>");
    expect(Object.keys(archive).filter(name => /^ppt\/slides\/slide\d+\.xml$/.test(name))).toEqual(["ppt/slides/slide1.xml"]);
    expect(Object.keys(archive).filter(name => name.startsWith("ppt/embeddings/") && !name.endsWith("/"))).toEqual([]);
    expect(decoder.decode(archive["ppt/slides/slide1.xml"])).not.toMatch(/<p:(?:sp|graphicFrame|pic)\s/);
  }
  expect(archives[0]!["ppt/slides/slide1.xml"]).toEqual(archives[1]!["ppt/slides/slide1.xml"]);
  expect(archives[0]!["docProps/core.xml"]).not.toEqual(archives[1]!["docProps/core.xml"]);
  expect(createHash("sha256").update(bytes[0]!).digest("hex")).not.toBe(createHash("sha256").update(bytes[1]!).digest("hex"));
});
