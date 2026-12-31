/**
 * Универсальный драйвер веб-редактора Slider Diagram внутри WebView2.
 *
 * Работает через штатный Chromium DevTools Protocol (CDP), который WebView2
 * открывает по переменной окружения WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS.
 * Не зависит от агентского клиента (Codex / OpenCode): используются только
 * Playwright из локальных зависимостей framework и стандартные API Windows.
 *
 * Команды:
 *   node scripts/ms-office/webview-editor.mjs list-types --port 9335 [--out <file>]
 *   node scripts/ms-office/webview-editor.mjs create --port 9335 [--type "<подпись>"] [--out <file>] [--shot <png>]
 *   node scripts/ms-office/webview-editor.mjs save   --port 9335 [--out <file>]
 *   node scripts/ms-office/webview-editor.mjs inspect --port 9335 [--out <file>] [--shot <png>]
 *   node scripts/ms-office/webview-editor.mjs wait   --port 9335 [--timeout 60000]
 *   node scripts/ms-office/webview-editor.mjs targets --port 9335
 *
 * Результат всегда JSON в stdout; при --out тот же JSON пишется в файл.
 * Отсутствие страницы редактора — не исключение, а { ok: false, reason }.
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const EDITOR_PAGE_MARKER = "editor.html";
const CREATE_BUTTON_NAME = "Создать";
const SAVE_ICON_MARKER = "M4 4.8V1.6H1.6";
const GALLERY_EXCLUDE = new Set(["Создать", "Создание диаграммы"]);

function parseArguments(argv) {
  const [command, ...rest] = argv;
  const options = { command, port: 9335, timeout: 60000, out: null, shot: null, chartType: null };
  for (let index = 0; index < rest.length; index += 1) {
    const flag = rest[index];
    const value = rest[index + 1];
    if (flag === "--port") { options.port = Number(value); index += 1; }
    else if (flag === "--timeout") { options.timeout = Number(value); index += 1; }
    else if (flag === "--out") { options.out = value; index += 1; }
    else if (flag === "--shot") { options.shot = value; index += 1; }
    else if (flag === "--type") { options.chartType = value; index += 1; }
    else if (flag === "--only") { options.only = value; index += 1; }
    else throw new Error(`UNKNOWN_FLAG: ${flag}`);
  }
  if (!["wait", "create", "save", "inspect", "targets", "list-types", "picker-probe", "export-probe"].includes(options.command)) {
    throw new Error(`UNKNOWN_COMMAND: ${options.command}`);
  }
  return options;
}

async function listTargets(port) {
  const response = await fetch(`http://127.0.0.1:${port}/json/list`);
  if (!response.ok) throw new Error(`CDP_HTTP_${response.status}`);
  return await response.json();
}

function isEditorTarget(target) {
  return typeof target.url === "string" && target.url.includes(EDITOR_PAGE_MARKER);
}

async function waitForEditorTarget(port, timeout) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    try {
      const targets = await listTargets(port);
      const editor = targets.find(isEditorTarget);
      if (editor) return editor;
    } catch {
      // порт ещё не поднят — ждём дальше
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  return null;
}

async function findEditorPage(browser) {
  for (const context of browser.contexts()) {
    for (const page of context.pages()) {
      if (page.url().includes(EDITOR_PAGE_MARKER)) return page;
    }
  }
  return null;
}

async function screenshot(page, file) {
  if (!file) return null;
  await mkdir(path.dirname(path.resolve(file)), { recursive: true });
  await page.screenshot({ path: file }).catch(() => {});
  return file;
}

async function bodyText(page) {
  return (await page.evaluate(() => document.body?.innerText ?? "")).slice(0, 4000);
}

/** Подписи галереи типов в диалоге создания диаграммы.
 *  Берём только плитки: группа из ≥8 однотипных элементов с иконкой и подписью,
 *  отсортированная по визуальному порядку. Это отсекает служебные aria/tooltip-узлы.
 */
