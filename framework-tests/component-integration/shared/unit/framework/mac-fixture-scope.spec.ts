import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { rm } from "node:fs/promises";
import path from "node:path";
import { expect } from "@playwright/test";
import { createMacGuiTest } from "../../../../../src/fixtures/macos-gui-fixtures.js";
import { currentMacWorkspace } from "../../../../../src/macos/scenario-workspace.js";
import { createMacGuiCoordinator } from "../../../../../src/macos/gui-resource.js";

const root=path.join(tmpdir(),`slider-fixture-probe-${randomUUID()}`);
const coordinator=createMacGuiCoordinator(path.join(root,"gui"));
// Включена только fixture с временным FS lease; приложений/нативного ввода здесь нет.
const test=createMacGuiTest({enabled:()=>true,parent:()=>path.join(root,"cases"),coordinator});
test.afterAll(async()=>{await rm(root,{recursive:true,force:true});});
test("реальный Playwright body получает workspace и lease auto-fixture",async()=>{
  const workspace=currentMacWorkspace();
  expect(workspace.project).toBe("unit");
  expect(workspace.artifactRoot).toContain("case-");
  await (await coordinator.hold("nested-session"))();
  await coordinator.operation("native-helper-placeholder",async()=>{});
  const outsider=createMacGuiCoordinator(path.join(root,"gui"));
  await expect(outsider.hold("another-process")).rejects.toThrow("MAC_GUI_RESOURCE_CONFLICT");
});
