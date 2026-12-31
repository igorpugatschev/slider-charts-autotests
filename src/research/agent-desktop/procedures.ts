/**
 * Исследовательские процедуры: наблюдение окна и фиксация перехода.
 * Результат — evidence для тест-дизайна, а не вердикт о корректности продукта.
 */
import type { AdSnapshotData, AgentDesktopClient } from "./client.js";
import type { EvidenceRun } from "./evidence.js";
import type { AdNode, AdTreeSummary, NamedDelta } from "./tree.js";
import { collectNamed, diffNamed, summarizeTree } from "./tree.js";

export interface WindowInventory {
  app: string;
  snapshotId: string;
  complete: boolean;
  refCount: number;
  summary: AdTreeSummary;
  named: Array<{ role: string; name: string }>;
  evidencePath: string | null;
}

function rootNode(snapshot: AdSnapshotData): AdNode {
  return snapshot.tree as unknown as AdNode;
}

export interface InventoryOptions {
  app: string;
  evidence?: EvidenceRun;
  extraArgs?: string[];
}

/** Инвентаризация окна: skeleton plus метрики и перечень именованных элементов. */
export async function inventoryWindow(client: AgentDesktopClient, options: InventoryOptions): Promise<WindowInventory> {
  const snapshot = await client.snapshotSkeleton(options.app, options.extraArgs ?? []);
  const root = rootNode(snapshot);
  const summary = summarizeTree(root);
  const named = collectNamed(root).map((node) => ({ role: node.role, name: node.name }));
  const evidencePath = options.evidence
    ? await options.evidence.writeJson(`inventory-${options.app}.json`, {
        app: options.app,
        snapshotId: snapshot.snapshot_id,
        complete: snapshot.complete,
        summary,
        named
      })
    : null;
  return {
    app: options.app,
    snapshotId: snapshot.snapshot_id,
    complete: snapshot.complete,
    refCount: snapshot.ref_count,
    summary,
    named,
    evidencePath
  };
}

export interface TransitionResult {
  before: { snapshotId: string; complete: boolean };
  after: { snapshotId: string; complete: boolean };
  delta: NamedDelta;
  evidencePath: string | null;
}

export interface TransitionOptions {
  app: string;
  label: string;
  action: () => Promise<void>;
  evidence?: EvidenceRun;
}

/**
 * Переход: снимок до, действие, снимок после.
 * Отсутствие delta ничего не доказывает: часть изменений живёт в canvas и в AX не публикуется.
 */
export async function captureTransition(client: AgentDesktopClient, options: TransitionOptions): Promise<TransitionResult> {
  const beforeSnapshot = await client.snapshotSkeleton(options.app);
  const beforeNamed = collectNamed(rootNode(beforeSnapshot));
  await options.action();
  const afterSnapshot = await client.snapshotSkeleton(options.app);
  const afterNamed = collectNamed(rootNode(afterSnapshot));
  const delta = diffNamed(beforeNamed, afterNamed);
  const evidencePath = options.evidence
    ? await options.evidence.writeJson(`transition-${options.label}.json`, {
        app: options.app,
        label: options.label,
        before: { snapshotId: beforeSnapshot.snapshot_id, complete: beforeSnapshot.complete, named: beforeNamed.length },
        after: { snapshotId: afterSnapshot.snapshot_id, complete: afterSnapshot.complete, named: afterNamed.length },
        delta
      })
    : null;
  return {
    before: { snapshotId: beforeSnapshot.snapshot_id, complete: beforeSnapshot.complete },
    after: { snapshotId: afterSnapshot.snapshot_id, complete: afterSnapshot.complete },
    delta,
    evidencePath
  };
}
