import { constants, type BigIntStats } from "node:fs";
import { lstat, open, realpath } from "node:fs/promises";
import path from "node:path";

const unsafe = (): never => { throw new Error("PAYLOAD_CLI_INPUT_UNSAFE"); };
const tooLarge = (): never => { throw new Error("PAYLOAD_CLI_INPUT_TOO_LARGE"); };

function signature(stat: BigIntStats): string {
  return [stat.dev, stat.ino, stat.size, stat.mtimeNs, stat.ctimeNs, stat.nlink].join(":");
}

async function qualifyPath(root: string, file: string): Promise<void> {
  if (!path.isAbsolute(file) || path.resolve(file) !== file || await realpath(root) !== root) unsafe();
  const relative = path.relative(root, file);
  if (!relative || relative.split(path.sep).includes("..") || path.isAbsolute(relative)) unsafe();
  let current = root;
  for (const part of relative.split(path.sep)) {
    current = path.join(current, part);
    if ((await lstat(current)).isSymbolicLink()) unsafe();
  }
  if (await realpath(file) !== file) unsafe();
}

/** Читает metadata bytes через квалифицированный fd без link/type/race обхода. */
export async function readSafeMetadataFile(file: string, limit: number): Promise<Buffer> {
  const root = path.dirname(file);
  await qualifyPath(root, file);
  const beforePath = await lstat(file, { bigint: true });
  if (!beforePath.isFile() || beforePath.nlink !== 1n) unsafe();
  if (beforePath.size > BigInt(limit)) tooLarge();
  const handle = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const before = await handle.stat({ bigint: true });
    if (!before.isFile() || signature(beforePath) !== signature(before)) unsafe();
    const chunks: Buffer[] = [];
    let size = 0;
    for (;;) {
      const buffer = Buffer.alloc(Math.min(1024 * 1024, limit + 1 - size));
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, null);
      if (!bytesRead) break;
      size += bytesRead;
      if (size > limit) tooLarge();
      chunks.push(buffer.subarray(0, bytesRead));
    }
    await qualifyPath(root, file);
    const after = await handle.stat({ bigint: true });
    const afterPath = await lstat(file, { bigint: true });
    if (signature(before) !== signature(after) || signature(before) !== signature(afterPath) || BigInt(size) !== before.size) unsafe();
    return Buffer.concat(chunks, size);
  } finally {
    await handle.close();
  }
}
