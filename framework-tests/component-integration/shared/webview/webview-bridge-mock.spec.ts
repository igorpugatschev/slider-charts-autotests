import { getPostedWebViewMessages } from "../../../../src/adapters/webview-bridge-mock.js";
import { expect, test } from "../../../../src/fixtures/webview-fixtures.js";

test("mock webview captures postMessage payloads", async ({ page }) => {
  await page.goto(
    "data:text/html,<script>window.chrome.webview.postMessage({Type:'loaded'})</script>"
  );

  await expect.poll(async () => getPostedWebViewMessages(page)).toEqual([{ Type: "loaded" }]);
});
