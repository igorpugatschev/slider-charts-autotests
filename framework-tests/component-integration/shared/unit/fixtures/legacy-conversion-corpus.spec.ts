
import { expect,test } from "@playwright/test";
import { mkdtemp,realpath,rm,writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { readLegacyCorpus } from "../../../../../src/fixtures/legacy-conversion-corpus.js";
export function register08(){
test("Wrong fixture SHA отклоняется до OOXML разбора", async () => {
  const folder = await mkdtemp(path.join(await realpath(os.tmpdir()), "corpus-oracle-"));
  try { const file = path.join(folder, "wrong.pptx"); await writeFile(file, "DUMMY"); await expect(readLegacyCorpus(file)).rejects.toThrow("SOURCE_SHA256"); }
  finally { await rm(folder, { recursive: true, force: true }); }
});
}
