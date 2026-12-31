import {
  inspectBarXlsxCells,
  type BarXlsxActualCell,
  type BarXlsxCellOracleResult,
  type BarXlsxExpectedCell
} from './bar-xlsx-cell-oracle.js';

export interface NumberFormatCaseObligation {
  caseId: string;
  criterionId: string;
  sheet: string;
  format: string;
  populatedCells: number;
  value: number;
  displayPattern: string;
  displayFlags?: string;
  acceptedFormats?: readonly string[];
  acceptedTypes?: readonly string[];
  blankCell?: { row: number; column: number };
}

export const NUMBER_FORMAT_CASE_OBLIGATIONS: readonly NumberFormatCaseObligation[] = [
  { caseId: 'general', criterionId: 'number-format:general', sheet: 'General', format: 'General', populatedCells: 9, value: 1234.567, displayPattern: '1234[.,]567' },
  { caseId: 'integer', criterionId: 'number-format:integer', sheet: 'Integer', format: '#,##0', populatedCells: 9, value: 1234.567, displayPattern: '1(?:[ ,.]?)235' },
  { caseId: 'decimal-2', criterionId: 'number-format:decimal-2', sheet: 'Decimal2', format: '#,##0.00', populatedCells: 9, value: 1234.567, displayPattern: '1(?:[ ,.]?)234[.,]57' },
  { caseId: 'percent-2', criterionId: 'number-format:percent-2', sheet: 'Percent2', format: '0.00%', populatedCells: 9, value: 0.12345, displayPattern: '12[.,]35%' },
  { caseId: 'currency', criterionId: 'number-format:currency', sheet: 'Currency', format: '"$"#,##0.00', populatedCells: 9, value: 1234.5, displayPattern: '\\$\\s?1(?:[ ,.]?)234[.,]50' },
  { caseId: 'negative', criterionId: 'number-format:negative', sheet: 'Negative', format: '#,##0.00;[Red]-#,##0.00', populatedCells: 9, value: -1234.5, displayPattern: '-1(?:[ ,.]?)234[.,]50' },
  { caseId: 'date', criterionId: 'number-format:date', sheet: 'Date', format: 'yyyy-mm-dd', populatedCells: 9, value: 46247, displayPattern: '2026[-./]08[-./]13', acceptedFormats: ['yyyy-mm-dd', 'yyyy-mm-d', 'yyyy-MM-dd', 'yyyy-MM-d'], acceptedTypes: ['n', 'd'] },
  { caseId: 'time', criterionId: 'number-format:time', sheet: 'Time', format: 'hh:mm:ss', populatedCells: 9, value: 0.5242592593, displayPattern: '12:34:5[56]', acceptedTypes: ['n', 'd'] },
  { caseId: 'scientific', criterionId: 'number-format:scientific', sheet: 'Scientific', format: '0.00E+00', populatedCells: 9, value: 1234567, displayPattern: '1[.,]23E\\+0?6', displayFlags: 'i' },
  { caseId: 'custom-unit', criterionId: 'number-format:custom-unit', sheet: 'Custom', format: '0.0 "ед."', populatedCells: 9, value: 42.25, displayPattern: '42[.,]3\\s*ед\\.', displayFlags: 'i' },
  { caseId: 'zero-hidden', criterionId: 'number-format:zero-hidden', sheet: 'ZeroBlank', format: '0.00;-0.00;;@', populatedCells: 9, value: 0, displayPattern: '^$' },
  { caseId: 'blank-cell', criterionId: 'number-format:blank-cell', sheet: 'Blank', format: 'General', populatedCells: 8, value: 7, displayPattern: '^7$', blankCell: { row: 2, column: 2 } }
];

export interface NumberFormatEvidenceBinding {
  scenarioId: string;
  variantId: string;
  profileId: string;
  manifestRevision: string;
  payloadSha256: string;
  documentId: string;
  runId: string;
  startedAt: string;
  completedAt: string;
}

