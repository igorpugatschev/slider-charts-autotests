import { access } from "node:fs/promises";

import ExcelJS from "exceljs";
import { SharedKeyLedger, type LedgerOptions, type SharedLease } from "./shared-key-ledger.js";

export interface EnterpriseKeyLease {
  key: string;
  sheetName: string;
  row: number;
  column: number;
  remainingBeforeUse: number;
  leaseId?: string;
  owner?: string;
}

export interface EnterpriseKeyPoolStatus {
  total: number;
  used: number;
  remaining: number;
}

const KEY_MIN_LENGTH = 20;

export class EnterpriseKeyPool {
  private readonly shared?: SharedKeyLedger;
  constructor(private readonly workbookPath: string, options: LedgerOptions & { mode?: "local-test" | "shared" } = {}) {
    if (options.mode !== "local-test") this.shared = new SharedKeyLedger(options);
  }

  async status(): Promise<EnterpriseKeyPoolStatus> {
    if (this.shared) return this.shared.status();
    const { candidates } = await this.readCandidates();
    const used = candidates.filter(item => item.used).length;
    return { total: candidates.length, used, remaining: candidates.length - used };
  }

  async acquire(): Promise<EnterpriseKeyLease> {
    if (this.shared) return this.shared.acquire();
    const { candidates } = await this.readCandidates();
    const available = candidates.filter(item => !item.used);
    const next = available[0];
    if (!next) {
      throw new Error(
        "ENTERPRISE_KEY_POOL_EXHAUSTED: незачёркнутых однодневных ключей " +
        "не осталось; запросите у пользователя новый пакет ключей"
      );
    }
    return {
      key: next.key,
      sheetName: next.sheetName,
      row: next.row,
      column: next.column,
      remainingBeforeUse: available.length
    };
  }

  async markUsed(lease: EnterpriseKeyLease): Promise<EnterpriseKeyPoolStatus> {
    if (this.shared) {
      if (!lease.leaseId || !lease.owner) throw new Error("KEY_LEDGER_LEASE_REQUIRED");
      return this.shared.markUsed(lease as SharedLease);
    }
    await access(this.workbookPath);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.readFile(this.workbookPath);
    const worksheet = workbook.getWorksheet(lease.sheetName);
    if (!worksheet) throw new Error("лист пула ENTERPRISE-ключей не найден");
    const cell = worksheet.getCell(lease.row, lease.column);
    if (String(cell.value ?? "").trim() !== lease.key) {
      throw new Error("пул ENTERPRISE-ключей изменился после получения ключа");
    }
    cell.style = structuredClone(cell.style);
    cell.font = { ...cell.font, strike: true };
    await workbook.xlsx.writeFile(this.workbookPath);
    return this.status();
  }

  private async readCandidates(): Promise<{
    candidates: Array<{
      key: string;
      sheetName: string;
      row: number;
      column: number;
      used: boolean;
    }>;
  }> {
    await access(this.workbookPath).catch(() => {
      throw new Error(
        `ENTERPRISE_KEY_POOL_MISSING: локальная книга не найдена: ${this.workbookPath}`
      );
    });
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.readFile(this.workbookPath);
    const candidates: Array<{
      key: string;
      sheetName: string;
      row: number;
      column: number;
      used: boolean;
    }> = [];
    for (const worksheet of workbook.worksheets) {
      worksheet.eachRow((row, rowNumber) => row.eachCell((cell, columnNumber) => {
        const key = typeof cell.value === "string" ? cell.value.trim() : "";
        if (key.length < KEY_MIN_LENGTH || /\s/.test(key)) return;
        candidates.push({
          key,
          sheetName: worksheet.name,
          row: rowNumber,
          column: columnNumber,
          used: cell.font?.strike === true
        });
      }));
    }
    return { candidates };
  }
}
