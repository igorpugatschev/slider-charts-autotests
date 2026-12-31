import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';

/**
 * Семантический дайджест входов паритета. Покрывает фактическое содержимое
 * spec-файлов, CLI, общих helper/fixture/oracle-модулей и baseline, поэтому
 * изменение утверждения или oracle при том же наборе ID меняет revision и
 * обесценивает старый receipt. Сам manifest в дайджест не входит.
 */
export interface ContentInput { path: string; files: number; sha256: string; }

export const REVISION_TAG = 'platform-parity-v2';

const sha256 = (value: string | Buffer): string => createHash('sha256').update(value).digest('hex');
export const normalizePath = (value: string): string => value.replaceAll('\\', '/');

/** Файлы каталога рекурсивно; отсутствующий каталог — пустой список. */
export async function walkFiles(root: string, relative: string): Promise<string[]> {
  const absolute = path.join(root, relative);
  const entries = await readdir(absolute, { recursive: true, withFileTypes: true }).catch(() => []);
  return entries
    .filter(entry => entry.isFile())
    .map(entry => normalizePath(path.join(entry.parentPath, entry.name).slice(root.length + 1)))
    .sort();
}

/**
 * Групповой дайджест: sha256 по отсортированным `путь:sha256` файлов.
 *
 * Путь в строке дайджеста всегда приведён к виду относительно корня
 * checkout, поэтому дайджест не зависит от места checkout и одинаков у
 * разных писателей и CI. Абсолютный путь допускается и тоже приводится к
 * относительному.
 */
export async function digestGroup(root: string, role: string, files: string[]): Promise<ContentInput> {
  const unique = [...new Set(files.map(normalizePath))].sort();
  const lines: string[] = [];
  for (const file of unique) {
    const absolute = path.isAbsolute(file) ? file : path.join(root, file);
    const content = await readFile(absolute).catch(() => undefined);
    const relative = path.isAbsolute(file) ? normalizePath(path.relative(root, file)) : normalizePath(file);
    lines.push(`${relative}:${content ? sha256(content) : 'MISSING'}`);
  }
  return { path: role, files: unique.length, sha256: sha256(lines.join('\n')) };
}

/**
 * Транзитивное замыкание относительных импортов: реальные helper-модули,
 * правила разбора и определения входов, которые влияют на поведение CLI.
 * Несуществующие цели не считаются входом.
 */
export async function transitiveImports(root: string, files: string[]): Promise<string[]> {
  const seen = new Set<string>();
  const queued = new Set<string>();
  const queue: string[] = [];
  const push = (file: string): void => {
    if (queued.has(file)) return;
    queued.add(file);
    queue.push(file);
  };
  for (const file of files) push(normalizePath(file));
  while (queue.length) {
    const current = queue.shift() as string;
    if (seen.has(current)) continue;
    const absolute = path.join(root, current);
    const source = await readFile(absolute, 'utf8').catch(() => undefined);
    if (source === undefined) continue;
    seen.add(current);
    for (const match of source.matchAll(/(?:from|import)\s*\(?\s*["'](\.[^"']+)["']/g)) {
      const specifier = match[1] as string;
      const resolved = normalizePath(path.posix.normalize(path.posix.join(path.posix.dirname(current), specifier)));
      push(resolved);
      if (resolved.endsWith('.js')) push(resolved.replace(/\.js$/, '.ts'));
    }
  }
  return [...seen].sort();
}

export function contentDigest(inputs: ContentInput[]): string {
  return sha256(JSON.stringify([...inputs].sort((left, right) => left.path.localeCompare(right.path))));
}

export function manifestRevision(digest: string): string {
  return `${REVISION_TAG}-${digest.slice(0, 12)}`;
}
