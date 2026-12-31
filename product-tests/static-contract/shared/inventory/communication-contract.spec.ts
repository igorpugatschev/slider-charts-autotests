import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { getWorkspacePaths } from "../../../../src/config/paths.js";
import {
  expectedOfficeMediatorMessageTypes,
  expectedRpcCommandNames
} from "../../../../src/inventory/communication-contract.js";

// core15f88222: запросы отделены от событий и перенесены в typed native bridge.
const migratedRequests = {
  requestSheetFile: "native.file.selectSpreadsheet",
  requestFile: "native.file.select",
  requestSheetSelection: "native.excel.getSelection",
  requestSheetData: "native.excel.readRange"
} as const;

test("Office mediator events and migrated native requests retain expected inventory", () => {
  const root = getWorkspacePaths().sliderChartsCore;
  const source = readFileSync(join(root, "src/ms-office-specific/communication.ts"), "utf8");
  const bridge = readFileSync(join(root, "src/ms-office-specific/nativeBridge.ts"), "utf8");

  expect(source).toContain("import type { NativeBridgeRequestMap } from './nativeBridge'");
  expect(source).toContain("sendRequest<TType extends keyof NativeBridgeRequestMap>");
  for (const messageType of expectedOfficeMediatorMessageTypes) {
    if (Object.hasOwn(migratedRequests, messageType)) {
      const nativeType = migratedRequests[messageType as keyof typeof migratedRequests];
      expect(bridge, `Missing migrated request ${messageType} → ${nativeType}`).toContain(`'${nativeType}': {`);
    } else {
      expect(source, `Missing message type ${messageType}`).toContain(messageType);
    }
  }
});

test("communication.ts still contains expected RPC command names", () => {
  const source = readFileSync(
    join(getWorkspacePaths().sliderChartsCore, "src/ms-office-specific/communication.ts"),
    "utf8"
  );

  for (const commandName of expectedRpcCommandNames) {
    expect(source, `Missing RPC command ${commandName}`).toContain(commandName);
  }
});
