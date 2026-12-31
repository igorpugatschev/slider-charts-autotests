import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import { expect, test } from "@playwright/test";
import CFB from "cfb";
import { strToU8, unzipSync, zipSync } from "fflate";

import {
  inspectSlideImageFingerprints,
  inspectSlideImageFingerprintsFromSnapshot,
  inspectSliderShapesFromSnapshot,
  inspectSliderShapes
} from "../../../../../src/ooxml/pptx-inspector.js";
import {
  observePptxFile,
  WAVE_1_FILE_ORACLE_TRACEABILITY
} from
  "../../../../../src/ooxml/pptx-file-observation.js";
import { createPptxSnapshot } from
  "../../../../../src/ooxml/pptx-snapshot.js";

// eslint-disable-next-line no-empty-pattern -- Playwright требует destructuring.
test("извлекает модель bar из актуального R7 OLE", async ({}, testInfo) => {
  const pptxPath = testInfo.outputPath("bar-r7-ole.pptx");
  await writeSyntheticPptx(pptxPath, JSON.stringify({
    chartType: "bar",
    version: 3,
    editorVersion: "11.0.1",
    dataLabels: ["План", "Факт"],
    datasets: [{ label: "A", values: [10, 12] }]
  }));

  const shapes = await inspectSliderShapes(pptxPath);

  expect(shapes).toHaveLength(1);
  expect(shapes[0]).toMatchObject({
    slideNumber: 1,
    storage: "ole",
    chartType: "bar",
    schemaVersion: 3,
    editorVersion: "11.0.1"
  });
  expect(shapes[0]!.model.datasets).toEqual([
    { label: "A", values: [10, 12] }
  ]);
});

// eslint-disable-next-line no-empty-pattern -- Playwright требует destructuring.
test("читает модель из потока Ole10Native по цепочке секторов, а не по порядку байтов", async ({}, testInfo) => {
  const file = testInfo.outputPath("fragmented.pptx");
  await writeSyntheticPptx(file, "{}");
  const entries = unzipSync(await readFile(file));
  const model = { chartType: "bar", datasets: [{ values: Array.from({ length: 2000 }, (_, i) => i) }] };
  const json = Buffer.from(JSON.stringify(model));
  const native = Buffer.alloc(json.length + 4);
  native.writeUInt32LE(json.length);
  json.copy(native, 4);
  const storage = CFB.utils.cfb_new();
  CFB.utils.cfb_add(storage, "\x01Ole10Native", native);
  const binary: Buffer = CFB.write(storage, { type: "buffer" });
  // Переставляем два соседних сектора данных, сохраняя логический порядок в FAT.
  const fat = (binary.readUInt32LE(76) + 1) * 512;
  const start = binary.indexOf(native);
  expect(start).toBeGreaterThan(0);
  expect(start % 512).toBe(0);
  const first = start / 512 - 1;
  const second = binary.subarray(start + 512, start + 1024);
  const third = binary.subarray(start + 1024, start + 1536);
  const copy = Buffer.from(second);
  third.copy(second);
  copy.copy(third);
  binary.writeUInt32LE(first + 2, fat + first * 4);
  binary.writeUInt32LE(first + 1, fat + (first + 2) * 4);
  binary.writeUInt32LE(first + 3, fat + (first + 1) * 4);
  entries["ppt/embeddings/oleObject1.bin"] = new Uint8Array(binary);
  await writeFile(file, zipSync(entries));
  expect((await inspectSliderShapes(file))[0]?.model).toEqual(model);
});

// eslint-disable-next-line no-empty-pattern -- Playwright требует destructuring.
test("извлекает legacy bar из cNvPr title", async ({}, testInfo) => {
  const pptxPath = testInfo.outputPath("bar-legacy.pptx");
  const model = JSON.stringify({
    chartType: "bar",
    version: 2,
    editorVersion: "10.5.0"
  });
  await writeSyntheticPptx(pptxPath, undefined, model);

  const shapes = await inspectSliderShapes(pptxPath);

  expect(shapes[0]).toMatchObject({
    slideNumber: 1,
    storage: "legacy-shape",
    shapeName: "SLIDERAIWATERFALLCHART!fixture",
    chartType: "bar"
  });
});

