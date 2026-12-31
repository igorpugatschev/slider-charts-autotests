import {
  NUMBER_FORMAT_CASE_OBLIGATIONS,
  type NumberFormatCohortArtifact,
  type NumberFormatEvidenceBinding
} from '../../src/scenarios/bar/number-format-traceability.js';
import type { BarXlsxActualCell } from '../../src/scenarios/bar/bar-xlsx-cell-oracle.js';

const DISPLAY: Record<string, string> = {
  general: '1234.567',
  integer: '1 235',
  'decimal-2': '1 234,57',
  'percent-2': '12,35%',
  currency: '$1 234,50',
  negative: '-1 234,50',
  date: '2026-08-13',
  time: '12:34:56',
  scientific: '1.23E+06',
  'custom-unit': '42.3 ед.',
  'zero-hidden': '',
  'blank-cell': '7'
};

export const semanticNumberFormatBinding = {
  scenarioId: 'r7-desktop:30ba71497ec22ed6fe82-eb3d40e8a1e44c0ecefb',
  variantId: 'SLIDER_XLSX_CHART_TYPE=bar',
  profileId: 'windows-r7-presentations',
  manifestRevision: 'parity-v2-test',
  payloadSha256: 'a'.repeat(64),
  documentId: 'number-format-full-12.pptx',
  runId: '11111111-1111-4111-8111-111111111111',
  startedAt: '2026-11-03T10:00:00.000Z',
  completedAt: '2026-11-03T10:10:00.000Z'
} satisfies NumberFormatEvidenceBinding & {
  runId: string;
  startedAt: string;
  completedAt: string;
};

export function semanticNumberFormatArtifact(): NumberFormatCohortArtifact {
  const artifact = {
    chartType: 'bar',
    status: 'passed',
    presentationPath: semanticNumberFormatBinding.documentId,
    selectedCases: NUMBER_FORMAT_CASE_OBLIGATIONS.map(item => item.caseId),
    binding: { ...semanticNumberFormatBinding },
    evidence: NUMBER_FORMAT_CASE_OBLIGATIONS.map(item => {
      const cells: BarXlsxActualCell[] = [];
      for (let row = 2; row <= 4; row += 1) {
        for (let column = 2; column <= 4; column += 1) {
          const blank = item.blankCell?.row === row && item.blankCell.column === column;
          cells.push({
            row,
            column,
            value: blank ? null : item.value,
            display: blank ? '' : DISPLAY[item.caseId]!,
            format: item.format,
            type: 'n'
          });
        }
      }
      const provenance = {
        runId: semanticNumberFormatBinding.runId,
        documentId: semanticNumberFormatBinding.documentId,
        payloadSha256: semanticNumberFormatBinding.payloadSha256
      };
      const phase = (observedAt: string) => ({
        supported: true,
        cells: structuredClone(cells),
        ...provenance,
        observedAt
      });
      return {
        scenarioId: `bar.xlsx.number-format.${item.caseId}`,
        caseId: item.caseId,
        expectedFormat: item.format,
        ...provenance,
        observedAt: '2026-11-03T10:04:00.000Z',
        editorAfterImport: phase('2026-11-03T10:01:00.000Z'),
        editorAfterOleReopen: phase('2026-11-03T10:03:00.000Z'),
        reopenedAfterProcessRestart: phase('2026-11-03T10:08:00.000Z'),
        importedModelFormat: false,
        ooxmlModelFormat: false
      };
    })
  };
  return artifact as unknown as NumberFormatCohortArtifact;
}
