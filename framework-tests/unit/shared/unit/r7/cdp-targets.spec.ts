import { expect, test } from "@playwright/test";

import {
  selectPresentationTarget
} from "../../../../../src/r7/cdp/cdp-targets.js";

test("выбирает только page target презентации", () => {
  const target = selectPresentationTarget([
    { type: "page", url: "file:///index.html", title: "Hello" },
    {
      type: "page",
      url: "file:///documents/index.html?doctype=presentation",
      title: "R7-OFFICE Documents",
      webSocketDebuggerUrl: "ws://127.0.0.1:8080/devtools/page/1"
    }
  ]);

  expect(target.webSocketDebuggerUrl).toContain("/devtools/page/1");
});

test("явно сообщает об отсутствии presentation target", () => {
  expect(() =>
    selectPresentationTarget([
      { type: "page", url: "file:///index.html", title: "Hello" }
    ])
  ).toThrow("Presentation CDP target не найден");
});

test("выбирает запрошенный файл, а не первую восстановленную презентацию", () => {
  const targets = ["old.pptx", "Проверка формата.pptx"].map((name, index) => ({
    type: "page", title: "R7-OFFICE Documents",
    url: `file:///documents/index.html?doctype=presentation&title=${encodeURIComponent(name)}`,
    webSocketDebuggerUrl: `ws://127.0.0.1:8080/devtools/page/${index}`
  }));
  expect(selectPresentationTarget(targets, "Проверка формата.pptx")).toBe(targets[1]);
  expect(() => selectPresentationTarget(targets, "missing.pptx")).toThrow("не найден");
  expect(() => selectPresentationTarget(targets)).toThrow("неоднозначен");
});

test("не выбирает произвольную копию при двух окнах с одинаковым именем", () => {
  const target = {type:"page",title:"R7",url:"file:///index.html?doctype=presentation&title=test.pptx",
    webSocketDebuggerUrl:"ws://127.0.0.1:8080/page/1"};
  expect(() => selectPresentationTarget([target, {...target}], "test.pptx"))
    .toThrow("неоднозначен");
});
