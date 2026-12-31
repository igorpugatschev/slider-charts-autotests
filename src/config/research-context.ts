import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import ts from 'typescript';
import { runSubprocess } from './async-subprocess.js';

export function analyzeSourceText(file: string, text: string) {
  const imports: Array<{ target: string; line: number }> = [], symbols: Array<{ name: string; line: number }> = [], calls: Array<{ syntax: string; line: number; resolution: 'EXTRACTED_SYNTAX' | 'DYNAMIC_RUNTIME' }> = [];
  if (!/\.(?:[cm]?js|tsx?)$/.test(file)) return { imports, symbols, calls, limitation: 'AST_NOT_SUPPORTED: exact file/hash and Git delta only' };
  const ast = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const line = (node: ts.Node) => ast.getLineAndCharacterOfPosition(node.getStart(ast)).line + 1;
  const visit = (node: ts.Node): void => {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) imports.push({ target: node.moduleSpecifier.text, line: line(node) });
    if ((ts.isFunctionDeclaration(node) || ts.isClassDeclaration(node) || ts.isMethodDeclaration(node)) && node.name) symbols.push({ name: node.name.getText(ast), line: line(node) });
    if (ts.isCallExpression(node)) {
      const direct = ts.isIdentifier(node.expression) || ts.isPropertyAccessExpression(node.expression);
      calls.push({ syntax: direct ? node.expression.getText(ast) : '<dynamic>', line: line(node), resolution: direct ? 'EXTRACTED_SYNTAX' : 'DYNAMIC_RUNTIME' });
    }
    ts.forEachChild(node, visit);
  };
  visit(ast);
  return { imports, symbols, calls, limitation: 'Call syntax is not a resolved semantic edge; runtime events/IPC require evidence' };
}

type GitReader = (args: string[]) => Promise<string>;
interface ChangedFile { status: string; file: string; oldFile?: string; }
async function awaitSiblings<T>(pending:Promise<T>[]):Promise<T[]> {
  const results=await Promise.allSettled(pending);
  const errors=results.flatMap(result=>result.status==='rejected'?[result.reason as unknown]:[]);
  if(errors.length===1)throw errors[0];
  if(errors.length)throw new AggregateError(errors,'RESEARCH_GIT_FAILED: independent requests',{cause:errors[0]});
  return results.map(result=>(result as PromiseFulfilledResult<T>).value);
}
function gitReader(source: string, execute: typeof runSubprocess): GitReader {
  return async args => {
    const result = await execute('git', ['-C', source, ...args], { maxOutputBytes: 4 * 1024 * 1024 });
    if (result.code !== 0 || result.signal || result.truncated || result.aborted || result.timedOut) throw Error('RESEARCH_GIT_FAILED:' + args[0]);
    return result.stdout;
  };
}
function validateReferences(base: string, head: string): void {
  if (!base || [base, head].some(ref => ref.startsWith('-') || ref.includes('\0'))) throw Error('RESEARCH_INVALID_REF');
}
function parseChangedFiles(changes: string): ChangedFile[] {
  const fields = changes.split('\0').filter(Boolean), files: ChangedFile[] = [];
  for (let index = 0; index < fields.length;) {
    const status = fields[index++]!, first = fields[index++]!, renamed = /^[RC]/.test(status);
    const file = renamed ? fields[index++]! : first;
    if (!file) throw Error('RESEARCH_INVALID_DIFF');
    files.push({ status, file, ...(renamed ? { oldFile: first } : {}) });
  }
  return files;
}
function allowedSource(file: string): boolean {
  return !file.split(/[\\/]/).some(part => /^\.env(?:\.|$)|^(?:auth|credentials|secrets)(?:\.|$)/i.test(part)) && /\.(?:[cm]?js|tsx?|cs)$/.test(file);
}
async function readModules(files: ChangedFile[], head: string, git: GitReader): Promise<unknown[]> {
  const selected = files.filter(item => !item.status.startsWith('D') && allowedSource(item.file));
  const modules: unknown[] = [];
  // Ограниченный параллелизм I/O; AST-преобразования не создают фоновых процессов.
  for (let index = 0; index < selected.length; index += 6) {
    const batch = await awaitSiblings(selected.slice(index, index + 6).map(async item => {
      const text = await git(['show', `${head}:${item.file}`]);
      return { ...item, sha256: createHash('sha256').update(text).digest('hex'), ...analyzeSourceText(item.file, text) };
    }));
    modules.push(...batch);
  }
  return modules;
}
/** Исследовательский пакет из точных Git blobs; без skills, MCP и чтения активных env/auth. */
export async function createResearchContext(options: { source: string; base: string; head?: string; artifactRoot?: string }, execute: typeof runSubprocess = runSubprocess) {
  const source = path.resolve(options.source), head = options.head ?? 'HEAD';
  validateReferences(options.base, head);
  const git = gitReader(source, execute);
  const [actualHead, baseSha, headSha, dirty] = await awaitSiblings([git(['rev-parse', 'HEAD']), git(['rev-parse', '--verify', options.base + '^{commit}']), git(['rev-parse', '--verify', head + '^{commit}']), git(['status', '--porcelain'])]) as [string,string,string,string];
  const files = parseChangedFiles(await git(['diff', '--name-status', '-z', baseSha.trim(), headSha.trim(), '--']));
  const modules = await readModules(files, headSha.trim(), git);
  const output = path.join(path.resolve(options.artifactRoot ?? path.join(process.cwd(), 'artifacts/research')), randomUUID());
  await mkdir(output, { recursive: true });
  const result = { schemaVersion: 1, status: 'CONTEXT_READY', source, actualHead: actualHead.trim(), base: baseSha.trim(), head: headSha.trim(), dirty: Boolean(dirty.trim()), input: 'COMMITTED_GIT_BLOBS', changes: files, modules, excluded: files.filter(item => !allowedSource(item.file)), limitations: ['Not a test/product verdict', 'C#/VSTO runtime and semantic call resolution require separate source/runtime analysis'] };
  await writeFile(path.join(output, 'context.json'), JSON.stringify(result, null, 2) + '\n', { flag: 'wx' });
  return { output, ...result };
}
