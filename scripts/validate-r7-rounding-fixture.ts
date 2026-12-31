import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";

import { loadR7Options } from "../src/config/r7-options.js";
import {
  getLegacyRoundingVisualFile,
  validateLegacyRoundingFixture
} from "../src/fixtures/legacy-rounding-fixture.js";
import { inspectSliderShapes } from "../src/ooxml/pptx-inspector.js";

const CHART_TYPE = process.argv.includes("--chart-type=100percent")
  ? "100percent" : "bar";
const PREFIX = CHART_TYPE === "bar" ? "rounding-legacy" : "100percent-rounding-legacy";
const PRESENTATION = `${PREFIX}-baseline.pptx`;
const EVIDENCE = `${PREFIX}-baseline.json`;
const TECHNICAL_ONLY = process.argv.slice(2).includes("--technical");

try {
  const options = loadR7Options();
  const presentationPath = path.join(options.artifactRoot, PRESENTATION);
  const evidencePath = path.join(options.artifactRoot, EVIDENCE);
  const raw = JSON.parse(await readFile(evidencePath, "utf8")) as unknown;
  const visualFile = getLegacyRoundingVisualFile(raw);
  const visualPath = path.join(options.artifactRoot, visualFile);
  const [presentation, visual, shapes] = await Promise.all([
    readFile(presentationPath),
    readFile(visualPath),
    inspectSliderShapes(presentationPath)
  ]);
  const fixture = validateLegacyRoundingFixture(raw, {
    presentationSha256: sha256(presentation),
    oleCount: shapes.filter(shape => shape.storage === "ole").length,
    visualFile,
    visualSha256: sha256(visual)
  }, { requireVisualApproval: !TECHNICAL_ONLY });

  console.log(JSON.stringify({
    status: "PASS",
    schemaVersion: fixture.schemaVersion,
    legacyBuildId: fixture.legacyBuildId,
    oleCount: fixture.oleCount,
    visualReview: fixture.visual.reviewStatus,
    validationMode: TECHNICAL_ONLY ? "technical" : "full-visual",
    chartType: CHART_TYPE
  }, null, 2));
} catch (error) {
  console.error(JSON.stringify({
    status: "BLOCKED",
    reason: error instanceof Error ? error.message : String(error)
  }, null, 2));
  process.exitCode = 2;
}

function sha256(content: Buffer): string {
  return createHash("sha256").update(content).digest("hex");
}