// eslint-disable-next-line no-empty-pattern -- Playwright требует destructuring.
test("сообщает номер слайда при повреждённом OLE JSON", async ({}, testInfo) => {
  const pptxPath = testInfo.outputPath("bar-corrupt.pptx");
  await writeSyntheticPptx(pptxPath, '{"chartType":"bar"');

  await expect(inspectSliderShapes(pptxPath)).rejects.toThrow("slide1.xml");
});

// eslint-disable-next-line no-empty-pattern -- Playwright требует destructuring.
test("вычисляет независимый fingerprint preview-изображения слайда", async ({}, testInfo) => {
  const pptxPath = testInfo.outputPath("bar-preview.pptx");
  await writeSyntheticPptx(pptxPath, undefined, undefined, "FREE-WATERMARK");

  await expect(inspectSlideImageFingerprints(pptxPath)).resolves.toEqual([{
    slideNumber: 1,
    target: "ppt/media/image1.png",
    sha256: "2f1eef1a29cd4667f06890f0e029a4f5a16427cd1be1806624f3c4b22be2bb76"
  }]);
});

// Owner-boundary: один strict snapshot обязан питать все части observation.
// eslint-disable-next-line no-empty-pattern -- Playwright требует destructuring.
test("строит byte, model, dataset и image observations из одного snapshot", async ({}, testInfo) => {
  const pptxPath = testInfo.outputPath("strict-observation.pptx");
  const model = {
    chartType: "bar",
    version: 3,
    editorVersion: "12.0.0",
    dataLabels: ["План", "Факт"],
    datasets: [
      { label: "A", values: [10, null, "12"] },
      { label: "B", values: [20, 18, 0] }
    ]
  };
  await writeStrictPptx(pptxPath, {
    shapes: [{ storage: "ole", name: "ole:bar", model }],
    images: [{ target: "image1.png", bytes: "IMAGE-A" }]
  });

  const snapshot = await createPptxSnapshot(pptxPath);
  const shapes = inspectSliderShapesFromSnapshot(snapshot);
  const images = inspectSlideImageFingerprintsFromSnapshot(snapshot);
  const observation = await observePptxFile(pptxPath);
  const canonicalModel =
    '{"chartType":"bar","dataLabels":["План","Факт"],"datasets":[{"label":"A","values":[10,null,"12"]},{"label":"B","values":[20,18,0]}],"editorVersion":"12.0.0","version":3}';
  const canonicalDataset =
    '{"dataLabels":["План","Факт"],"datasets":[{"label":"A","values":[10,null,"12"]},{"label":"B","values":[20,18,0]}]}';

  expect(shapes).toHaveLength(1);
  expect(images).toHaveLength(1);
  expect(observation).toMatchObject({
    schemaVersion: 1,
    source: {
      byteSha256: sha256(await import("node:fs/promises").then(fs => fs.readFile(pptxPath)))
    },
    shapes: {
      sliderShapeCount: 1,
      sliderOleShapeCount: 1,
      legacySliderShapeCount: 0,
      packageOleRelationshipCount: 1,
      packageEmbeddingEntryCount: 1,
      ordered: [{
        slideNumber: 1,
        storage: "ole",
        shapeName: "ole:bar",
        modelSha256: sha256(canonicalModel),
        datasetSha256: sha256(canonicalDataset)
      }]
    },
    images: {
      count: 1,
      ordered: [{
        slideNumber: 1,
        target: "ppt/media/image1.png",
        sha256: sha256("IMAGE-A")
      }]
    },
    locks: [],
    lifecycle: "NOT_PROVEN"
  });
});

