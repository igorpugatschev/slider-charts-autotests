import { expect, test } from "@playwright/test";

import { isR7Executable } from "../../../../../src/r7/windows/r7-paths.js";

test("распознаёт основной и launcher процессы установленного Р‑7", () => {
  expect(isR7Executable("C:\\R7\\DesktopEditors.exe")).toBe(true);
  expect(isR7Executable("C:\\R7\\editors.exe")).toBe(true);
});

test("не принимает посторонний executable", () => {
  expect(isR7Executable("C:\\Windows\\other.exe")).toBe(false);
  expect(isR7Executable("C:/R7/DesktopEditors.exe.backup")).toBe(false);
  expect(isR7Executable("C:/R7/DesktopEditors.exe")).toBe(true);
});
