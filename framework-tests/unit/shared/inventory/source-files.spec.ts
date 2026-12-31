import { expect, test } from "@playwright/test";
import { getRequiredSourceFiles } from "../../../../src/inventory/source-files.js";

test("required Slider Diagram source files are declared", () => {
  const files = getRequiredSourceFiles();
  const relativePaths = files.map((file) => file.relativePath);

  expect(relativePaths).toContain("src/ms-office-specific/communication.ts");
  expect(relativePaths).toContain("PowerPointAddIn4.ChartEditor/BrowserMessage.cs");
});