export type NumberFormatDeclaredIdentity = Partial<Pick<
  NumberFormatEvidenceBinding,
  'scenarioId' | 'variantId' | 'profileId' | 'manifestRevision' | 'payloadSha256'
>>;

export type NumberFormatObservedRun = Pick<
  NumberFormatEvidenceBinding,
  'runId' | 'documentId' | 'startedAt' | 'completedAt'
>;

export function buildNumberFormatEvidenceBinding(
  identity: NumberFormatDeclaredIdentity,
  observed: NumberFormatObservedRun
): NumberFormatEvidenceBinding | undefined {
  const { scenarioId, variantId, profileId, manifestRevision, payloadSha256 } = identity;
  return scenarioId && variantId && profileId && manifestRevision && payloadSha256 ? {
    scenarioId,
    variantId,
    profileId,
    manifestRevision,
    payloadSha256,
    ...observed
  } : undefined;
}

export interface NumberFormatPhaseEvidence {
  supported?: unknown;
  cells?: BarXlsxActualCell[];
  runId?: string;
  documentId?: string;
  payloadSha256?: string;
  observedAt?: string;
}

export interface NumberFormatCaseEvidence {
  scenarioId: string;
  caseId?: string;
  expectedFormat?: string;
  runId?: string;
  documentId?: string;
  payloadSha256?: string;
  observedAt?: string;
  editorAfterImport?: NumberFormatPhaseEvidence;
  editorAfterOleReopen?: NumberFormatPhaseEvidence;
  reopenedAfterProcessRestart?: NumberFormatPhaseEvidence;
  importedModelFormat?: unknown;
  ooxmlModelFormat?: unknown;
}

export interface NumberFormatCohortArtifact {
  chartType: string;
  status: string;
  presentationPath: string;
  selectedCases: string[];
  binding?: NumberFormatEvidenceBinding;
  evidence: NumberFormatCaseEvidence[];
}

export interface NumberFormatPhaseVerification extends BarXlsxCellOracleResult {
  blankPreserved: boolean;
}

export function expectedNumberFormatCells(
  obligation: NumberFormatCaseObligation
): BarXlsxExpectedCell[] {
  const result: BarXlsxExpectedCell[] = [];
  for (let row = 2; row <= 4; row += 1) {
    for (let column = 2; column <= 4; column += 1) {
      if (obligation.blankCell?.row === row && obligation.blankCell.column === column) continue;
      result.push({
        row,
        column,
        value: obligation.value,
        display: new RegExp(obligation.displayPattern, obligation.displayFlags),
        format: obligation.acceptedFormats ?? obligation.format,
        type: obligation.acceptedTypes ?? 'n'
      });
    }
  }
  return result;
}

export function inspectNumberFormatPhase(
  cells: BarXlsxActualCell[],
  obligation: NumberFormatCaseObligation
): NumberFormatPhaseVerification {
  const oracle = inspectBarXlsxCells(cells, expectedNumberFormatCells(obligation));
  const blank = obligation.blankCell === undefined || cells.some(cell =>
    cell.row === obligation.blankCell!.row &&
    cell.column === obligation.blankCell!.column &&
    cell.value === null && cell.display === ''
  );
  return { ...oracle, supported: oracle.supported && blank, blankPreserved: blank };
}

export interface NumberFormatCohortVerification {
  status: 'SUPPORTED_CONTRACT' | 'INCOMPLETE';
  issues: string[];
  cases: Array<{ caseId: string; criterionId: string; status: 'SUPPORTED_CONTRACT' | 'INCOMPLETE'; issues: string[] }>;
  runtimeCompleteness: 'NOT_ESTABLISHED_BY_FIXTURE';
}