// eslint-disable-next-line no-empty-pattern -- Playwright требует destructuring.
test("канонизация игнорирует object-key и ZIP metadata, но сохраняет массивы и image bytes", async ({}, testInfo) => {
  const a = testInfo.outputPath("canonical-a.pptx");
  const b = testInfo.outputPath("canonical-b.pptx");
  const c = testInfo.outputPath("canonical-array-order.pptx");
  const d = testInfo.outputPath("canonical-image-change.pptx");
  const e = testInfo.outputPath("canonical-category-a.pptx");
  const f = testInfo.outputPath("canonical-category-b.pptx");
  const modelA = {
    chartType: "bar", dataLabels: ["A", "B"],
    datasets: [{ label: "S", values: [1, 2] }]
  };
  const modelKeysReordered = {
    datasets: [{ values: [1, 2], label: "S" }],
    dataLabels: ["A", "B"], chartType: "bar"
  };
  const modelArraysReordered = {
    chartType: "bar", dataLabels: ["B", "A"],
    datasets: [{ label: "S", values: [2, 1] }]
  };
  await writeStrictPptx(a, { shapes: [{ storage: "ole", name: "one", model: modelA }], images: [{ target: "image1.png", bytes: "IMAGE-A" }], mtime: new Date("2020-01-01T00:00:00Z") });
  await writeStrictPptx(b, { shapes: [{ storage: "ole", name: "one", model: modelKeysReordered }], images: [{ target: "image1.png", bytes: "IMAGE-A" }], mtime: new Date("2021-01-01T00:00:00Z") });
  await writeStrictPptx(c, { shapes: [{ storage: "ole", name: "one", model: modelArraysReordered }], images: [{ target: "image1.png", bytes: "IMAGE-A" }] });
  await writeStrictPptx(d, { shapes: [{ storage: "ole", name: "one", model: modelA }], images: [{ target: "image1.png", bytes: "IMAGE-B" }] });
  await writeStrictPptx(e, { shapes: [{ storage: "ole", name: "one", model: { ...modelA, categories: ["X"] } }] });
  await writeStrictPptx(f, { shapes: [{ storage: "ole", name: "one", model: { ...modelA, categories: ["Y"] } }] });

  const [oa, ob, oc, od, oe, of] = await Promise.all([
    observePptxFile(a), observePptxFile(b),
    observePptxFile(c), observePptxFile(d),
    observePptxFile(e), observePptxFile(f)
  ]);
  expect(ob.source.byteSha256).not.toBe(oa.source.byteSha256);
  expect(ob.shapes.modelSha256).toBe(oa.shapes.modelSha256);
  expect(ob.shapes.datasetSha256).toBe(oa.shapes.datasetSha256);
  expect(oc.shapes.modelSha256).not.toBe(oa.shapes.modelSha256);
  expect(oc.shapes.datasetSha256).not.toBe(oa.shapes.datasetSha256);
  expect(od.shapes.modelSha256).toBe(oa.shapes.modelSha256);
  expect(od.shapes.datasetSha256).toBe(oa.shapes.datasetSha256);
  expect(od.images.imageSha256).not.toBe(oa.images.imageSha256);
  expect(oe.shapes.datasetSha256).not.toBe(of.shapes.datasetSha256);
});

// eslint-disable-next-line no-empty-pattern -- Playwright требует destructuring.
test("сохраняет порядок, duplicates, storage и отдельные package OLE counts", async ({}, testInfo) => {
  const pptxPath = testInfo.outputPath("shape-order.pptx");
  const duplicate = { chartType: "bar", datasets: [{ label: "A", values: [1] }] };
  await writeStrictPptx(pptxPath, {
    shapes: [
      { storage: "legacy-shape", name: "legacy-1", model: duplicate },
      { storage: "ole", name: "ole-1", model: duplicate },
      { storage: "legacy-shape", name: "legacy-1", model: duplicate }
    ],
    extraOle: "NOT-SLIDER-OLE"
  });

  const observation = await observePptxFile(pptxPath);
  expect(observation.shapes).toMatchObject({
    sliderShapeCount: 3,
    sliderOleShapeCount: 1,
    legacySliderShapeCount: 2,
    packageOleRelationshipCount: 2,
    packageEmbeddingEntryCount: 2
  });
  expect(observation.shapes.ordered.map(shape => [shape.storage, shape.shapeName])).toEqual([
    ["legacy-shape", "SLIDERAIWATERFALLCHART!legacy-1"],
    ["ole", "ole-1"],
    ["legacy-shape", "SLIDERAIWATERFALLCHART!legacy-1"]
  ]);
});

