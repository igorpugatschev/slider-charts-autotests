import { readFile } from "node:fs/promises";
import path from "node:path";

import { expect, test } from "@playwright/test";
import fg from "fast-glob";

test("desktop regression не хранит одноразовые bug-spec имена", async () => {
  const specs = await fg("tests/r7-desktop/*.spec.ts");
  const taskSpecific = specs.filter(filePath =>
    /^bug-/i.test(path.basename(filePath))
  );

  expect(taskSpecific).toEqual([]);
});

test("desktop regression не зависит от профиля конкретного пользователя", async () => {
  const files = await fg([
    "src/**/*.ts",
    "scripts/**/*.ts",
    "tests/r7-desktop/**/*.ts"
  ]);
  const violations: string[] = [];
  for (const filePath of files) {
    const source = await readFile(filePath, "utf8");
    if (/C:\\\\Users\\\\|process\.env\.USERPROFILE|["']Downloads["']/.test(source)) {
      violations.push(filePath);
    }
  }

  expect(violations).toEqual([]);
});

test("runtime manifests не закрепляют идентификатор одной сборки", async () => {
  const files = await fg(["src/**/*.ts", "tests/r7-desktop/**/*.ts"]);
  const violations: string[] = [];
  for (const filePath of files) {
    const source = await readFile(filePath, "utf8");
    if (/packageSha256\s*:\s*["'][A-F0-9]{64}["']/i.test(source)) {
      violations.push(filePath);
    }
  }

  expect(violations).toEqual([]);
});