export function verifyNumberFormatCohortEvidence(
  artifact: NumberFormatCohortArtifact,
  expected: NumberFormatEvidenceBinding
): NumberFormatCohortVerification {
  const issues = bindingIssues(artifact, expected);
  if (artifact.status !== 'passed') issues.push('NUMBER_FORMAT_RUN_NOT_PASSED');

  const obligationsById = new Map(NUMBER_FORMAT_CASE_OBLIGATIONS.map(item => [item.caseId, item]));
  const selectedCounts = count(artifact.selectedCases);
  issues.push(...unknownSelectedCaseIssues(selectedCounts, obligationsById));

  const indexedEvidence = indexEvidence(artifact, obligationsById);
  issues.push(...indexedEvidence.issues);
  const cases = NUMBER_FORMAT_CASE_OBLIGATIONS.map(obligation =>
    verifyCase(obligation, selectedCounts, indexedEvidence.byCase, expected)
  );
  issues.push(...cases.flatMap(item => item.issues));
  if (!isFullCohort(selectedCounts, indexedEvidence.byCase, artifact.evidence.length)) {
    issues.push('NUMBER_FORMAT_FULL_COHORT_REQUIRED');
  }

  const uniqueIssues = [...new Set(issues)];
  return {
    status: uniqueIssues.length === 0 ? 'SUPPORTED_CONTRACT' : 'INCOMPLETE',
    issues: uniqueIssues,
    cases,
    runtimeCompleteness: 'NOT_ESTABLISHED_BY_FIXTURE'
  };
}

function bindingIssues(
  artifact: NumberFormatCohortArtifact,
  expected: NumberFormatEvidenceBinding
): string[] {
  const issues: string[] = [];
  const bindingChecks: Array<[keyof NumberFormatEvidenceBinding, string]> = [
    ['scenarioId', 'NUMBER_FORMAT_BINDING_SCENARIO'],
    ['variantId', 'NUMBER_FORMAT_BINDING_VARIANT'],
    ['profileId', 'NUMBER_FORMAT_BINDING_PROFILE'],
    ['manifestRevision', 'NUMBER_FORMAT_BINDING_MANIFEST_REVISION'],
    ['payloadSha256', 'NUMBER_FORMAT_BINDING_PAYLOAD'],
    ['documentId', 'NUMBER_FORMAT_BINDING_DOCUMENT'],
    ['runId', 'NUMBER_FORMAT_BINDING_RUN'],
    ['startedAt', 'NUMBER_FORMAT_BINDING_STARTED_AT'],
    ['completedAt', 'NUMBER_FORMAT_BINDING_COMPLETED_AT']
  ];
  for (const [field, issue] of bindingChecks) {
    if (artifact.binding?.[field] !== expected[field]) issues.push(issue);
  }
  if (artifact.chartType !== chartTypeForVariant(expected.variantId)) {
    issues.push('NUMBER_FORMAT_BINDING_CHART_TYPE');
  }
  if (artifact.presentationPath !== expected.documentId) {
    issues.push('NUMBER_FORMAT_BINDING_DOCUMENT');
  }
  return issues;
}

function unknownSelectedCaseIssues(
  selectedCounts: ReadonlyMap<string, number>,
  obligationsById: ReadonlyMap<string, NumberFormatCaseObligation>
): string[] {
  const issues: string[] = [];
  for (const selected of selectedCounts.keys()) {
    if (!obligationsById.has(selected)) issues.push(`NUMBER_FORMAT_CASE_UNKNOWN:${selected}`);
  }
  return issues;
}

function indexEvidence(
  artifact: NumberFormatCohortArtifact,
  obligationsById: ReadonlyMap<string, NumberFormatCaseObligation>
): { byCase: Map<string, NumberFormatCaseEvidence[]>; issues: string[] } {
  const issues: string[] = [];
  const evidenceByCase = new Map<string, NumberFormatCaseEvidence[]>();
  for (const evidence of artifact.evidence) {
    const prefix = `${artifact.chartType}.xlsx.number-format.`;
    const caseId = evidence.scenarioId.startsWith(prefix) ? evidence.scenarioId.slice(prefix.length) : '';
    if (!obligationsById.has(caseId)) {
      issues.push(`NUMBER_FORMAT_EVIDENCE_UNKNOWN:${evidence.scenarioId}`);
      continue;
    }
    const current = evidenceByCase.get(caseId) ?? [];
    current.push(evidence);
    evidenceByCase.set(caseId, current);
  }
  return { byCase: evidenceByCase, issues };
}

