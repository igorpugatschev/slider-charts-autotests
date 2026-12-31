import { expect, test } from "@playwright/test";
import os from "node:os";
import path from "node:path";
import { AdCommandError, AdProtocolError, parseEnvelope, requireOk } from "../../src/research/agent-desktop/envelope.js";
import { assertEvidenceLocation, EvidenceLocationError } from "../../src/research/agent-desktop/evidence.js";
import type { AdNode } from "../../src/research/agent-desktop/tree.js";
import { collectNamed, diffNamed, findByRef, findUnique, summarizeTree } from "../../src/research/agent-desktop/tree.js";

function node(partial: Partial<AdNode> & { role: string }): AdNode {
  return { ...partial };
}

test("envelope 2.6: успешный ответ отдаёт data, ошибка остаётся машинной", () => {
  const ok = parseEnvelope(JSON.stringify({ version: "2.6", ok: true, command: "version", data: { version: "1.2.0" } }));
  expect(requireOk(ok)).toEqual({ version: "1.2.0" });
  const failure = parseEnvelope(
    JSON.stringify({
      version: "2.6",
      ok: false,
      command: "click",
      error: { code: "STALE_REF", message: "ref устарел", disposition: { delivery: "not_delivered", retry: "safe" }, recovery: { requires_fresh_snapshot: true } }
    })
  );
  expect(() => requireOk(failure)).toThrow(AdCommandError);
  try {
    requireOk(failure);
  } catch (error) {
    const typed = error as AdCommandError;
    expect(typed.code).toBe("STALE_REF");
    expect(typed.retry).toBe("safe");
    expect(typed.requiresFreshSnapshot).toBe(true);
  }
});

test("envelope 2.6: частичный или чужой вывод не выдаётся за наблюдение", () => {
  for (const raw of ["", "not json", "{}", JSON.stringify({ ok: true, command: "version", data: {} }), JSON.stringify({ version: "2.6", ok: false, command: "click" })]) {
    expect(() => parseEnvelope(raw)).toThrow(AdProtocolError);
  }
});

const tree: AdNode = node({
  role: "window",
  children: [
    node({
      role: "group",
      children: [
        node({ role: "webarea", name: "Rsbuild App", children: [] }),
        node({
          role: "group",
          children: [
            node({ role: "button", name: "Создать", ref_id: "@s1:e2", states: [] }),
            node({ role: "button", ref_id: "@s1:e3" }),
            node({ role: "statictext", name: "Слайдер Диаграммы" }),
            node({ role: "textfield", name: "A1", ref_id: "@s1:e4" })
          ]
        })
      ]
    })
  ]
});

test("дерево: метрики считают именованные и безымянные интерактивные элементы отдельно", () => {
  const summary = summarizeTree(tree);
  expect(summary.totalNodes).toBe(8);
  expect(summary.maxDepth).toBe(3);
  expect(summary.refCount).toBe(3);
  expect(summary.interactiveTotal).toBe(3);
  expect(summary.interactiveNamed).toBe(2);
  expect(summary.interactiveUnnamed).toBe(1);
  expect(summary.roles.button).toBe(2);
  expect(summary.webAreas).toEqual([{ name: "Rsbuild App", depth: 2, childCount: 0 }]);
});

test("дерево: пустой webarea фиксируется как граница наблюдения, а не как отсутствие UI", () => {
  const summary = summarizeTree(tree);
  expect(summary.webAreas[0]?.childCount).toBe(0);
});

test("дерево: поиск по ref и по паре роль+имя не угадывает при неоднозначности", () => {
  expect(findByRef(tree, "@s1:e3")?.role).toBe("button");
  expect(findByRef(tree, "@s1:e99")).toBeNull();
  expect(findUnique(tree, "button", "Создать")?.ref_id).toBe("@s1:e2");
  expect(findUnique(tree, "button", "Нет такой")).toBeNull();
  const twins = node({ role: "window", children: [node({ role: "button", name: "OK" }), node({ role: "button", name: "OK" })] });
  expect(findUnique(twins, "button", "OK")).toBeNull();
});

test("дерево: delta именованных узлов показывает добавленные и исчезнувшие имена", () => {
  const before = collectNamed(tree);
  const after = collectNamed(
    node({
      role: "window",
      children: [node({ role: "button", name: "Создать" }), node({ role: "statictext", name: "Редактирование" })]
    })
  );
  const delta = diffNamed(before, after);
  expect(delta.added).toContain("statictext|Редактирование");
  expect(delta.removed).toContain("textfield|A1");
  expect(delta.added).not.toContain("button|Создать");
});

test("evidence: каталог внутри Git-дерева вне .reports отклоняется", async () => {
  const repoRoot = process.cwd();
  const reportsDir = path.join(repoRoot, ".reports", "research-agent-desktop");
  const externalDir = path.join(os.tmpdir(), "agent-desktop-evidence");
  await expect(assertEvidenceLocation(path.join(repoRoot, "evidence-run"))).rejects.toThrow(EvidenceLocationError);
  await expect(assertEvidenceLocation(reportsDir)).resolves.toBe(path.resolve(reportsDir));
  await expect(assertEvidenceLocation(externalDir)).resolves.toBe(path.resolve(externalDir));
});
