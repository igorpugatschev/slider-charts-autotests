import { expect, test } from "@playwright/test";

test("runner executes TypeScript tests", async () => {
  expect(process.version).toMatch(/^v20\.|^v22\.|^v24\./);
});