function verifyCase(
  obligation: NumberFormatCaseObligation,
  selectedCounts: ReadonlyMap<string, number>,
  evidenceByCase: ReadonlyMap<string, NumberFormatCaseEvidence[]>,
  expected: NumberFormatEvidenceBinding
): NumberFormatCohortVerification['cases'][number] {
  const evidence = evidenceByCase.get(obligation.caseId) ?? [];
  const issues = caseCardinalityIssues(obligation.caseId, selectedCounts.get(obligation.caseId) ?? 0, evidence.length);
  const item = evidence[0];
  if (item) issues.push(
    ...caseIdentityIssues(obligation, item, expected),
    ...phaseIssues(obligation, item, expected)
  );
  return {
    caseId: obligation.caseId,
    criterionId: obligation.criterionId,
    status: issues.length === 0 ? 'SUPPORTED_CONTRACT' : 'INCOMPLETE',
    issues
  };
}

function caseIdentityIssues(
  obligation: NumberFormatCaseObligation,
  evidence: NumberFormatCaseEvidence,
  expected: NumberFormatEvidenceBinding
): string[] {
  const issues: string[] = [];
  if (evidence.caseId !== obligation.caseId) issues.push(`NUMBER_FORMAT_CASE_IDENTITY:${obligation.caseId}`);
  if (evidence.expectedFormat === undefined) issues.push(`NUMBER_FORMAT_EXPECTED_MISSING:${obligation.caseId}`);
  else if (evidence.expectedFormat !== obligation.format) issues.push(`NUMBER_FORMAT_EXPECTED_MISMATCH:${obligation.caseId}`);
  issues.push(...provenanceIssues('CASE', obligation.caseId, undefined, evidence, expected));
  return issues;
}

function caseCardinalityIssues(caseId: string, selected: number, evidence: number): string[] {
  const issues: string[] = [];
  if (selected === 0 || evidence === 0) issues.push(`NUMBER_FORMAT_CASE_MISSING:${caseId}`);
  if (selected > 1 || evidence > 1) issues.push(`NUMBER_FORMAT_CASE_DUPLICATE:${caseId}`);
  return issues;
}

function phaseIssues(
  obligation: NumberFormatCaseObligation,
  evidence: NumberFormatCaseEvidence,
  expected: NumberFormatEvidenceBinding
): string[] {
  const issues: string[] = [];
  for (const phase of ['editorAfterImport', 'editorAfterOleReopen', 'reopenedAfterProcessRestart'] as const) {
    const value = evidence[phase];
    if (value === undefined) {
      issues.push(`NUMBER_FORMAT_PHASE_MISSING:${obligation.caseId}:${phase}`);
      continue;
    }
    if (value.supported !== true) issues.push(`NUMBER_FORMAT_PHASE_UNSUPPORTED:${obligation.caseId}:${phase}`);
    if (!Array.isArray(value.cells)) {
      issues.push(`NUMBER_FORMAT_PHASE_READBACK_MISSING:${obligation.caseId}:${phase}`);
    } else {
      const readbackIssues = actualCellIssues(value.cells, obligation.caseId, phase);
      issues.push(...readbackIssues);
      if (readbackIssues.length === 0 &&
          !inspectNumberFormatPhase(value.cells, obligation).supported) {
        issues.push(`NUMBER_FORMAT_PHASE_READBACK_MISMATCH:${obligation.caseId}:${phase}`);
      }
    }
    issues.push(...provenanceIssues('PHASE', obligation.caseId, phase, value, expected));
  }
  return issues;
}

