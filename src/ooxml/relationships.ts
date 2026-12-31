export function parseOoxmlRelationships(
  xml: string,
  source: string
): ReadonlyArray<Readonly<Record<string, string>>> {
  const document = xml.replace(/^\s*<\?xml[^?]*\?>\s*/i, "").trim();
  if (/^<Relationships\b[^>]*\/\s*>$/s.test(document)) return [];
  const root = /^<Relationships\b[^>]*>([\s\S]*)<\/Relationships>$/s.exec(document);
  if (!root) malformed(source);
  const relationships: Array<Readonly<Record<string, string>>> = [];
  const body = root[1]!;
  const element = /<Relationship\b([^>]*?)(?:\/\s*>|>\s*<\/Relationship>)/gs;
  for (const match of body.matchAll(element)) {
    const attributeSource = match[1]!;
    const attributes = readOoxmlAttributes(attributeSource);
    validateStrictAttributes(attributeSource, attributes, source);
    relationships.push(Object.freeze(attributes));
  }
  const residue = body.replace(element, "").replace(/<!--[\s\S]*?-->/g, "").trim();
  if (residue) malformed(source);
  return Object.freeze(relationships);
}

export function readOoxmlAttributes(source: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const match of source.matchAll(/([\w:-]+)="([^"]*)"/g)) {
    result[match[1]!] = decodeOoxmlAttribute(match[2]!);
  }
  return result;
}

export function decodeOoxmlAttribute(value: string): string {
  return value
    .replace(/&#x([0-9a-f]+);/gi, (_, code: string) =>
      String.fromCodePoint(Number.parseInt(code, 16)))
    .replace(/&#(\d+);/g, (_, code: string) =>
      String.fromCodePoint(Number(code)))
    .replaceAll("&quot;", '"')
    .replaceAll("&apos;", "'")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&");
}

function validateStrictAttributes(
  source: string,
  attributes: Record<string, string>,
  context: string
): void {
  const residue = source.replace(/([\w:-]+)="([^"]*)"/g, "").trim();
  if (residue || !attributes.Id || !attributes.Type || !attributes.Target) {
    malformed(context);
  }
  const names = [...source.matchAll(/([\w:-]+)="[^"]*"/g)]
    .map(match => match[1]!);
  if (new Set(names).size !== names.length) malformed(context);
}

function malformed(source: string): never {
  throw new Error(`${source}: PPTX_RELATIONSHIPS_MALFORMED`);
}
