import { mkdir } from "node:fs/promises";
import path from "node:path";

export async function createBlankWorkbook(outputPath: string): Promise<void> {
  await mkdir(path.dirname(outputPath), { recursive: true });
  const ExcelJS = (await import("exceljs")).default;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Slider Diagram charts-autotests";
  workbook.subject = "Регрессионный набор Slider Diagram";
  workbook.addWorksheet("Лист1");
  await workbook.xlsx.writeFile(outputPath);
}
