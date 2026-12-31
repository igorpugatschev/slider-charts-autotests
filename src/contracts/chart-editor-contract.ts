export type EditorTransition =
  | "default"
  | "value-a"
  | "value-b"
  | "reset"
  | "undo"
  | "redo"
  | "save"
  | "reopen"
  | "restart";

export const REUSABLE_EDITOR_TRANSITION = [
  "default", "value-a", "value-b", "reset", "undo", "redo", "save", "reopen", "restart"
] as const satisfies readonly EditorTransition[];

export type CompactSheetContract = Readonly<{
  fixtureId: string;
  cellCoordinates: readonly string[];
  mappingOracleId: string;
  formulaOracleId: string;
  formatOracleId: string;
  linkOracleId: string;
  serializedReadbackId: string;
}>;

export function validateCompactSheetContract(contract: CompactSheetContract): string[] {
  const errors: string[] = [];
  if (contract.cellCoordinates.length === 0) errors.push("compact sheet требует chart-specific координаты.");
  for (const [key, value] of Object.entries(contract)) {
    if (key.endsWith("OracleId") && value === "") errors.push(`${key} не может быть пустым.`);
  }
  if (!contract.serializedReadbackId) errors.push("Требуется serialized read-back.");
  return errors;
}
