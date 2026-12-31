import { createHash } from "node:crypto";
import { constants, type BigIntStats } from "node:fs";
import { lstat, open } from "node:fs/promises";
import path from "node:path";

import { unzipArchive } from "./async-archive.js";

export interface PptxSnapshotLimits {
  readonly maxInputBytes: number;
  readonly maxEntries: number;
  readonly maxEntryUncompressedBytes: number;
  readonly maxTotalUncompressedBytes: number;
  readonly maxCompressionRatio: number;
}

export const DEFAULT_PPTX_SNAPSHOT_LIMITS: Readonly<PptxSnapshotLimits> =
  Object.freeze({
    maxInputBytes: 128 * 1024 * 1024,
    maxEntries: 4096,
    maxEntryUncompressedBytes: 64 * 1024 * 1024,
    maxTotalUncompressedBytes: 512 * 1024 * 1024,
    maxCompressionRatio: 100
  });

export interface PptxSnapshot {
  readonly sourcePath: string;
  readonly byteLength: number;
  readonly byteSha256: string;
  readonly entryNames: readonly string[];
  readonly limits: Readonly<PptxSnapshotLimits>;
}

interface ZipEntryDeclaration {
  readonly name: string;
  readonly crc32: number;
  readonly compressedSize: number;
  readonly uncompressedSize: number;
}

interface CentralDirectory {
  readonly eocd: number;
  readonly entryCount: number;
  readonly offset: number;
}

const archives = new WeakMap<PptxSnapshot, ReadonlyMap<string, Uint8Array>>();

export async function createPptxSnapshot(
  sourcePath: string,
  limitOverrides: Partial<PptxSnapshotLimits> = {}
): Promise<PptxSnapshot> {
  const limits = limitsFrom(limitOverrides);
  const resolved = path.resolve(sourcePath);
  const beforePath = await lstat(resolved, { bigint: true });
  assertRegularSource(beforePath);
  if (beforePath.size > BigInt(limits.maxInputBytes)) {
    fail("PPTX_LIMIT_INPUT_BYTES");
  }
  const flags = constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0);
  const handle = await open(resolved, flags);
  let bytes: Buffer;
  try {
    const beforeHandle = await handle.stat({ bigint: true });
    assertSameFile(beforePath, beforeHandle);
    bytes = await handle.readFile();
    const afterHandle = await handle.stat({ bigint: true });
    const afterPath = await lstat(resolved, { bigint: true });
    assertStableRead(beforeHandle, afterHandle, afterPath, bytes.byteLength);
  } finally {
    await handle.close();
  }
  if (bytes.byteLength > limits.maxInputBytes) fail("PPTX_LIMIT_INPUT_BYTES");
  const declarations = preflightZip(bytes, limits);
  const unpacked = await unzipArchive(new Uint8Array(bytes));
  validateActualArchive(unpacked, declarations, limits);
  validateOoxmlPackage(unpacked);

  const archive = new Map<string, Uint8Array>();
  for (const declaration of declarations) {
    archive.set(declaration.name, unpacked[declaration.name]!.slice());
  }
  const snapshot: PptxSnapshot = Object.freeze({
    sourcePath: resolved,
    byteLength: bytes.byteLength,
    byteSha256: createHash("sha256").update(bytes).digest("hex"),
    entryNames: Object.freeze(declarations.map(entry => entry.name)),
    limits
  });
  archives.set(snapshot, archive);
  return snapshot;
}

export function readPptxSnapshotEntry(
  snapshot: PptxSnapshot,
  name: string
): Uint8Array | undefined {
  const bytes = requireArchive(snapshot).get(name);
  return bytes?.slice();
}

function requireArchive(snapshot: PptxSnapshot): ReadonlyMap<string, Uint8Array> {
  const archive = archives.get(snapshot);
  if (!archive) fail("PPTX_SNAPSHOT_INVALID");
  return archive;
}

function limitsFrom(overrides: Partial<PptxSnapshotLimits>): Readonly<PptxSnapshotLimits> {
  const limits = { ...DEFAULT_PPTX_SNAPSHOT_LIMITS, ...overrides };
  for (const [name, value] of Object.entries(limits)) {
    if (!Number.isSafeInteger(value) || value <= 0) {
      fail(`PPTX_LIMIT_INVALID:${name}`);
    }
  }
  return Object.freeze(limits);
}

function assertRegularSource(stats: BigIntStats): void {
  if (!stats.isFile() || stats.isSymbolicLink()) fail("PPTX_SOURCE_NOT_REGULAR");
}