// eslint-disable-next-line no-empty-pattern -- Playwright требует destructuring.
test("наблюдает только явные lock paths без lifecycle inference", async ({}, testInfo) => {
  const pptxPath = testInfo.outputPath("locks.pptx");
  const present = testInfo.outputPath("explicit.lock");
  const absent = testInfo.outputPath("absent.lock");
  const unreadable = testInfo.outputPath("directory.lock");
  await writeStrictPptx(pptxPath, {});
  await writeFile(present, "owner", "utf8");
  await mkdir(unreadable);

  const observation = await observePptxFile(pptxPath, {
    lockPaths: [present, absent, unreadable]
  });
  expect(observation.locks).toEqual([
    { path: path.resolve(present), status: "PRESENT" },
    { path: path.resolve(absent), status: "ABSENT" },
    { path: path.resolve(unreadable), status: "UNREADABLE" }
  ]);
  expect(observation.lifecycle).toBe("NOT_PROVEN");
});

// eslint-disable-next-line no-empty-pattern -- Playwright требует destructuring.
test("отличает корректный пустой OOXML от повреждённого или неполного package", async ({}, testInfo) => {
  const valid = testInfo.outputPath("empty-valid.pptx");
  const validWithoutSlideRels = testInfo.outputPath("empty-without-slide-rels.pptx");
  const truncated = testInfo.outputPath("empty-truncated.pptx");
  const incomplete = testInfo.outputPath("empty-incomplete.pptx");
  await writeStrictPptx(valid, {});
  await writeStrictPptx(validWithoutSlideRels, {});
  await removeZipEntry(
    validWithoutSlideRels, "ppt/slides/_rels/slide1.xml.rels"
  );
  const validBytes = await readFile(valid);
  await writeFile(truncated, validBytes.subarray(0, validBytes.length - 8));
  await writeFile(incomplete, zipSync({
    "[Content_Types].xml": strToU8("<Types/>")
  }));

  await expect(observePptxFile(valid)).resolves.toMatchObject({
    shapes: { sliderShapeCount: 0 },
    images: { count: 0 }
  });
  await expect(observePptxFile(validWithoutSlideRels)).resolves.toMatchObject({
    shapes: { sliderShapeCount: 0 }, images: { count: 0 }
  });
  await expect(observePptxFile(truncated)).rejects.toThrow("PPTX_ZIP_EOCD_MISSING");
  await expect(observePptxFile(incomplete)).rejects.toThrow(
    "PPTX_OOXML_REQUIRED_PART_MISSING"
  );
});

// eslint-disable-next-line no-empty-pattern -- Playwright требует destructuring.
test("не превращает отсутствующие relationship targets в пустой PASS", async ({}, testInfo) => {
  const missingOle = testInfo.outputPath("missing-ole.pptx");
  const missingImage = testInfo.outputPath("missing-image.pptx");
  await writeStrictPptx(missingOle, {
    shapes: [{ storage: "ole", name: "one", model: { chartType: "bar" } }]
  });
  await writeStrictPptx(missingImage, {
    images: [{ target: "image1.png", bytes: "IMAGE" }]
  });
  await removeZipEntry(missingOle, "ppt/embeddings/oleObject1.bin");
  await removeZipEntry(missingImage, "ppt/media/image1.png");

  await expect(observePptxFile(missingOle)).rejects.toThrow("OLE");
  await expect(observePptxFile(missingImage)).rejects.toThrow("изображение");
});

// eslint-disable-next-line no-empty-pattern -- Playwright требует destructuring.
test("применяет configurable declared и actual ZIP bounds только strict API", async ({}, testInfo) => {
  const pptxPath = testInfo.outputPath("limits.pptx");
  await writeStrictPptx(pptxPath, {
    shapes: [{ storage: "ole", name: "one", model: { chartType: "bar" } }]
  });

  await expect(createPptxSnapshot(pptxPath, { maxInputBytes: 16 }))
    .rejects.toThrow("PPTX_LIMIT_INPUT_BYTES");
  await expect(createPptxSnapshot(pptxPath, { maxEntries: 2 }))
    .rejects.toThrow("PPTX_LIMIT_ENTRIES");
  await expect(createPptxSnapshot(pptxPath, { maxEntryUncompressedBytes: 8 }))
    .rejects.toThrow("PPTX_LIMIT_ENTRY_UNCOMPRESSED");
  await expect(createPptxSnapshot(pptxPath, { maxCompressionRatio: 1 }))
    .rejects.toThrow("PPTX_LIMIT_COMPRESSION_RATIO");

  // Старый permissive reader не получает новые strict limits.
  await expect(inspectSliderShapes(pptxPath)).resolves.toHaveLength(1);
});

