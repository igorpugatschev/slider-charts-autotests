import { expect, test } from '@playwright/test';
import {
  appendFile,
  link,
  mkdir,
  readFile,
  rm,
  symlink,
  unlink,
  writeFile
} from 'node:fs/promises';
import path from 'node:path';

import { runSubprocess } from '../../src/config/async-subprocess.js';
import { withResourceLifecycle } from '../../src/desktop-office/resource-lifecycle.js';
import {
  semanticNumberFormatArtifact,
  semanticNumberFormatBinding
} from '../fixtures/number-format-cohort-semantic.js';

const tsxCli = path.resolve('node_modules/tsx/dist/cli.mjs');
const consumerCli = path.resolve('scripts/verify-number-format-cohort.ts');
// Предупреждение Node о конфликте FORCE_COLOR с NO_COLOR нарушает протокол stderr.
const cliOptions = { cwd: process.cwd(), timeoutMs: 30_000, env: { ...process.env, FORCE_COLOR: undefined } };

async function invokeConsumer(
  artifactPath: string,
  bindingPath: string,
  outputPath: string
) {
  return runSubprocess(process.execPath, [
    tsxCli, consumerCli,
    '--artifact', artifactPath,
    '--binding', bindingPath,
    '--output', outputPath
  ], cliOptions);
}

test('D22: project-owned CLI применяет verifier к semantic и legacy artifacts', async ({ browserName }, testInfo) => {
  void browserName;
  const root = testInfo.outputPath('number-format-consumer');
  await mkdir(root, { recursive: true });
  const bindingPath = path.join(root, 'binding.json');
  const semanticPath = path.join(root, 'semantic.json');
  const semanticOutput = path.join(root, 'semantic-result.json');
  await writeFile(bindingPath, JSON.stringify(semanticNumberFormatBinding), 'utf8');
  await writeFile(semanticPath, JSON.stringify(semanticNumberFormatArtifact()), 'utf8');

  const semantic = await runSubprocess(process.execPath, [
    tsxCli, consumerCli,
    '--artifact', semanticPath,
    '--binding', bindingPath,
    '--output', semanticOutput
  ], cliOptions);
  expect(semantic.code, semantic.stderr).toBe(0);
  expect(JSON.parse(await readFile(semanticOutput, 'utf8'))).toEqual(expect.objectContaining({
    status: 'SUPPORTED_CONTRACT',
    runtimeCompleteness: 'NOT_ESTABLISHED_BY_FIXTURE'
  }));

  const legacy = semanticNumberFormatArtifact() as unknown as Record<string, unknown>;
  delete legacy.binding;
  for (const item of legacy.evidence as Array<Record<string, unknown>>) {
    delete item.caseId;
    delete item.runId;
    delete item.documentId;
    delete item.payloadSha256;
    delete item.observedAt;
    for (const phase of ['editorAfterImport', 'editorAfterOleReopen', 'reopenedAfterProcessRestart']) {
      item[phase] = { supported: true };
    }
  }
  const legacyPath = path.join(root, 'legacy.json');
  const legacyOutput = path.join(root, 'legacy-result.json');
  await writeFile(legacyPath, JSON.stringify(legacy), 'utf8');
  const legacyResult = await runSubprocess(process.execPath, [
    tsxCli, consumerCli,
    '--artifact', legacyPath,
    '--binding', bindingPath,
    '--output', legacyOutput
  ], cliOptions);
  expect(legacyResult.code, legacyResult.stderr).toBe(2);
  expect(JSON.parse(await readFile(legacyOutput, 'utf8'))).toEqual(expect.objectContaining({
    status: 'INCOMPLETE'
  }));

  const malformedPath = path.join(root, 'malformed.json');
  const malformedOutput = path.join(root, 'malformed-result.json');
  await writeFile(malformedPath, JSON.stringify({
    ...semanticNumberFormatArtifact(),
    evidence: [{ scenarioId: 42 }]
  }), 'utf8');
  const malformed = await runSubprocess(process.execPath, [
    tsxCli, consumerCli,
    '--artifact', malformedPath,
    '--binding', bindingPath,
    '--output', malformedOutput
  ], cliOptions);
  expect(malformed.code).toBe(1);
  expect(malformed.stderr).toContain('NUMBER_FORMAT_ARTIFACT_INVALID');
});

