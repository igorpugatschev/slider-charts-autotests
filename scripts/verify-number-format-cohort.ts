import path from 'node:path';

import { verifyNumberFormatCohortArtifactFiles } from '../src/scenarios/bar/number-format-cohort-consumer.js';

try {
  const options = parseArguments(process.argv.slice(2));
  const result = await verifyNumberFormatCohortArtifactFiles(options);
  process.exitCode = result.status === 'SUPPORTED_CONTRACT' ? 0 : 2;
} catch (error) {
  console.error(stableErrorCode(error));
  process.exitCode = 1;
}

function stableErrorCode(error: unknown): string {
  const message = error instanceof Error ? error.message : '';
  const stableCodes = new Set([
    'NUMBER_FORMAT_CLI_USAGE',
    'NUMBER_FORMAT_CLI_DUPLICATE_ARGUMENT',
    'NUMBER_FORMAT_CLI_UNKNOWN_ARGUMENT',
    'NUMBER_FORMAT_INPUT_SECRET_PATH',
    'NUMBER_FORMAT_INPUT_UNSAFE',
    'NUMBER_FORMAT_INPUT_TOO_LARGE',
    'NUMBER_FORMAT_ARTIFACT_READ_FAILURE',
    'NUMBER_FORMAT_BINDING_READ_FAILURE',
    'NUMBER_FORMAT_ARTIFACT_JSON_INVALID',
    'NUMBER_FORMAT_BINDING_JSON_INVALID',
    'NUMBER_FORMAT_ARTIFACT_INVALID',
    'NUMBER_FORMAT_BINDING_INVALID'
  ]);
  if (stableCodes.has(message)) return message;
  if (/^NUMBER_FORMAT_BINDING_INVALID:(?:scenarioId|variantId|profileId|manifestRevision|payloadSha256|documentId|runId|startedAt|completedAt)$/.test(message)) {
    return message;
  }
  return 'NUMBER_FORMAT_CLI_FAILURE';
}

function parseArguments(args: string[]): {
  artifactPath: string;
  bindingPath: string;
  outputPath: string;
} {
  const values = new Map<string, string>();
  for (let index = 0; index < args.length; index += 2) {
    const name = args[index];
    const value = args[index + 1];
    if (!name?.startsWith('--') || value === undefined || value.startsWith('--')) {
      throw new Error('NUMBER_FORMAT_CLI_USAGE');
    }
    if (values.has(name)) throw new Error('NUMBER_FORMAT_CLI_DUPLICATE_ARGUMENT');
    values.set(name, path.resolve(value));
  }
  const allowed = new Set(['--artifact', '--binding', '--output']);
  for (const name of values.keys()) {
    if (!allowed.has(name)) throw new Error('NUMBER_FORMAT_CLI_UNKNOWN_ARGUMENT');
  }
  const artifactPath = values.get('--artifact');
  const bindingPath = values.get('--binding');
  const outputPath = values.get('--output');
  if (!artifactPath || !bindingPath || !outputPath) {
    throw new Error('NUMBER_FORMAT_CLI_USAGE');
  }
  return { artifactPath, bindingPath, outputPath };
}