// eslint-disable-next-line no-empty-pattern -- Playwright требует destructuring.
test("отклоняет duplicate, aliased, encrypted, ZIP64 и inconsistent headers до extraction", async ({}, testInfo) => {
  const duplicate = testInfo.outputPath("duplicate.pptx");
  const aliased = testInfo.outputPath("aliased.pptx");
  const encrypted = testInfo.outputPath("encrypted.pptx");
  const zip64 = testInfo.outputPath("zip64.pptx");
  const mismatch = testInfo.outputPath("header-mismatch.pptx");
  const base = zipSync({
    "[Content_Types].xml": strToU8("<Types/>"),
    "_rels/.rels": strToU8("<Relationships/>"),
    "ppt/presentation.xml": strToU8("<p:presentation/>"),
    "ppt/_rels/presentation.xml.rels": strToU8("<Relationships/>"),
    "x/y": strToU8("A"),
    "x/z": strToU8("B")
  }, { level: 0 });
  await writeFile(duplicate, replaceAllAscii(base, "x/z", "x/y"));
  await writeFile(aliased, replaceAllAscii(base, "x/z", "x/."));
  await writeFile(encrypted, setZipFlags(base, 0x0001));
  await writeFile(zip64, setEocdEntryCount(base, 0xffff));
  await writeFile(mismatch, replaceFirstAscii(base, "x/y", "x/q"));

  await expect(createPptxSnapshot(duplicate)).rejects.toThrow("PPTX_ZIP_ENTRY_DUPLICATE");
  await expect(createPptxSnapshot(aliased)).rejects.toThrow("PPTX_ZIP_ENTRY_NAME_UNSAFE");
  await expect(createPptxSnapshot(encrypted)).rejects.toThrow("PPTX_ZIP_ENCRYPTION_UNSUPPORTED");
  await expect(createPptxSnapshot(zip64)).rejects.toThrow("PPTX_ZIP64_UNSUPPORTED");
  await expect(createPptxSnapshot(mismatch)).rejects.toThrow("PPTX_ZIP_HEADER_MISMATCH");
});

// eslint-disable-next-line no-empty-pattern -- Playwright требует destructuring.
test("проверяет central/local и actual CRC, а не доверяет declared sizes", async ({}, testInfo) => {
  const headerCrc = testInfo.outputPath("header-crc-mismatch.pptx");
  const payloadCrc = testInfo.outputPath("payload-crc-mismatch.pptx");
  const base = zipSync({
    "[Content_Types].xml": strToU8("<Types/>"),
    "_rels/.rels": strToU8("<Relationships/>"),
    "ppt/presentation.xml": strToU8("<p:presentation/>"),
    "ppt/_rels/presentation.xml.rels": strToU8("<Relationships/>"),
    "x/payload.bin": strToU8("ORIGINAL")
  }, { level: 0 });
  await writeFile(headerCrc, corruptCentralCrc(base));
  await writeFile(payloadCrc, replaceFirstAscii(base, "ORIGINAL", "MUTATED!"));

  await expect(createPptxSnapshot(headerCrc)).rejects.toThrow("PPTX_ZIP_HEADER_MISMATCH");
  await expect(createPptxSnapshot(payloadCrc)).rejects.toThrow("PPTX_ZIP_CRC_MISMATCH");
});

// eslint-disable-next-line no-empty-pattern -- Playwright требует destructuring.
test("отклоняет malformed extra fields в local и central headers", async ({}, testInfo) => {
  const pptxPath = testInfo.outputPath("malformed-extra.pptx");
  const bytes = zipSync({
    "[Content_Types].xml": strToU8("<Types/>"),
    "_rels/.rels": strToU8("<Relationships/>"),
    "ppt/presentation.xml": strToU8("<p:presentation/>"),
    "ppt/_rels/presentation.xml.rels": strToU8("<Relationships/>"),
    "x/payload.bin": [strToU8("A"), {
      level: 0, extra: { 2: new Uint8Array([1]) }
    }]
  });
  await writeFile(pptxPath, corruptExtraFieldLength(bytes));

  await expect(createPptxSnapshot(pptxPath)).rejects.toThrow(
    "PPTX_ZIP_EXTRA_TRUNCATED"
  );
});

