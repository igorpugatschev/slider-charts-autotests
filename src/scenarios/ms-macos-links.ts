/** Только собственная копия XLSX: исходная книга пользователя не изменяется. */
import {readFile, writeFile, rename, rm} from "node:fs/promises";
import {createHash, randomUUID} from "node:crypto";
import assert from "node:assert/strict";
import {strFromU8, strToU8} from "fflate";
import {unzipArchive, zipArchive} from "../ooxml/async-archive.js";
const digest = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
export async function replaceMacTestSourceB2(file: string, before: number, after: number): Promise<void> {
  assert.ok(Number.isSafeInteger(before) && Number.isSafeInteger(after), "SOURCE_VALUE_INVALID");
  const original = await readFile(file), archive = await unzipArchive(original);
  const key = "xl/worksheets/sheet1.xml";
  assert.ok(archive[key], "SOURCE_SHEET_MISSING");
  const xml = strFromU8(archive[key]);
  const cells = [...xml.matchAll(/<c\b[^>]*\br="B2"[^>]*>[\s\S]*?<\/c>/g)];
  assert.equal(cells.length, 1, "SOURCE_B2_NOT_UNIQUE");
  const cell = cells[0]![0], old = `<v>${before}</v>`;
  assert.ok(cell.includes(old), "SOURCE_VALUE_MISMATCH");
  archive[key] = strToU8(xml.replace(cell, cell.replace(old, `<v>${after}</v>`)));
  const temporary = `${file}.${randomUUID()}.qa-tmp`;
  await writeFile(temporary, await zipArchive(archive), {flag: "wx", mode: 0o600});
  try {
    assert.equal(digest(await readFile(file)), digest(original), "SOURCE_CHANGED");
    await rename(temporary, file);
  } finally {await rm(temporary, {force: true});}
}