test('D23: безопасный positive принимает relative artifact и binding paths', async ({ browserName }, testInfo) => {
  void browserName;
  const root = testInfo.outputPath('number-format-relative-positive');
  await mkdir(root, { recursive: true });
  const artifactPath = path.join(root, 'artifact.json');
  const bindingPath = path.join(root, 'binding.json');
  const outputPath = path.join(root, 'result.json');
  await writeFile(artifactPath, JSON.stringify(semanticNumberFormatArtifact()), 'utf8');
  await writeFile(bindingPath, JSON.stringify(semanticNumberFormatBinding), 'utf8');

  const result = await invokeConsumer(
    path.relative(process.cwd(), artifactPath),
    path.relative(process.cwd(), bindingPath),
    path.relative(process.cwd(), outputPath)
  );
  expect(result.code, result.stderr).toBe(0);
  expect(JSON.parse(await readFile(outputPath, 'utf8'))).toMatchObject({
    status: 'SUPPORTED_CONTRACT'
  });
});

test('D23: CLI отклоняет junction, hardlink и secret-like metadata до разбора', async ({ browserName }, testInfo) => {
  void browserName;
  const root = testInfo.outputPath('number-format-input-safety');
  const privateRoot = path.join(root, 'private-fixture');
  const bindingPath = path.join(root, 'binding.json');
  const validArtifact = JSON.stringify(semanticNumberFormatArtifact());
  const privateArtifact = path.join(privateRoot, 'artifact.json');
  const privateBinding = path.join(privateRoot, 'binding.json');
  const linkedRoot = path.join(root, 'linked-input');
  const original = path.join(root, 'original.json');
  const hardlink = path.join(root, 'hardlink.json');
  const secret = path.join(root, 'cohort-token.json');
  const cleanup: Array<() => Promise<void>> = [];
  await withResourceLifecycle(async () => {
    await mkdir(privateRoot, { recursive: true });
    cleanup.unshift(async () => rm(privateRoot, { recursive: true }));
    await writeFile(bindingPath, JSON.stringify(semanticNumberFormatBinding), 'utf8');
    cleanup.unshift(async () => unlink(bindingPath));
    await writeFile(privateArtifact, validArtifact, 'utf8');
    await writeFile(privateBinding, JSON.stringify(semanticNumberFormatBinding), 'utf8');
    await symlink(privateRoot, linkedRoot, process.platform === 'win32' ? 'junction' : 'dir');
    cleanup.unshift(async () => unlink(linkedRoot));
    await writeFile(original, validArtifact, 'utf8');
    cleanup.unshift(async () => unlink(original));
    await link(original, hardlink);
    cleanup.unshift(async () => unlink(hardlink));
    await writeFile(secret, validArtifact, 'utf8');
    cleanup.unshift(async () => unlink(secret));

    for (const [name, artifact, binding, code] of [
      ['artifact-junction', path.join(linkedRoot, 'artifact.json'), bindingPath, 'NUMBER_FORMAT_INPUT_UNSAFE'],
      ['binding-junction', privateArtifact, path.join(linkedRoot, 'binding.json'), 'NUMBER_FORMAT_INPUT_UNSAFE'],
      ['hardlink', hardlink, bindingPath, 'NUMBER_FORMAT_INPUT_UNSAFE'],
      ['secret', secret, bindingPath, 'NUMBER_FORMAT_INPUT_SECRET_PATH']
    ] as const) {
      const output = path.join(root, `${name}.result.json`);
      const result = await invokeConsumer(artifact, binding, output);
      expect(result.code, name).toBe(1);
      expect(result.stderr.trim(), name).toBe(code);
      await expect(readFile(output, 'utf8'), name).rejects.toThrow();
    }
  }, cleanup, 'D23 safety assertions и cleanup завершились ошибкой');
});