// eslint-disable-next-line no-empty-pattern -- Playwright требует destructuring.
test("отклоняет malformed relationship XML вместо пустого observation", async ({}, testInfo) => {
  const pptxPath = testInfo.outputPath("malformed-relationships.pptx");
  const malformedAttributes = testInfo.outputPath("malformed-attributes.pptx");
  await writeStrictPptx(pptxPath, {});
  const archive = unzipSync(new Uint8Array(await readFile(pptxPath)));
  archive["ppt/slides/_rels/slide1.xml.rels"] = strToU8(
    '<Relationships><Relationship Id="broken"'
  );
  await writeFile(pptxPath, zipSync(archive));
  await writeStrictPptx(malformedAttributes, {});
  const attributeArchive = unzipSync(new Uint8Array(await readFile(malformedAttributes)));
  attributeArchive["ppt/slides/_rels/slide1.xml.rels"] = strToU8(
    '<Relationships><Relationship Id="broken" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target=\'../media/image1.png\'/></Relationships>'
  );
  await writeFile(malformedAttributes, zipSync(attributeArchive));

  await expect(observePptxFile(pptxPath)).rejects.toThrow(
    "PPTX_RELATIONSHIPS_MALFORMED"
  );
  await expect(observePptxFile(malformedAttributes)).rejects.toThrow(
    "PPTX_RELATIONSHIPS_MALFORMED"
  );
});

// eslint-disable-next-line no-empty-pattern -- Playwright требует destructuring.
test("snapshot не отдаёт mutable archive и не перечитывает заменённый source", async ({}, testInfo) => {
  const pptxPath = testInfo.outputPath("private-snapshot.pptx");
  await writeStrictPptx(pptxPath, {
    shapes: [{ storage: "ole", name: "before", model: { chartType: "bar" } }]
  });
  const snapshot = await createPptxSnapshot(pptxPath);
  const firstEntry = snapshot.entryNames.find(name => name.endsWith("oleObject1.bin"))!;
  const leakedCopy = (await import("../../../../../src/ooxml/pptx-snapshot.js"))
    .readPptxSnapshotEntry(snapshot, firstEntry)!;
  leakedCopy.fill(0);
  await writeStrictPptx(pptxPath, {
    shapes: [{ storage: "ole", name: "after", model: { chartType: "groupedBar" } }]
  });

  expect(inspectSliderShapesFromSnapshot(snapshot)).toMatchObject([{
    shapeName: "before", chartType: "bar"
  }]);
  await expect(inspectSliderShapes(pptxPath)).resolves.toMatchObject([{
    shapeName: "after", chartType: "groupedBar"
  }]);
});

test("traceability волны 1 оставляет два UI-only сценария ORACLE_REQUIRED", () => {
  expect(WAVE_1_FILE_ORACLE_TRACEABILITY).toHaveLength(7);
  expect(WAVE_1_FILE_ORACLE_TRACEABILITY.map(item => item.scenarioId)).toEqual([
    "r7-desktop:01f70b369b679aaf2c7b-695ae25da9e8e1bf816b",
    "r7-desktop:0658a3a77a24fb5be723-f1459cae7609a7bf0b0d",
    "r7-desktop:0cf264d3dfa69cccec24-29291f2a4b1283c77138",
    "r7-desktop:727a85b3565660a191b4-213f3c46ff3f44c59abd",
    "r7-desktop:938b6deb4f2d91680f8a-6f09b8d7a2877c3fdca1",
    "r7-desktop:976b5b1a236692736d10-0cc1c82a410c68966c4d",
    "r7-desktop:aaa6829716ad120aad66-d7a8e0a442e0dce6ae3d"
  ]);
  expect(WAVE_1_FILE_ORACLE_TRACEABILITY.filter(item =>
    item.fileOracleStatus === "ORACLE_REQUIRED"
  ).map(item => item.scenarioId)).toEqual([
    "r7-desktop:0cf264d3dfa69cccec24-29291f2a4b1283c77138",
    "r7-desktop:aaa6829716ad120aad66-d7a8e0a442e0dce6ae3d"
  ]);
  expect(WAVE_1_FILE_ORACLE_TRACEABILITY.every(item =>
    item.changesRegistry === false && item.requiresNativeEvidence === true
  )).toBe(true);
});

