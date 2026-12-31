import { expect, test } from "@playwright/test";

import {
  BarActions,
  SUPPORTED_BAR_ACTION_KINDS,
  type BarActionHandlers
} from "../../../../../src/r7/slider/bar-actions.js";
import { BAR_SCENARIOS } from "../../../../../src/scenarios/bar/bar-catalog.js";
import type {
  BarAction,
  BarActionKind
} from "../../../../../src/scenarios/bar/bar-scenario.js";

test("поддерживает каждый action kind полного каталога bar", () => {
  const catalogKinds = new Set(
    BAR_SCENARIOS.flatMap(scenario => scenario.actions.map(action => action.kind))
  );

  expect(new Set(SUPPORTED_BAR_ACTION_KINDS)).toEqual(catalogKinds);
});

test("передаёт действие bar соответствующему handler", async () => {
  const events: string[] = [];
  const handlers = Object.fromEntries(
    SUPPORTED_BAR_ACTION_KINDS.map(kind => [
      kind,
      async (action: BarAction) => {
        events.push(`${action.kind}:${action.case}`);
      }
    ])
  ) as unknown as BarActionHandlers;
  const actions = new BarActions(handlers);

  await actions.execute({ kind: "set-fill", case: "all-variants" });

  expect(events).toEqual(["set-fill:all-variants"]);
});

test("не позволяет молча пропустить неизвестное действие", async () => {
  const handlers = Object.fromEntries(
    SUPPORTED_BAR_ACTION_KINDS.map(kind => [
      kind,
      async () => undefined
    ])
  ) as unknown as BarActionHandlers;
  const actions = new BarActions(handlers);

  await expect(actions.execute({
    kind: "unknown" as BarActionKind,
    case: "fixture"
  })).rejects.toThrow("Неизвестное действие bar: unknown");
});
