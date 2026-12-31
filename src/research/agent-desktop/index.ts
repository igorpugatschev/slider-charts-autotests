export type { AdEnvelope, AdError, AdDisposition, AdRecovery } from "./envelope.js";
export { AdCommandError, AdProtocolError, parseEnvelope, requireOk } from "./envelope.js";
export type {
  AdBounds,
  AdNamedNode,
  AdNode,
  AdTreeSummary,
  AdWebArea,
  NamedDelta
} from "./tree.js";
export { INTERACTIVE_ROLES, collectNamed, diffNamed, findByRef, findUnique, summarizeTree, walk } from "./tree.js";
export type { EvidenceCommandRecord, EvidenceRun, EvidenceRunOptions } from "./evidence.js";
export { EvidenceLocationError, assertEvidenceLocation, openEvidenceRun } from "./evidence.js";
export type { AdPermissionsData, AdSnapshotData, AdVersionData, AgentDesktopClientOptions } from "./client.js";
export { AgentDesktopClient, AgentDesktopUnavailableError } from "./client.js";
export type { InventoryOptions, TransitionOptions, TransitionResult, WindowInventory } from "./procedures.js";
export { captureTransition, inventoryWindow } from "./procedures.js";
