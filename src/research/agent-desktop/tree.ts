/** Чистые операции над деревом accessibility из snapshot agent-desktop. Без IO и без GUI. */

export interface AdBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface AdNode {
  role: string;
  name?: string | null;
  value?: string | null;
  ref_id?: string | null;
  states?: string[];
  bounds?: AdBounds;
  available_actions?: string[];
  children?: AdNode[];
  [key: string]: unknown;
}

export interface AdNamedNode {
  role: string;
  name: string;
  refId: string | null;
  states: string[];
}

export interface AdWebArea {
  name: string;
  depth: number;
  childCount: number;
}

export interface AdTreeSummary {
  totalNodes: number;
  maxDepth: number;
  refCount: number;
  interactiveTotal: number;
  interactiveNamed: number;
  interactiveUnnamed: number;
  roles: Record<string, number>;
  webAreas: AdWebArea[];
}

/** Роли, для которых наблюдение считается интерактивным. Набор фиксирован и не расширяется по факту. */
export const INTERACTIVE_ROLES: ReadonlySet<string> = new Set([
  "button",
  "link",
  "textfield",
  "textarea",
  "checkbox",
  "radio",
  "radiobutton",
  "combobox",
  "popupbutton",
  "menuitem",
  "menubutton",
  "tab",
  "slider",
  "switch",
  "listitem",
  "row",
  "cell",
  "treeitem",
  "disclosure",
  "spinbutton"
]);

function childrenOf(node: AdNode): AdNode[] {
  return Array.isArray(node.children) ? node.children : [];
}

/** Обход сверху вниз без рекурсивного хвоста: порядок детей сохраняется. */
export function walk(root: AdNode, visit: (node: AdNode, depth: number) => void): void {
  const stack: Array<{ node: AdNode; depth: number }> = [{ node: root, depth: 0 }];
  while (stack.length > 0) {
    const current = stack.pop();
    if (!current) break;
    visit(current.node, current.depth);
    const children = childrenOf(current.node);
    for (let index = children.length - 1; index >= 0; index -= 1) {
      const child = children[index];
      if (child) stack.push({ node: child, depth: current.depth + 1 });
    }
  }
}

export function summarizeTree(root: AdNode): AdTreeSummary {
  const roles: Record<string, number> = {};
  const webAreas: AdWebArea[] = [];
  let totalNodes = 0;
  let maxDepth = 0;
  let refCount = 0;
  let interactiveTotal = 0;
  let interactiveNamed = 0;
  walk(root, (node, depth) => {
    totalNodes += 1;
    if (depth > maxDepth) maxDepth = depth;
    roles[node.role] = (roles[node.role] ?? 0) + 1;
    if (node.ref_id) refCount += 1;
    if (INTERACTIVE_ROLES.has(node.role)) {
      interactiveTotal += 1;
      if (typeof node.name === "string" && node.name.trim() !== "") interactiveNamed += 1;
    }
    if (node.role === "webarea") {
      // Пустой webarea — граница наблюдения, а не доказанное отсутствие интерфейса.
      webAreas.push({ name: node.name ?? "", depth, childCount: childrenOf(node).length });
    }
  });
  return {
    totalNodes,
    maxDepth,
    refCount,
    interactiveTotal,
    interactiveNamed,
    interactiveUnnamed: interactiveTotal - interactiveNamed,
    roles,
    webAreas
  };
}

/** Именованные узлы (обычно единственный семантический якорь в CEF/WebView). */
export function collectNamed(root: AdNode): AdNamedNode[] {
  const named: AdNamedNode[] = [];
  walk(root, (node) => {
    const name = typeof node.name === "string" ? node.name.trim() : "";
    if (name === "") return;
    named.push({
      role: node.role,
      name,
      refId: node.ref_id ?? null,
      states: Array.isArray(node.states) ? node.states : []
    });
  });
  return named;
}

export function findByRef(root: AdNode, refId: string): AdNode | null {
  let found: AdNode | null = null;
  walk(root, (node) => {
    if (found) return;
    if (node.ref_id === refId) found = node;
  });
  return found;
}

/** Первый узел с ролью и точным именем; null — если совпадения нет или их несколько. */
export function findUnique(root: AdNode, role: string, name: string): AdNode | null {
  const matches: AdNode[] = [];
  walk(root, (node) => {
    if (node.role === role && node.name === name) matches.push(node);
  });
  return matches.length === 1 ? matches[0] ?? null : null;
}

export interface NamedDelta {
  added: string[];
  removed: string[];
}

/** Разница именованных узлов «до/после». Только наблюдение, не доказательство изменения модели. */
export function diffNamed(before: AdNamedNode[], after: AdNamedNode[]): NamedDelta {
  const key = (node: AdNamedNode): string => `${node.role}|${node.name}`;
  const beforeKeys = new Set(before.map(key));
  const afterKeys = new Set(after.map(key));
  return {
    added: [...afterKeys].filter((item) => !beforeKeys.has(item)).sort(),
    removed: [...beforeKeys].filter((item) => !afterKeys.has(item)).sort()
  };
}
