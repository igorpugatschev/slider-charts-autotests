import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { readSafeMetadataFile } from '../../payload/safe-metadata-reader.js';
import {
  verifyNumberFormatCohortEvidence,
  type NumberFormatCohortArtifact,
  type NumberFormatCohortVerification,
  type NumberFormatEvidenceBinding
} from './number-format-traceability.js';

const INPUT_LIMIT_BYTES = 4 * 1024 * 1024;
const SECRET_INPUT = /(^|[\\/])(?:\.env(?:\..*)?|auth\.json|[^\\/]*(?:secret|token)[^\\/]*|[^\\/]*\.(?:key|pem))$/i;

export interface NumberFormatCohortConsumerInput {
  artifactPath: string;
  bindingPath: string;
  outputPath: string;
}

export async function verifyNumberFormatCohortArtifactFiles(
  input: NumberFormatCohortConsumerInput
): Promise<NumberFormatCohortVerification> {
  const [artifactRaw, bindingRaw] = await Promise.all([
    readJson(input.artifactPath, 'ARTIFACT'),
    readJson(input.bindingPath, 'BINDING')
  ]);
  const artifact = parseArtifact(artifactRaw);
  const binding = parseBinding(bindingRaw);
  const result = verifyNumberFormatCohortEvidence(artifact, binding);
  await mkdir(path.dirname(path.resolve(input.outputPath)), { recursive: true });
  await writeFile(input.outputPath, `${JSON.stringify(result, null, 2)}\n`, {
    encoding: 'utf8',
    flag: 'wx'
  });
  return result;
}

async function readJson(
  filePath: string,
  kind: 'ARTIFACT' | 'BINDING'
): Promise<unknown> {
  if (SECRET_INPUT.test(filePath)) throw new Error('NUMBER_FORMAT_INPUT_SECRET_PATH');
  let source: Buffer;
  try {
    source = await readSafeMetadataFile(filePath, INPUT_LIMIT_BYTES);
  } catch (error) {
    const code = error instanceof Error ? error.message : '';
    if (code === 'PAYLOAD_CLI_INPUT_UNSAFE') {
      throw new Error('NUMBER_FORMAT_INPUT_UNSAFE', { cause: error });
    }
    if (code === 'PAYLOAD_CLI_INPUT_TOO_LARGE') {
      throw new Error('NUMBER_FORMAT_INPUT_TOO_LARGE', { cause: error });
    }
    throw new Error(`NUMBER_FORMAT_${kind}_READ_FAILURE`, { cause: error });
  }
  try {
    return JSON.parse(source.toString('utf8')) as unknown;
  } catch (error) {
    throw new Error(`NUMBER_FORMAT_${kind}_JSON_INVALID`, { cause: error });
  }
}

function parseArtifact(value: unknown): NumberFormatCohortArtifact {
  const artifact = record(value, 'artifact');
  if (typeof artifact.chartType !== 'string' || typeof artifact.status !== 'string' ||
      typeof artifact.presentationPath !== 'string' || !stringArray(artifact.selectedCases) ||
      !Array.isArray(artifact.evidence) || !artifact.evidence.every(validCaseEvidence)) {
    throw new Error('NUMBER_FORMAT_ARTIFACT_INVALID');
  }
  return artifact as unknown as NumberFormatCohortArtifact;
}

function validCaseEvidence(value: unknown): boolean {
  if (!isRecord(value) || typeof value.scenarioId !== 'string') return false;
  for (const phase of [
    'editorAfterImport', 'editorAfterOleReopen', 'reopenedAfterProcessRestart'
  ]) {
    if (value[phase] !== undefined && !isRecord(value[phase])) return false;
  }
  return true;
}

function parseBinding(value: unknown): NumberFormatEvidenceBinding {
  const binding = record(value, 'binding');
  for (const field of [
    'scenarioId', 'variantId', 'profileId', 'manifestRevision', 'payloadSha256',
    'documentId', 'runId', 'startedAt', 'completedAt'
  ] as const) {
    if (typeof binding[field] !== 'string' || binding[field].length === 0) {
      throw new Error(`NUMBER_FORMAT_BINDING_INVALID:${field}`);
    }
  }
  return binding as unknown as NumberFormatEvidenceBinding;
}

function record(value: unknown, label: string): Record<string, unknown> {
  if (!isRecord(value)) throw new Error(`NUMBER_FORMAT_${label.toUpperCase()}_INVALID`);
  return value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function stringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(item => typeof item === 'string');
}
