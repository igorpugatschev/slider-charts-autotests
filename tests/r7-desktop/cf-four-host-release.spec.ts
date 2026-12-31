// TEST_MIGRATION_COMPAT_ENTRY
import { registerCfIntegration } from "../../product-tests/component-integration/windows/r7-desktop/cf-four-host-release.spec.js";
import { registerCfManager } from "../../product-tests/ui/windows/r7-desktop/cf-four-host-release.spec.js";
import { cases } from "../../shared-tests/windows/r7-desktop/cf-four-host-release.support.js";
import { test } from "@playwright/test";
test.describe.configure({mode:'default',retries:0});
for (const host of ["cell", "slide"] as const) for (const item of cases) {
  if (item.id === "manager") registerCfManager(host, item);
  else registerCfIntegration(host, item);
}
