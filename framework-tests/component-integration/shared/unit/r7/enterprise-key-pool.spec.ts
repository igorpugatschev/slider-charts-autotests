import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { expect, test } from "@playwright/test";
import ExcelJS from "exceljs";

import { EnterpriseKeyPool } from
  "../../../../../src/r7/slider/enterprise-key-pool.js";

test("выдаёт только незачёркнутый ключ и помечает его после использования", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "slider-key-pool-"));
  const workbookPath = path.join(root, "keys.xlsx");
  try {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("1 day");
    sheet.getCell("A1").value = "Ключ";
    sheet.getCell("A2").value = "USED-000000000000000000000001";
    sheet.getCell("A2").font = { strike: true };
    sheet.getCell("A3").value = "FREE-000000000000000000000002";
    await workbook.xlsx.writeFile(workbookPath);

    const pool = new EnterpriseKeyPool(workbookPath, { mode: "local-test" });
    await expect(pool.status()).resolves.toEqual({ total: 2, used: 1, remaining: 1 });
    const lease = await pool.acquire();
    expect(lease).toMatchObject({ row: 3, remainingBeforeUse: 1 });
    expect(lease.key).not.toContain("USED-");
    await expect(pool.status()).resolves.toEqual({
      total: 2, used: 1, remaining: 1
    });
    await expect(pool.markUsed(lease)).resolves.toEqual({
      total: 2, used: 2, remaining: 0
    });
    await expect(pool.acquire()).rejects.toThrow("ENTERPRISE_KEY_POOL_EXHAUSTED");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("после отметки отклонённого однодневного ключа выдаёт следующий по порядку", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "slider-key-pool-next-"));
  const workbookPath = path.join(root, "keys.xlsx");
  try {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("1 day");
    sheet.getCell("A1").value = "Ключ";
    sheet.getCell("A2").value = "REJECTED-00000000000000000001";
    sheet.getCell("A3").value = "NEXT-000000000000000000000002";
    await workbook.xlsx.writeFile(workbookPath);

    const pool = new EnterpriseKeyPool(workbookPath, { mode: "local-test" });
    const rejected = await pool.acquire();
    expect(rejected.row).toBe(2);
    await pool.markUsed(rejected);

    const next = await pool.acquire();
    expect(next.row).toBe(3);
    expect(next.key).not.toContain("REJECTED-");
    await expect(pool.status()).resolves.toEqual({
      total: 2, used: 1, remaining: 1
    });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("помечает только одну ячейку при общем стиле большого пула", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "slider-key-pool-shared-"));
  const workbookPath = path.join(root, "keys.xlsx");
  try {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("1 day");
    const sharedFont = { name: "Calibri", size: 11 };
    for (let row = 2; row <= 301; row += 1) {
      const cell = sheet.getCell(row, 1);
      cell.value = `KEY-${String(row).padStart(28, "0")}`;
      cell.font = sharedFont;
    }
    await workbook.xlsx.writeFile(workbookPath);

    const pool = new EnterpriseKeyPool(workbookPath, { mode: "local-test" });
    const first = await pool.acquire();
    await pool.markUsed(first);
    await expect(pool.status()).resolves.toEqual({
      total: 300, used: 1, remaining: 299
    });
    await expect(pool.acquire()).resolves.toMatchObject({ row: 3 });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
