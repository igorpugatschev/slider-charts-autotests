import { getPostedWebViewMessages } from "../../../../src/adapters/webview-bridge-mock.js";
import { expect, test } from "../../../../src/fixtures/webview-fixtures.js";
import { collectConsoleErrors } from "../../../../src/assertions/no-unexpected-console-errors.js";

test("Снимок ошибок консоли ограничен действием и сохраняет внешнюю подписку", async ({ page }) => {
  const seen: string[] = [];
  const observe = (message: { text(): string }) => seen.push(message.text());
  page.on("console", observe);
  try {
    const errors = await collectConsoleErrors(page, async () => {
      await page.evaluate(() => { console.warn("warning"); console.error("first"); });
    });
    await page.evaluate(() => console.error("later"));
    expect(seen).toEqual(["warning", "first", "later"]);
    expect(errors.map(message => message.text())).toEqual(["first"]);
  } finally {
    page.off("console", observe);
  }
});

test("При исключении сборщик консоли освобождает подписку и возвращает исходную ошибку", async ({ page }) => {
  const count = () => (page as typeof page & { listenerCount(event: string): number }).listenerCount("console");
  const before = count();
  const failure = new Error("action failed");
  await expect(collectConsoleErrors(page, async () => { throw failure; })).rejects.toBe(failure);
  expect(count()).toBe(before);
});

test("console error can be forwarded through webview bridge in harness page", async ({ page }) => {
  await page.goto(`data:text/html,<script>
    window.chrome.webview.postMessage({ Type: "error", Data: "test-error" });
  </script>`);

  await expect.poll(async () => getPostedWebViewMessages(page)).toEqual([
    { Type: "error", Data: "test-error" }
  ]);
});