async function writeSyntheticPptx(
  filePath: string,
  oleJson?: string,
  legacyJson?: string,
  preview?: string
): Promise<void> {
  const escapedLegacy = legacyJson
    ?.replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;");
  const legacyShape = escapedLegacy
    ? `<p:sp><p:nvSpPr><p:cNvPr id="7" name="SLIDERAIWATERFALLCHART!fixture" title="${escapedLegacy}"/></p:nvSpPr></p:sp>`
    : "";
  const oleShape = oleJson === undefined
    ? ""
    : '<p:graphicFrame><a:graphic><a:graphicData><p:oleObj r:id="rId5"/></a:graphicData></a:graphicFrame>';
  const slideXml =
    `<p:sld xmlns:p="p" xmlns:a="a" xmlns:r="r"><p:cSld><p:spTree>${legacyShape}${oleShape}</p:spTree></p:cSld></p:sld>`;
  const oleRelationship = oleJson === undefined ? "" :
    '<Relationship Id="rId5" Type="oleObject" Target="../embeddings/oleObject1.bin"/>';
  const imageRelationship = preview === undefined ? "" :
    '<Relationship Id="rId6" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/image1.png"/>';
  const relsXml = `<Relationships>${oleRelationship}${imageRelationship}</Relationships>`;
  const entries: Record<string, Uint8Array> = {
    "ppt/slides/slide1.xml": strToU8(slideXml),
    "ppt/slides/_rels/slide1.xml.rels": strToU8(relsXml)
  };
  if (oleJson !== undefined) {
    entries["ppt/embeddings/oleObject1.bin"] = strToU8(
      `BINARY-PREFIX\u0000${oleJson}\u0000BINARY-SUFFIX`
    );
  }
  if (preview !== undefined) {
    entries["ppt/media/image1.png"] = strToU8(preview);
  }
  await writeFile(filePath, zipSync(entries));
}

interface StrictShapeInput {
  storage: "ole" | "legacy-shape";
  name: string;
  model: Record<string, unknown>;
}

async function writeStrictPptx(
  filePath: string,
  options: {
    shapes?: readonly StrictShapeInput[];
    images?: readonly { target: string; bytes: string }[];
    extraOle?: string;
    mtime?: Date;
  }
): Promise<void> {
  const shapes = options.shapes ?? [];
  const relationships: string[] = [];
  const entries: Record<string, Uint8Array> = {
    "[Content_Types].xml": strToU8("<Types/>"),
    "_rels/.rels": strToU8('<Relationships><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/></Relationships>'),
    "ppt/presentation.xml": strToU8("<p:presentation xmlns:p=\"p\"/>") ,
    "ppt/_rels/presentation.xml.rels": strToU8("<Relationships/>")
  };
  let oleIndex = 0;
  const shapeXml = shapes.map(shape => {
    if (shape.storage === "legacy-shape") {
      const title = JSON.stringify(shape.model).replaceAll("&", "&amp;").replaceAll('"', "&quot;");
      return `<p:sp><p:nvSpPr><p:cNvPr id="7" name="SLIDERAIWATERFALLCHART!${shape.name}" title="${title}"/></p:nvSpPr></p:sp>`;
    }
    oleIndex += 1;
    const relationshipId = `rIdOle${oleIndex}`;
    relationships.push(`<Relationship Id="${relationshipId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/oleObject" Target="../embeddings/oleObject${oleIndex}.bin"/>`);
    entries[`ppt/embeddings/oleObject${oleIndex}.bin`] = strToU8(`PREFIX\0${JSON.stringify(shape.model)}\0SUFFIX`);
    return `<p:graphicFrame><a:graphic><a:graphicData><p:oleObj r:id="${relationshipId}" name="${shape.name}"/></a:graphicData></a:graphicFrame>`;
  }).join("");
  if (options.extraOle !== undefined) {
    oleIndex += 1;
    relationships.push(`<Relationship Id="rIdExtra" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/oleObject" Target="../embeddings/oleObject${oleIndex}.bin"/>`);
    entries[`ppt/embeddings/oleObject${oleIndex}.bin`] = strToU8(options.extraOle);
  }
  for (const [index, image] of (options.images ?? []).entries()) {
    relationships.push(`<Relationship Id="rIdImage${index + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/${image.target}"/>`);
    entries[`ppt/media/${image.target}`] = strToU8(image.bytes);
  }
  entries["ppt/slides/slide1.xml"] = strToU8(`<p:sld xmlns:p="p" xmlns:a="a" xmlns:r="r"><p:cSld><p:spTree>${shapeXml}</p:spTree></p:cSld></p:sld>`);
  entries["ppt/slides/_rels/slide1.xml.rels"] = strToU8(`<Relationships>${relationships.join("")}</Relationships>`);
  await writeFile(filePath, zipSync(entries, { mtime: options.mtime }));
}

