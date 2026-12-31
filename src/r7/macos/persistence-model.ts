type Model = Record<string, unknown>;
const record = (value: unknown): value is Model => value !== null && typeof value === "object" && !Array.isArray(value);

/** Квалификация только отсутствующих formula slots; данные и выражения не удаляются. */
export function qualifyMacCategoryFormulaSlots(expected: unknown, observed: unknown): unknown {
  const projected = structuredClone(expected);
  if (!record(projected) || !record(observed)) return projected;
  const contexts = projected.contexts, observedContexts = observed.contexts;
  if (!record(contexts) || !record(observedContexts)) return projected;
  const formulas = contexts.formulas, observedFormulas = observedContexts.formulas;
  if (!record(formulas) || !record(observedFormulas)) return projected;
  {
    const field = "categoryLabels", dimension = "dataLabels";
    const before = formulas[field], after = observedFormulas[field], labels = projected[dimension];
    if (Array.isArray(before) && before.length === 0 && Array.isArray(labels) && labels.length > 0 &&
        Array.isArray(after) && after.length === labels.length && after.every(slot => slot === null)) {
      formulas[field] = Array(labels.length).fill(null);
    }
  }
  return projected;
}
