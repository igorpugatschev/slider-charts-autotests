
import { expect,test } from "@playwright/test";
import { unzipArchive,zipArchive } from "../../../../../src/ooxml/async-archive.js";
export function register01(){

test("асинхронные архивы сохраняют бинарные данные, Unicode и пустые файлы", async () => {
  const bytes = Uint8Array.from([0, 255, 128, 42]);
  const original = bytes.slice();
  const archives = await Promise.all([0, 1, 2].map(async (index) => {
    const archive = await zipArchive({ [`Диаграмма/${index}.bin`]: bytes, "empty": new Uint8Array() });
    return await unzipArchive(archive);
  }));
  for (const [index, entries] of archives.entries()) {
    expect(entries[`Диаграмма/${index}.bin`]).toEqual(original);
    expect(entries.empty).toHaveLength(0);
    expect(Object.keys(entries)).toHaveLength(2);
  }
  expect(bytes).toEqual(original);
});
}

export function register02(){

test("повреждённый ZIP отклоняет Promise", async () => {
  await expect(unzipArchive(Uint8Array.from([1, 2, 3]))).rejects.toThrow();
});
}