function sha256(value: string | Uint8Array): string {
  return createHash("sha256").update(value).digest("hex");
}

async function removeZipEntry(filePath: string, entry: string): Promise<void> {
  const archive = unzipSync(new Uint8Array(await readFile(filePath)));
  delete archive[entry];
  await writeFile(filePath, zipSync(archive));
}

function replaceAllAscii(bytes: Uint8Array, from: string, to: string): Uint8Array {
  const result = bytes.slice();
  const needle = Buffer.from(from);
  const replacement = Buffer.from(to);
  expect(replacement.length).toBe(needle.length);
  for (let offset = 0; offset <= result.length - needle.length; offset += 1) {
    if (needle.every((byte, index) => result[offset + index] === byte)) {
      result.set(replacement, offset);
    }
  }
  return result;
}

function replaceFirstAscii(bytes: Uint8Array, from: string, to: string): Uint8Array {
  const result = bytes.slice();
  const offset = Buffer.from(result).indexOf(from);
  expect(offset).toBeGreaterThanOrEqual(0);
  result.set(Buffer.from(to), offset);
  return result;
}

function setZipFlags(bytes: Uint8Array, flags: number): Uint8Array {
  const result = bytes.slice();
  for (let offset = 0; offset <= result.length - 4; offset += 1) {
    const signature = readU32(result, offset);
    if (signature === 0x04034b50) writeU16(result, offset + 6, flags);
    if (signature === 0x02014b50) writeU16(result, offset + 8, flags);
  }
  return result;
}

function corruptCentralCrc(bytes: Uint8Array): Uint8Array {
  const result = bytes.slice();
  for (let offset = 0; offset <= result.length - 4; offset += 1) {
    if (readU32(result, offset) === 0x02014b50) {
      result[offset + 16] = result[offset + 16]! ^ 0xff;
      return result;
    }
  }
  throw new Error("central header fixture не найден");
}

function corruptExtraFieldLength(bytes: Uint8Array): Uint8Array {
  const result = bytes.slice();
  const marker = Uint8Array.from([0x02, 0x00, 0x01, 0x00, 0x01]);
  let found = 0;
  for (let offset = 0; offset <= result.length - marker.length; offset += 1) {
    if (marker.every((byte, index) => result[offset + index] === byte)) {
      result[offset + 2] = 0;
      result[offset + 3] = 0;
      found += 1;
    }
  }
  expect(found).toBe(2);
  return result;
}

function setEocdEntryCount(bytes: Uint8Array, count: number): Uint8Array {
  const result = bytes.slice();
  const signature = Buffer.from([0x50, 0x4b, 0x05, 0x06]);
  const offset = Buffer.from(result).lastIndexOf(signature);
  expect(offset).toBeGreaterThanOrEqual(0);
  writeU16(result, offset + 8, count);
  writeU16(result, offset + 10, count);
  return result;
}

function readU32(bytes: Uint8Array, offset: number): number {
  return (bytes[offset]! | (bytes[offset + 1]! << 8) |
    (bytes[offset + 2]! << 16) | (bytes[offset + 3]! << 24)) >>> 0;
}

function writeU16(bytes: Uint8Array, offset: number, value: number): void {
  bytes[offset] = value & 0xff;
  bytes[offset + 1] = (value >>> 8) & 0xff;
}
