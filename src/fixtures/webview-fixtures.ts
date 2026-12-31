import { test as base } from "@playwright/test";
import { installWebViewBridgeMock } from "../adapters/webview-bridge-mock.js";

export const test = base.extend({
  page: async ({ page }, use) => {
    // Синтетический self-check не обращается к продукту или внешним ресурсам.
    if (process.env.CHARTS_FRAMEWORK_ISOLATED === "true") {
      await page.context().setOffline(true);
    }
    await installWebViewBridgeMock(page);
    await use(page);
  }
});

export { expect } from "@playwright/test";