function assertSameFile(left: BigIntStats, right: BigIntStats): void {
  if (left.dev !== right.dev || left.ino !== right.ino) {
    fail("PPTX_SNAPSHOT_CHANGED");
  }
}

function assertStableRead(
  before: BigIntStats,
  afterHandle: BigIntStats,
  afterPath: BigIntStats,
  bytesRead: number
): void {
  assertRegularSource(afterPath);
  assertSameFile(before, afterHandle);
  assertSameFile(afterHandle, afterPath);
  if (
    before.size !== afterHandle.size ||
    before.mtimeNs !== afterHandle.mtimeNs ||
    before.ctimeNs !== afterHandle.ctimeNs ||
    afterHandle.size !== BigInt(bytesRead)
  ) {
    fail("PPTX_SNAPSHOT_CHANGED");
  }
}

function preflightZip(
  bytes: Uint8Array,
  limits: Readonly<PptxSnapshotLimits>
): ZipEntryDeclaration[] {
  const central = readCentralDirectory(bytes, limits);
  const entries: ZipEntryDeclaration[] = [];
  const names = new Set<string>();
  const ranges: Array<readonly [number, number]> = [];
  let offset = central.offset;
  let total = 0;
  for (let index = 0; index < central.entryCount; index += 1) {
    const parsed = readCentralEntry(
      bytes, offset, central.eocd, central.offset, limits, names
    );
    entries.push(parsed.declaration);
    ranges.push(parsed.range);
    total += parsed.declaration.uncompressedSize;
    if (total > limits.maxTotalUncompressedBytes) fail("PPTX_LIMIT_TOTAL_UNCOMPRESSED");
    offset = parsed.nextOffset;
  }
  if (offset !== central.eocd) fail("PPTX_ZIP_CENTRAL_DIRECTORY");
  assertNonOverlapping(ranges);
  return entries;
}

function readCentralDirectory(
  bytes: Uint8Array,
  limits: Readonly<PptxSnapshotLimits>
): CentralDirectory {
  const eocd = findEndOfCentralDirectory(bytes);
  const disk = u16(bytes, eocd + 4);
  const centralDisk = u16(bytes, eocd + 6);
  const entriesOnDisk = u16(bytes, eocd + 8);
  const entryCount = u16(bytes, eocd + 10);
  const centralSize = u32(bytes, eocd + 12);
  const centralOffset = u32(bytes, eocd + 16);
  const commentLength = u16(bytes, eocd + 20);
  if (eocd + 22 + commentLength !== bytes.length) fail("PPTX_ZIP_TRAILING_DATA");
  if (disk !== 0 || centralDisk !== 0 || entriesOnDisk !== entryCount) {
    fail("PPTX_ZIP_MULTIDISK_UNSUPPORTED");
  }
  if (
    entryCount === 0xffff || centralSize === 0xffffffff ||
    centralOffset === 0xffffffff || hasZip64Locator(bytes, eocd)
  ) {
    fail("PPTX_ZIP64_UNSUPPORTED");
  }
  if (entryCount > limits.maxEntries) fail("PPTX_LIMIT_ENTRIES");
  if (centralOffset + centralSize !== eocd) fail("PPTX_ZIP_CENTRAL_DIRECTORY");
  return { eocd, entryCount, offset: centralOffset };
}

function readCentralEntry(
  bytes: Uint8Array,
  offset: number,
  eocd: number,
  centralOffset: number,
  limits: Readonly<PptxSnapshotLimits>,
  names: Set<string>
): {
  declaration: ZipEntryDeclaration;
  range: readonly [number, number];
  nextOffset: number;
} {
  requireSignature(bytes, offset, 0x02014b50, "PPTX_ZIP_CENTRAL_DIRECTORY");
  const flags = u16(bytes, offset + 8);
  const method = u16(bytes, offset + 10);
  const crc32 = u32(bytes, offset + 16);
  const compressedSize = u32(bytes, offset + 20);
  const uncompressedSize = u32(bytes, offset + 24);
  const nameLength = u16(bytes, offset + 28);
  const extraLength = u16(bytes, offset + 30);
  const entryCommentLength = u16(bytes, offset + 32);
  const startDisk = u16(bytes, offset + 34);
  const localOffset = u32(bytes, offset + 42);
  const nextOffset = offset + 46 + nameLength + extraLength + entryCommentLength;
  if (nextOffset > eocd) fail("PPTX_ZIP_TRUNCATED");
  if (startDisk !== 0) fail("PPTX_ZIP_MULTIDISK_UNSUPPORTED");
  const nameBytes = bytes.subarray(offset + 46, offset + 46 + nameLength);
  const extra = bytes.subarray(
    offset + 46 + nameLength, offset + 46 + nameLength + extraLength
  );
  validateFeatures(flags, method, extra);
  const name = decodeName(nameBytes, (flags & 0x0800) !== 0);
  validateEntryName(name, names);
  validateDeclaredBounds(compressedSize, uncompressedSize, limits);
  return {
    declaration: { name, crc32, compressedSize, uncompressedSize },
    range: validateLocalHeader(
      bytes, localOffset, nameBytes, flags, method,
      crc32, compressedSize, uncompressedSize, centralOffset
    ),
    nextOffset
  };
}

