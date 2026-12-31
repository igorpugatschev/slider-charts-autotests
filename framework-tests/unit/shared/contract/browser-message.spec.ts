import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { BrowserMessageSchema } from "../../../../src/contracts/browser-message.js";

test("Неизвестная строка Type не должна проходить как сообщение редактора", async () => {
  const payload = { Id: "1", Type: "charts.updated", Data: null };
  expect(BrowserMessageSchema.safeParse(payload).success).toBe(true);
  for (const Type of ["", "charts.update", "charts.updated "])
    expect(BrowserMessageSchema.safeParse({ ...payload, Type }).success).toBe(false);
});

test("valid BrowserMessage fixture matches schema", () => {
  const payload = JSON.parse(
    readFileSync("data/contracts/browser-message.loaded.json", "utf8")
  );
  const result = BrowserMessageSchema.safeParse(payload);

  expect(result.success).toBe(true);
});

test("BrowserMessage rejects missing Type", () => {
  const result = BrowserMessageSchema.safeParse({ Id: "1", Data: null });

  expect(result.success).toBe(false);
});
