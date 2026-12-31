import { pathToFileURL } from "node:url";
import {
  collectConsoleErrors,
  expectNoUnexpectedConsoleErrors
} from "../../../../src/assertions/no-unexpected-console-errors.js";
import { ChartEditorPage } from "../../../../src/pages/chart-editor-page.js";
import { expect, test } from "../../../../src/fixtures/webview-fixtures.js";

test("editor target loads without unexpected console errors", async ({ page, request }) => {
  const editor = new ChartEditorPage(page);
  const available = await editor.isAvailable(request);

  test.skip(
    !available,
    "SKIP(reason: editor target is not running; start slider-charts-core dev server and set SLIDER_EDITOR_BASE_URL)"
  );

  const errors = await collectConsoleErrors(page, async () => {
    await editor.open();
    await editor.waitForDocumentReady();
  });

  expect(page.url()).toContain(editor.url);
  expectNoUnexpectedConsoleErrors(errors);
});

test("выбор диаграммы: диалог языка изолирует фокус и возвращает его по Escape", async ({ page }) => {
  const script = process.env.SLIDER_EDITOR_BUNDLE;
  test.skip(!script, "Нужен локальный slider-chart-editor.js и его зависимости");
  const base = new URL(".", pathToFileURL(script!));
  await page.route(/^https?:/, route => route.abort());
  await page.goto(new URL("style.css", base).href);
  await page.setContent('<div id="container" style="height:700px"></div>');
  await page.addStyleTag({ url: new URL("style.css", base).href });
  for (const asset of ["luckysheet/plugins/js/plugin.js", "luckysheet/luckysheet.umd.js", "sheetjs/xlsx.full.min.js"]) {
    await page.addScriptTag({ url: new URL(asset, base).href });
  }
  await page.addScriptTag({ url: pathToFileURL(script!).href });
  await page.evaluate(() => {
    const Editor = Reflect.get(window, "SliderChartEditor");
    new Editor("container", "", [], { getService: () => ({}) }, undefined, { aspectRatio: 1.6 });
  });
  const create = page.getByRole("button", { name: "Создать", exact: true });
  await expect(create).toBeEnabled();
  await page.keyboard.press("Tab");
  await expect(page.locator("#container div:focus")).toContainText("С накоплением");
  await page.keyboard.press("Tab");
  const opener = await page.evaluateHandle(() => document.activeElement);
  await page.keyboard.press("Enter");
  const dialog = page.locator("dialog[open]");
  await expect(dialog).toContainText("Сменить язык");
  await expect(dialog.locator("button.button__close")).toBeFocused();
  // Фоновая команда недоступна из-за модальности, даже если disabled не выставлен.
  await create.evaluate(button => (button as HTMLElement).focus());
  await expect(dialog.locator("button.button__close")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(dialog.locator("button:focus")).toHaveCount(1);
  for (const name of ["Русский язык", "English language", "Сохранить"]) {
    await page.keyboard.press("Tab");
    const button = dialog.getByRole("button", { name, exact: true });
    await expect(button).toBeFocused();
    await expect(button).toBeEnabled();
  }
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  expect(await opener.evaluate(element => element !== null && element === document.activeElement)).toBe(true);
  await expect(create).toBeEnabled();
});