function findEndOfCentralDirectory(bytes: Uint8Array): number {
  const first = Math.max(0, bytes.length - 65_557);
  for (let offset = bytes.length - 22; offset >= first; offset -= 1) {
    if (u32(bytes, offset) === 0x06054b50) return offset;
  }
  fail("PPTX_ZIP_EOCD_MISSING");
}

function hasZip64Locator(bytes: Uint8Array, eocd: number): boolean {
  return eocd >= 20 && u32(bytes, eocd - 20) === 0x07064b50;
}

function validateFeatures(flags: number, method: number, extra: Uint8Array): void {
  if ((flags & 0x0001) !== 0 || (flags & 0x0040) !== 0) {
    fail("PPTX_ZIP_ENCRYPTION_UNSUPPORTED");
  }
  if ((flags & 0x2020) !== 0) fail("PPTX_ZIP_FEATURE_UNSUPPORTED");
  if (method !== 0 && method !== 8) fail(`PPTX_ZIP_METHOD_UNSUPPORTED:${method}`);
  validateExtraFields(extra);
}

function validateExtraFields(extra: Uint8Array): void {
  for (let offset = 0; offset < extra.length;) {
    if (offset + 4 > extra.length) fail("PPTX_ZIP_EXTRA_TRUNCATED");
    const id = u16(extra, offset);
    const size = u16(extra, offset + 2);
    if (offset + 4 + size > extra.length) fail("PPTX_ZIP_EXTRA_TRUNCATED");
    if (id === 0x0001) fail("PPTX_ZIP64_UNSUPPORTED");
    offset += 4 + size;
  }
}

function decodeName(bytes: Uint8Array, utf8: boolean): string {
  if (!utf8 && bytes.some(byte => byte > 0x7f)) fail("PPTX_ZIP_NAME_ENCODING");
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    fail("PPTX_ZIP_NAME_ENCODING");
  }
}

function validateEntryName(name: string, names: Set<string>): void {
  if (
    !name || name.includes("\\") || name.includes("\0") ||
    path.posix.isAbsolute(name) || path.posix.normalize(name) !== name ||
    /^[A-Za-z]:/.test(name)
  ) {
    fail("PPTX_ZIP_ENTRY_NAME_UNSAFE");
  }
  const folded = name.toLowerCase();
  if ([...names].some(existing => existing.toLowerCase() === folded)) {
    fail("PPTX_ZIP_ENTRY_DUPLICATE");
  }
  names.add(name);
}

function validateDeclaredBounds(
  compressed: number,
  uncompressed: number,
  limits: Readonly<PptxSnapshotLimits>
): void {
  if (uncompressed > limits.maxEntryUncompressedBytes) {
    fail("PPTX_LIMIT_ENTRY_UNCOMPRESSED");
  }
  if (uncompressed > 0 && compressed === 0) fail("PPTX_ZIP_SIZE_INCONSISTENT");
  if (compressed > 0 && uncompressed / compressed > limits.maxCompressionRatio) {
    fail("PPTX_LIMIT_COMPRESSION_RATIO");
  }
}