function provenanceIssues(
  scope: 'CASE' | 'PHASE',
  caseId: string,
  phase: string | undefined,
  evidence: Pick<NumberFormatCaseEvidence, 'runId' | 'documentId' | 'payloadSha256' | 'observedAt'>,
  expected: NumberFormatEvidenceBinding
): string[] {
  const suffix = phase === undefined ? caseId : `${caseId}:${phase}`;
  const issues: string[] = [];
  if (evidence.runId !== expected.runId) issues.push(`NUMBER_FORMAT_${scope}_RUN_MISMATCH:${suffix}`);
  if (evidence.documentId !== expected.documentId) issues.push(`NUMBER_FORMAT_${scope}_DOCUMENT_MISMATCH:${suffix}`);
  if (evidence.payloadSha256 !== expected.payloadSha256) issues.push(`NUMBER_FORMAT_${scope}_PAYLOAD_MISMATCH:${suffix}`);
  if (!insideRun(evidence.observedAt, expected)) issues.push(`NUMBER_FORMAT_${scope}_OBSERVED_OUTSIDE_RUN:${suffix}`);
  return issues;
}

function validActualCells(cells: unknown[]): cells is BarXlsxActualCell[] {
  return cells.every(cell => {
    if (typeof cell !== 'object' || cell === null) return false;
    const value = cell as Record<string, unknown>;
    return Number.isInteger(value.row) && Number.isInteger(value.column) &&
      (value.value === null || typeof value.value === 'string' ||
        typeof value.value === 'boolean' ||
        (typeof value.value === 'number' && Number.isFinite(value.value))) &&
      typeof value.display === 'string' && typeof value.format === 'string' && typeof value.type === 'string';
  });
}

function actualCellIssues(
  cells: unknown[],
  caseId: string,
  phase: string
): string[] {
  if (!validActualCells(cells)) {
    return [`NUMBER_FORMAT_PHASE_READBACK_INVALID:${caseId}:${phase}`];
  }
  const seen = new Set<string>();
  const issues: string[] = [];
  for (const cell of cells) {
    const coordinate = `${cell.row}:${cell.column}`;
    if (seen.has(coordinate)) {
      issues.push(`NUMBER_FORMAT_PHASE_CELL_DUPLICATE:${caseId}:${phase}:${coordinate}`);
    } else {
      seen.add(coordinate);
    }
  }
  return issues;
}

function insideRun(observedAt: string | undefined, binding: NumberFormatEvidenceBinding): boolean {
  const observed = Date.parse(observedAt ?? '');
  const started = Date.parse(binding.startedAt);
  const completed = Date.parse(binding.completedAt);
  return Number.isFinite(observed) && Number.isFinite(started) && Number.isFinite(completed) &&
    started <= observed && observed <= completed;
}

function isFullCohort(
  selectedCounts: ReadonlyMap<string, number>,
  evidenceByCase: ReadonlyMap<string, NumberFormatCaseEvidence[]>,
  evidenceCount: number
): boolean {
  const fullSelected = NUMBER_FORMAT_CASE_OBLIGATIONS.every(item => selectedCounts.get(item.caseId) === 1) &&
    selectedCounts.size === NUMBER_FORMAT_CASE_OBLIGATIONS.length;
  const fullEvidence = NUMBER_FORMAT_CASE_OBLIGATIONS.every(item => evidenceByCase.get(item.caseId)?.length === 1) &&
    evidenceCount === NUMBER_FORMAT_CASE_OBLIGATIONS.length;
  return fullSelected && fullEvidence;
}

function count(values: readonly string[]): Map<string, number> {
  const result = new Map<string, number>();
  for (const value of values) result.set(value, (result.get(value) ?? 0) + 1);
  return result;
}

function chartTypeForVariant(variantId: string): string {
  if (variantId === 'default') return 'bar';
  return variantId.startsWith('SLIDER_XLSX_CHART_TYPE=')
    ? variantId.slice('SLIDER_XLSX_CHART_TYPE='.length)
    : '';
}
