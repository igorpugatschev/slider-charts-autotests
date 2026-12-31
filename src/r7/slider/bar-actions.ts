import type {
  BarAction,
  BarActionKind
} from "../../scenarios/bar/bar-scenario.js";

export const SUPPORTED_BAR_ACTION_KINDS = [
  "set-creation",
  "cancel-creation",
  "set-data",
  "edit-data-structure",
  "transpose-data",
  "transpose-chart",
  "toggle-total-row",
  "change-chart-type",
  "set-editor-theme",
  "set-fill",
  "set-border",
  "set-shadow",
  "set-bar-width",
  "set-category-width",
  "set-rounded",
  "set-sort",
  "set-label",
  "set-axis",
  "set-grid",
  "set-legend",
  "set-data-table",
  "add-annotation",
  "edit-annotation",
  "delete-annotation",
  "set-data-link",
  "undo",
  "redo",
  "save",
  "close-without-save",
  "reopen",
  "edit-existing",
  "assert-thumbnail",
  "assert-watermark"
] as const satisfies readonly BarActionKind[];

export type BarActionHandlers = {
  [Kind in BarActionKind]: (
    action: BarAction & { kind: Kind }
  ) => Promise<void>;
};

export class BarActions {
  constructor(private readonly handlers: BarActionHandlers) {}

  async execute(action: BarAction): Promise<void> {
    if (!SUPPORTED_BAR_ACTION_KINDS.includes(action.kind)) {
      throw new Error(`Неизвестное действие bar: ${action.kind}`);
    }
    const handler = this.handlers[action.kind] as (
      value: BarAction
    ) => Promise<void>;
    await handler(action);
  }
}
