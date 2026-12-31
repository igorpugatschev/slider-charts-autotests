export function metadataObject(value: unknown, code: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(code);
  return value as Record<string, unknown>;
}

export function metadataText(value: unknown, code: string): string {
  if (typeof value !== "string" || !value.trim()) throw new Error(code);
  return value;
}

export function metadataMember<T extends string>(value: unknown, values: readonly T[], code: string): T {
  if (typeof value !== "string" || !values.includes(value as T)) throw new Error(code);
  return value as T;
}

export function metadataMatchingText(value: unknown, pattern: RegExp, code: string): string {
  const result = metadataText(value, code);
  if (!pattern.test(result)) throw new Error(code);
  return result;
}
