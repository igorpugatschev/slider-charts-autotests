

export const keys = ["example.spec.ts:10:первый", "example.spec.ts:11:второй", "other.spec.ts:12:третий"];
export const basis = { originalCases: 3, generatedCases: 3, mappedKeys: keys };
export const spec = (index: number, results: unknown[]) => ({ file: keys[index]!.split(":")[0], line: Number(keys[index]!.split(":")[1]) + 1, title: keys[index]!.split(":")[2], tests: [{ results }] });
export const manifest = (mappedKeys = keys.slice(0, 2)) => ({ groups: [{ group: 0, mode: "execution", cases: mappedKeys.length, mappedKeys, report: "group-0.json" }] });