function validateLocalHeader(
  bytes: Uint8Array,
  offset: number,
  centralName: Uint8Array,
  centralFlags: number,
  centralMethod: number,
  centralCrc32: number,
  compressedSize: number,
  uncompressedSize: number,
  centralOffset: number
): readonly [number, number] {
  requireSignature(bytes, offset, 0x04034b50, "PPTX_ZIP_LOCAL_HEADER");
  const flags = u16(bytes, offset + 6);
  const method = u16(bytes, offset + 8);
  const localCrc32 = u32(bytes, offset + 14);
  const localCompressed = u32(bytes, offset + 18);
  const localUncompressed = u32(bytes, offset + 22);
  const nameLength = u16(bytes, offset + 26);
  const extraLength = u16(bytes, offset + 28);
  const dataOffset = offset + 30 + nameLength + extraLength;
  const end = dataOffset + compressedSize;
  if (end > centralOffset) fail("PPTX_ZIP_TRUNCATED");
  if (flags !== centralFlags || method !== centralMethod) {
    fail("PPTX_ZIP_HEADER_MISMATCH");
  }
  const localName = bytes.subarray(offset + 30, offset + 30 + nameLength);
  if (!equalBytes(localName, centralName)) fail("PPTX_ZIP_HEADER_MISMATCH");
  validateExtraFields(bytes.subarray(
    offset + 30 + nameLength, offset + 30 + nameLength + extraLength
  ));
  if ((flags & 0x0008) === 0) {
    if (
      localCrc32 !== centralCrc32 ||
      localCompressed !== compressedSize || localUncompressed !== uncompressedSize
    ) {
      fail("PPTX_ZIP_HEADER_MISMATCH");
    }
  } else if (
    (localCrc32 !== 0 && localCrc32 !== centralCrc32) ||
    (localCompressed !== 0 && localCompressed !== compressedSize) ||
    (localUncompressed !== 0 && localUncompressed !== uncompressedSize)
  ) {
    fail("PPTX_ZIP_HEADER_MISMATCH");
  }
  return [offset, end];
}

function assertNonOverlapping(ranges: Array<readonly [number, number]>): void {
  ranges.sort((left, right) => left[0] - right[0]);
  for (let index = 1; index < ranges.length; index += 1) {
    if (ranges[index]![0] < ranges[index - 1]![1]) {
      fail("PPTX_ZIP_ENTRY_OVERLAP");
    }
  }
}

function validateActualArchive(
  archive: Record<string, Uint8Array>,
  declarations: readonly ZipEntryDeclaration[],
  limits: Readonly<PptxSnapshotLimits>
): void {
  const actualNames = Object.keys(archive);
  if (actualNames.length !== declarations.length) fail("PPTX_ZIP_ENTRY_SET_MISMATCH");
  let total = 0;
  for (const declaration of declarations) {
    const bytes = archive[declaration.name];
    if (!bytes) fail("PPTX_ZIP_ENTRY_SET_MISMATCH");
    if (bytes.byteLength !== declaration.uncompressedSize) {
      fail("PPTX_ZIP_ACTUAL_SIZE_MISMATCH");
    }
    if (crc32(bytes) !== declaration.crc32) fail("PPTX_ZIP_CRC_MISMATCH");
    if (bytes.byteLength > limits.maxEntryUncompressedBytes) {
      fail("PPTX_LIMIT_ENTRY_UNCOMPRESSED");
    }
    total += bytes.byteLength;
    if (total > limits.maxTotalUncompressedBytes) {
      fail("PPTX_LIMIT_TOTAL_UNCOMPRESSED");
    }
  }
}

function validateOoxmlPackage(archive: Record<string, Uint8Array>): void {
  for (const required of [
    "[Content_Types].xml",
    "_rels/.rels",
    "ppt/presentation.xml",
    "ppt/_rels/presentation.xml.rels"
  ]) {
    if (!archive[required]) fail(`PPTX_OOXML_REQUIRED_PART_MISSING:${required}`);
  }
}

function equalBytes(left: Uint8Array, right: Uint8Array): boolean {
  return left.length === right.length && left.every((byte, index) => byte === right[index]);
}

const CRC32_TABLE = Uint32Array.from({ length: 256 }, (_, value) => {
  let crc = value;
  for (let bit = 0; bit < 8; bit += 1) {
    crc = (crc & 1) !== 0 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
  }
  return crc >>> 0;
});

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = CRC32_TABLE[(crc ^ byte) & 0xff]! ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function requireSignature(
  bytes: Uint8Array,
  offset: number,
  expected: number,
  code: string
): void {
  if (offset < 0 || offset + 4 > bytes.length || u32(bytes, offset) !== expected) {
    fail(code);
  }
}

function u16(bytes: Uint8Array, offset: number): number {
  return readLittleEndian(bytes, offset, 2);
}

function u32(bytes: Uint8Array, offset: number): number {
  return readLittleEndian(bytes, offset, 4);
}

function readLittleEndian(bytes: Uint8Array, offset: number, width: 2 | 4): number {
  if (offset < 0 || offset + width > bytes.length) fail("PPTX_ZIP_TRUNCATED");
  const view = new DataView(bytes.buffer, bytes.byteOffset + offset, width);
  return width === 2 ? view.getUint16(0, true) : view.getUint32(0, true);
}

function fail(code: string): never {
  throw new Error(code);
}
