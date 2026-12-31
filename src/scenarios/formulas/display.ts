export const arithmeticInput = { id: "arithmetic", previous: 1, expected: 8, formula: "=10+5-7" };
const sum = { id: "ru-sum", previous: 2, expected: 20, formula: "=СУММ(10,5;9,5)" };
export const spacedSum = { ...sum, formula: "=СУММ(10,5; 9,5)" };
export const formulaInputs = [
  arithmeticInput, sum,
  { id: "zero", previous: 1, expected: 0, formula: "=5-5" },
  { id: "negative", previous: 1, expected: -2, formula: "=5-7" },
  { id: "decimal", previous: 1, expected: 1.5, formula: "=3/2" }
] as const;

export function checkFormula(input: {expected:number; formula:string}, value:unknown, bar:unknown, stage:string) {
  if (!Object.is(value,input.expected))
    throw Error(`${stage}: результат ${String(value)}, ожидалось ${input.expected}`);
  if (bar!==input.formula)
    throw Error(`${stage}: строка формул ${String(bar)}, ожидалось ${input.formula}`);
}
