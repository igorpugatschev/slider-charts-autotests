import { unzipArchive, zipArchive } from "../../src/ooxml/async-archive.js";
import ExcelJS from "exceljs";
import { readFile, writeFile, mkdir, copyFile } from "node:fs/promises";
import path from "node:path";
import { strFromU8, strToU8 } from "fflate";
export const cfVariants = ["numeric", "quoted-numeric", "quoted-text", "boolean", "computed", "forward", "backward", "self", "literal", "missing", "original", "original-rules"] as const;
export type CfVariant = typeof cfVariants[number];
export async function createDeveloperCfFixture(file: string, variant: CfVariant) {
 await mkdir(path.dirname(file), {recursive:true});
 if(variant === "original-rules") { await copyFile(process.env.SLIDER_CF_RULES_ORIGINAL ?? "data/regression/28554/test_ruls.xlsx", file); return; }
 if(variant === "original") { await copyFile(process.env.SLIDER_CF_CELL_ORIGINAL ?? "data/regression/28554/rule_cell_ref.xlsx", file); return; }
 const book = new ExcelJS.Workbook();
 const names = variant === "backward" ? ["Sheet2", "Sheet1", "Sheet3"] : ["Sheet1", "Sheet2", "Sheet3"];
 for(const name of names) { const s=book.addWorksheet(name); s.getCell("A1").value=name === "Sheet3" ? "AFTER" : "Категория"; s.getCell("B1").value=12345; }
 const sheet=book.getWorksheet("Sheet1")!;
 ["Тип", "Значение", "Контроль", "Источник", "Независимое"].forEach((v,i)=>sheet.getCell(1,i+1).value=v);
 const rows: Array<Array<string|number|boolean|null>> = [
 ["Число", .5, 5, 5, 7], ["Текст", "0.5", 5, 5, 7], ["Ниже", .4999, 5, 5, 7], ["Выше", .5001, 5, 5, 7], ["Boolean", true, 5, 5, 7], ["Пусто", null, 5, 5, 7]
 ];
 rows.forEach((r,i)=>r.forEach((v,j)=>{sheet.getCell(i+2,j+1).value=v;}));
 book.getWorksheet("Sheet2")!.getCell("C3").value=5;
 sheet.addConditionalFormatting({ref:"E2:E7",rules:[{type:"cellIs",operator:"equal",formulae:["7"],priority:2,style:{fill:{type:"pattern",pattern:"solid",fgColor:{argb:"FF00B050"},bgColor:{argb:"FF00B050"}}}}]});
 const cross=["forward","backward","self","literal","missing"].includes(variant);
 const operand = ({numeric:"0.5", "quoted-numeric":'"0.5"', "quoted-text":'"abc"',boolean:"TRUE", computed:"SUM(0.2,0.3)",forward:"Sheet2!$C$3",backward:"Sheet2!$C$3",self:"$D$3",literal:"5",missing:"Missing!$C$3"} as Record<string,string>)[variant]!;
 if(!cross) sheet.addConditionalFormatting({ref:"B2:B7",rules:[{type:"cellIs",operator:"equal",formulae:[operand],priority:1,style:{fill:{type:"pattern",pattern:"solid",fgColor:{argb:"FFFFC000"},bgColor:{argb:"FFFFC000"}}}}]});
 await book.xlsx.writeFile(file);
 if(cross) {
  const zip=(await unzipArchive(await readFile(file))), index=names.indexOf("Sheet1")+1, key=`xl/worksheets/sheet${index}.xml`;
  let xml=strFromU8(zip[key]!);
  const ext=`<extLst><ext uri="{78C0D931-6437-407D-A8EE-F0AAD7539E65}" xmlns:x14="http://schemas.microsoft.com/office/spreadsheetml/2009/9/main"><x14:conditionalFormattings><x14:conditionalFormatting xmlns:xm="http://schemas.microsoft.com/office/excel/2006/main"><x14:cfRule type="cellIs" operator="equal" priority="1" id="{11111111-1111-1111-1111-111111111111}"><xm:f>${operand}</xm:f><x14:dxf><fill><patternFill patternType="solid"><fgColor rgb="FFFFC000"/><bgColor rgb="FFFFC000"/></patternFill></fill></x14:dxf></x14:cfRule><xm:sqref>C3</xm:sqref></x14:conditionalFormatting></x14:conditionalFormattings></ext></extLst>`;
  xml=xml.replace("</worksheet>",ext+"</worksheet>");zip[key]=strToU8(xml);await writeFile(file,(await zipArchive(zip)));
 }
}
