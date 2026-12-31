import { test } from "@playwright/test";
import { type Case, runCfCase } from "../../../../shared-tests/windows/r7-desktop/cf-four-host-release.support.js";

export function registerCfIntegration(host: "cell" | "slide", item: Case): void {
  test(`${item.bug}: Р-7 ${host}, независимый import/GUI/save/full restart`, async () => { await runCfCase(host, item); });
}