test('D23: CLI классифицирует parse/read/size/type ошибки без раскрытия content', async ({ browserName }, testInfo) => {
  void browserName;
  const root = testInfo.outputPath('number-format-input-errors');
  await mkdir(root, { recursive: true });
  const bindingPath = path.join(root, 'binding.json');
  await writeFile(bindingPath, JSON.stringify(semanticNumberFormatBinding), 'utf8');
  const sentinel = 'DUMMY42';

  const malformed = path.join(root, 'malformed.json');
  await writeFile(malformed, sentinel, 'utf8');
  const malformedResult = await invokeConsumer(
    malformed, bindingPath, path.join(root, 'malformed-result.json')
  );
  expect(malformedResult.code).toBe(1);
  expect(malformedResult.stderr.trim()).toBe('NUMBER_FORMAT_ARTIFACT_JSON_INVALID');
  expect(malformedResult.stderr).not.toContain(sentinel);
  expect(malformedResult.stderr).not.toContain('SyntaxError');

  const missing = path.join(root, 'missing.json');
  const missingResult = await invokeConsumer(
    missing, bindingPath, path.join(root, 'missing-result.json')
  );
  expect(missingResult.code).toBe(1);
  expect(missingResult.stderr.trim()).toBe('NUMBER_FORMAT_ARTIFACT_READ_FAILURE');
  expect(missingResult.stderr).not.toContain(missing);

  const oversized = path.join(root, 'oversized.json');
  await writeFile(oversized, Buffer.alloc(4 * 1024 * 1024 + 1, 0x20));
  const oversizedResult = await invokeConsumer(
    oversized, bindingPath, path.join(root, 'oversized-result.json')
  );
  expect(oversizedResult.code).toBe(1);
  expect(oversizedResult.stderr.trim()).toBe('NUMBER_FORMAT_INPUT_TOO_LARGE');

  const directoryResult = await invokeConsumer(
    root, bindingPath, path.join(root, 'directory-result.json')
  );
  expect(directoryResult.code).toBe(1);
  expect(directoryResult.stderr.trim()).toBe('NUMBER_FORMAT_INPUT_UNSAFE');

  const validArtifact = path.join(root, 'valid-artifact.json');
  const invalidBinding = path.join(root, 'invalid-binding.json');
  await writeFile(validArtifact, JSON.stringify(semanticNumberFormatArtifact()), 'utf8');
  await writeFile(invalidBinding, '[]', 'utf8');
  const schemaResult = await invokeConsumer(
    validArtifact, invalidBinding, path.join(root, 'schema-result.json')
  );
  expect(schemaResult.code).toBe(1);
  expect(schemaResult.stderr.trim()).toBe('NUMBER_FORMAT_BINDING_INVALID');
});

test('D23: CLI не обходит stable-reader при изменении metadata во время чтения', async ({ browserName }, testInfo) => {
  void browserName;
  const root = testInfo.outputPath('number-format-input-race');
  await mkdir(root, { recursive: true });
  const bindingPath = path.join(root, 'binding.json');
  const artifactPath = path.join(root, 'artifact.json');
  const outputPath = path.join(root, 'result.json');
  await writeFile(bindingPath, JSON.stringify(semanticNumberFormatBinding), 'utf8');
  await writeFile(
    artifactPath,
    JSON.stringify(semanticNumberFormatArtifact()),
    'utf8'
  );

  let stopped = false;
  const mutator = (async () => {
    while (!stopped) {
      await appendFile(artifactPath, Buffer.alloc(64 * 1024, 0x20));
      await new Promise(resolve => setImmediate(resolve));
    }
  })();
  try {
    const result = await invokeConsumer(artifactPath, bindingPath, outputPath);
    expect(result.code).toBe(1);
    expect([
      'NUMBER_FORMAT_INPUT_UNSAFE',
      'NUMBER_FORMAT_INPUT_TOO_LARGE'
    ]).toContain(result.stderr.trim());
    await expect(readFile(outputPath, 'utf8')).rejects.toThrow();
  } finally {
    stopped = true;
    await mutator;
  }
});