async function galleryTypes(page) {
  return await page.evaluate(() => {
    const parents = new Map();
    for (const element of document.querySelectorAll("*")) {
      const text = (element.textContent ?? "").trim();
      if (!text || text.length > 40) continue;
      if (!element.querySelector("img, svg")) continue;
      const rect = element.getBoundingClientRect();
      if (rect.width < 50 || rect.height < 50) continue;
      const parent = element.parentElement;
      if (!parent) continue;
      const list = parents.get(parent) ?? [];
      if (!list.includes(element)) list.push(element);
      parents.set(parent, list);
    }
    let best = [];
    for (const list of parents.values()) {
      if (list.length >= 8 && list.length > best.length) best = list;
    }
    return best
      .sort((left, right) => {
        const a = left.getBoundingClientRect();
        const b = right.getBoundingClientRect();
        return a.top - b.top || a.left - b.left;
      })
      .map((element) => (element.textContent ?? "").trim());
  });
}

/** Клик по плитке типа в галерее: подпись может быть в дочернем узле.
 *  Плитка прокручивается в видимую область, после клика проверяется признак выбора.
 */
async function selectChartType(page, label) {
  const location = await page.evaluate((wanted) => {
    const candidates = [...document.querySelectorAll("button, [role=button], div, span, img, p")];
    for (const candidate of candidates) {
      const text = (candidate.textContent ?? "").trim();
      const alt = candidate.getAttribute?.("alt") ?? "";
      if (text !== wanted && alt !== wanted) continue;
      let tile = candidate;
      while (tile && tile.parentElement && tile.getBoundingClientRect().height < 60) tile = tile.parentElement;
      tile.scrollIntoView({ block: "center", inline: "center" });
      const rect = tile.getBoundingClientRect();
      if (rect.width < 20 || rect.height < 20) continue;
      return { ok: true, x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    }
    return { ok: false };
  }, label);
  if (!location.ok) return { ok: false, label };

  await page.mouse.click(location.x, location.y);
  await page.waitForTimeout(500);
  const selected = await page.evaluate((wanted) => {
    for (const element of document.querySelectorAll("*")) {
      if ((element.textContent ?? "").trim() !== wanted) continue;
      if (!element.querySelector("img, svg")) continue;
      let tile = element;
      while (tile && tile.parentElement && tile.getBoundingClientRect().height < 60) tile = tile.parentElement;
      if ((tile.className ?? "").toString().includes("selected")) return true;
    }
    return false;
  }, label);
  return { ok: true, label, selected };
}

/** Подпись выбранного типа в шапке диалога создания. */
async function selectedHeader(page) {
  return await page.evaluate(() => {
    const text = document.body?.innerText ?? "";
    const lines = text.split("\n").map((line) => line.trim()).filter(Boolean);
    const index = lines.indexOf("Создание диаграммы");
    return index >= 0 && lines.length > index + 1 ? lines[index + 1] : null;
  });
}

/** Ожидание готового редактора диаграммы (холст + сетка данных). */
async function waitForChartReady(page, timeout = 30000) {
  const deadline = Date.now() + timeout;
  let canvasCount = 0;
  while (Date.now() < deadline) {
    canvasCount = await page.evaluate(() => document.querySelectorAll("canvas").length);
    const hasGrid = await page.evaluate(() => Boolean(document.querySelector("#luckysheet, .luckysheet")));
    if (canvasCount > 0 && hasGrid) return { ready: true, canvasCount };
    await page.waitForTimeout(250);
  }
  return { ready: false, canvasCount };
}

/** Один раз на действие: считает запросы native.file.select* на JS-мосту.
 *  Диалог не открывается: ответ формируется как у хоста. */
async function pickerProbe(page) {
  const patch = await page.evaluate(() => {
    const webview = window.chrome?.webview;
    if (!webview || typeof webview.postMessage !== "function") return { ok: false, reason: "WEBVIEW_BRIDGE_MISSING" };
    const original = webview.postMessage.bind(webview);
    const probe = { requests: [] };
    window.__pickerProbe = probe;
    webview.postMessage = (raw) => {
      let command = null;
      try { command = JSON.parse(raw); } catch { }
      if (command && /^native\.file\.select(Spreadsheet)?$/.test(command.Type)) {
        probe.requests.push(command);
        setTimeout(() => webview.dispatchEvent(new MessageEvent("message", { data: { Type: command.Type, Data: JSON.stringify({ ok: true, result: null }), Id: command.Id } })), 0);
        return;
      }
      return original(raw);
    };
    return { ok: true };
  });
  if (!patch.ok) return patch;
  const panel = await page.evaluate(() => {
    const button = [...document.querySelectorAll("button.wrapper")].find((candidate) => candidate.querySelector('svg path[d^="M1.67632"]'));
    if (!button) return false;
    button.click();
    return true;
  });
  if (!panel) return { ok: false, reason: "LINKS_PANEL_BUTTON_NOT_FOUND" };
  await page.waitForTimeout(1500);
  const buttons = await page.evaluate(() => [...document.querySelectorAll("button")]
    .filter((button) => { const rect = button.getBoundingClientRect(); return rect.width > 0 && rect.height > 0; })
    .map((button) => (button.textContent ?? "").trim()).filter(Boolean));
  const clicked = await page.evaluate(() => {
    const preferences = [/из другого файла/i, /добавить привязку/i, /добавить файл/i];
    for (const pattern of preferences) {
      const button = [...document.querySelectorAll("button")].find((candidate) => {
        const rect = candidate.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0 && pattern.test((candidate.textContent ?? "").trim());
      });
      if (button) {
        button.click();
        return (button.textContent ?? "").trim();
      }
    }
    return null;
  });
  await page.waitForTimeout(4000);
  const requests = await page.evaluate(() => (window.__pickerProbe?.requests ?? []).map((command) => ({ Type: command.Type, Data: command.Data, Id: command.Id })));
  return {
    ok: requests.length === 1,
    reason: requests.length === 0 ? "PICKER_REQUEST_MISSING" : requests.length > 1 ? "DUPLICATE_PICKER_REQUESTS" : undefined,
    clicked,
    buttons: buttons.slice(0, 30),
    requestCount: requests.length,
    requests,
  };
}

async function run() {
  const options = parseArguments(process.argv.slice(2));
  const report = { command: options.command, port: options.port, ok: false };

  if (options.command === "targets") {
    report.targets = (await listTargets(options.port)).map((target) => ({ type: target.type, title: target.title, url: target.url }));
    report.ok = report.targets.length > 0;
    return report;
  }

  if (options.command === "export-probe") {
    // Страница выгрузки логов открывается отдельным WebView2 target.
    const browser = await chromium.connectOverCDP(`http://127.0.0.1:${options.port}`);
    try {
      let exportPage = null;
      for (const context of browser.contexts()) {
        for (const page of context.pages()) {
          if (page.url().includes("exportLogs.html")) exportPage = page;
        }
      }
      if (!exportPage) {
        report.reason = "EXPORT_PAGE_NOT_FOUND";
        return report;
      }
      report.url = exportPage.url();
      report.selection = await exportPage.evaluate((pattern) => {
        const regex = pattern ? new RegExp(pattern) : null;
        const changed = [];
        for (const checkbox of document.querySelectorAll("input[type=checkbox]")) {
          const label = checkbox.closest("label")?.textContent?.trim() ?? checkbox.name;
          const desired = regex ? regex.test(label) : checkbox.checked;
          if (checkbox.checked !== desired) { checkbox.click(); changed.push({ label: label.slice(0, 60), desired }); }
        }
        return changed;
      }, options.only ?? null);
      report.snapshot = await exportPage.evaluate(() => ({
        buttons: [...document.querySelectorAll("button")].map((button) => (button.textContent ?? "").trim()).filter(Boolean),
        checkboxes: [...document.querySelectorAll("input[type=checkbox]")].map((checkbox) => ({ label: checkbox.closest("label")?.textContent?.trim() ?? checkbox.name, checked: checkbox.checked })),
        bodyText: document.body.innerText.slice(0, 800),
      }));
      report.clicked = await exportPage.evaluate(() => {
        const button = [...document.querySelectorAll("button")].find((candidate) => candidate.getBoundingClientRect().width > 0 && candidate.getBoundingClientRect().height > 0);
        if (!button) return null;
        const text = (button.textContent ?? "").trim();
        button.click();
        return text;
      });
      await exportPage.waitForTimeout(1500);
      report.ok = true;
      return report;
    } finally {
      await browser.close().catch(() => {});
    }
  }

  if (options.command === "wait") {
    const target = await waitForEditorTarget(options.port, options.timeout);
    report.ok = Boolean(target);
    report.target = target ? { title: target.title, url: target.url } : null;
    if (!target) report.reason = "EDITOR_TARGET_NOT_FOUND";
    return report;
  }

  const target = await waitForEditorTarget(options.port, options.timeout);
  if (!target) {
    report.reason = "EDITOR_TARGET_NOT_FOUND";
    return report;
  }

  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${options.port}`);
  try {
    const page = await findEditorPage(browser);
    if (!page) {
      report.reason = "EDITOR_PAGE_NOT_FOUND";
      return report;
    }
    report.url = page.url();

    if (options.command === "list-types") {
      const labels = await galleryTypes(page);
      report.types = labels.filter((label) => !GALLERY_EXCLUDE.has(label));
      report.ok = report.types.length > 0;
      if (!report.ok) report.reason = "GALLERY_EMPTY";
      return report;
    }

    if (options.command === "inspect") {
      report.bodyText = await bodyText(page);
      report.canvasCount = await page.evaluate(() => document.querySelectorAll("canvas").length);
      report.screenshot = await screenshot(page, options.shot);
      report.ok = report.canvasCount > 0;
      return report;
    }

    if (options.command === "create") {
      if (options.chartType) {
        const selection = await selectChartType(page, options.chartType);
        report.selection = selection;
        if (!selection.ok) {
          report.reason = "CHART_TYPE_NOT_FOUND";
          return report;
        }
        if (!selection.selected) {
          report.reason = "CHART_TYPE_NOT_SELECTED";
          report.selectedHeader = await selectedHeader(page);
          return report;
        }
        report.selectedHeader = await selectedHeader(page);
      }
      const createButton = page.getByRole("button", { name: CREATE_BUTTON_NAME, exact: true });
      await createButton.waitFor({ state: "visible", timeout: 20000 });
      await createButton.click();
      const readiness = await waitForChartReady(page);
      report.canvasCount = readiness.canvasCount;
      report.screenshot = await screenshot(page, options.shot);
      report.bodyText = (await bodyText(page)).slice(0, 600);
      report.ok = readiness.ready;
      if (!report.ok) report.reason = "CHART_NOT_RENDERED";
      return report;
    }

    if (options.command === "picker-probe") {
      report.picker = await pickerProbe(page);
      report.ok = report.picker.ok;
      if (!report.ok) report.reason = report.picker.reason ?? "PICKER_PROBE_FAILED";
      return report;
    }

    // save: редактор закрывается хостом сразу после сохранения, поэтому
    // закрытие страницы здесь ожидаемо и не является ошибкой.
    const clicked = await page.evaluate((marker) => {
      const buttons = [...document.querySelectorAll("button")].filter((element) => !element.classList.contains("disabled"));
      const target = buttons.find((element) => (element.outerHTML ?? "").includes(marker));
      if (!target) return { ok: false, total: buttons.length };
      target.click();
      return { ok: true, total: buttons.length };
    }, SAVE_ICON_MARKER);
    report.clicked = clicked;
    report.ok = clicked.ok;
    if (!clicked.ok) report.reason = "SAVE_CONTROL_NOT_FOUND";
    return report;
  } finally {
    await browser.close().catch(() => {});
  }
}

try {
  const report = await run();
  const text = JSON.stringify(report, null, 2);
  const outIndex = process.argv.indexOf("--out");
  if (outIndex > 0) {
    const out = process.argv[outIndex + 1];
    await mkdir(path.dirname(path.resolve(out)), { recursive: true });
    await writeFile(out, `${text}\n`);
  }
  console.log(text);
  process.exitCode = report.ok ? 0 : 1;
} catch (error) {
  console.log(JSON.stringify({ ok: false, reason: "DRIVER_ERROR", error: String(error) }, null, 2));
  process.exitCode = 1;
}
