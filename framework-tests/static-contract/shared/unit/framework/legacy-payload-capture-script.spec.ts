import { readFile } from "node:fs/promises";
import path from "node:path";

import { expect, test } from "@playwright/test";

test("legacy payload capture имеет restore finally и безопасный cleanup", async () => {
  const script = await readFile(path.join(
    process.cwd(), "scripts", "run-r7-legacy-payload-capture.ps1"
  ), "utf8");
  expect(script).toContain("R7_PROCESS_RUNNING");
  expect(script).toContain("LEGACY_PAYLOAD_COPY_MISMATCH");
  expect(script).toContain("finally {");
  expect(script).toContain("ACTIVE_PAYLOAD_RESTORE_MISMATCH");
  expect(script).toContain("Assert-SafeSwapPath");
  expect(script).toContain("Remove-Item -LiteralPath $legacyCopy -Recurse -Force");
});
