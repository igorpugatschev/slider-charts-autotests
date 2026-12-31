import {createHash} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import ExcelJS from 'exceljs';

export const warningCases = ['supported-only','unsupported-one','unsupported-outside-selected-range','two-unsupported-sheets'] as const;
export type WarningCase = typeof warningCases[number];
export const lookupFormula = '_xlfn.XLOOKUP(2,F2:F3,G2:G3)';

/** Cached values — authored input. Native Excel qualification обязательна. */
export async function prepareWarningFixture(directory:string,id:WarningCase){
 if(!warningCases.includes(id))throw new Error('Неизвестный warning case');
 await mkdir(directory,{recursive:true});
 const book=new ExcelJS.Workbook();
 const count=id==='two-unsupported-sheets'?2:1;
 for(let i=0;i<count;i++){
  const sheet=book.addWorksheet(i===0?'Данные':'Второй');
  sheet.addRow(['Ряд','Сумма','Число','Контроль']);
  sheet.addRow(['Основной',{formula:'SUM(1,2)',result:3},42,7]);
  // Независимые lookup inputs: результат42 следует из второй строки, не sentinel.
  sheet.getCell('F1').value='Ключ';sheet.getCell('G1').value='Результат';
  sheet.getCell('F2').value=1;sheet.getCell('F3').value=2;
  sheet.getCell('G2').value=11;sheet.getCell('G3').value=42;
  if(id!=='supported-only'){
   const cell=id==='unsupported-outside-selected-range'?'H2':'D2';
   sheet.getCell(cell).value={formula:lookupFormula,result:42};
  }
 }
 book.calcProperties.fullCalcOnLoad=false;
 const file=path.resolve(directory,`warning-${id}.xlsx`);
 const bytes=Buffer.from(await book.xlsx.writeBuffer());
 await writeFile(file,bytes,{flag:'wx'});
 return {id,file,sha256:createHash('sha256').update(bytes).digest('hex'),
  sheet:'Данные',range:'A1:D2',sheets:count,status:'NATIVE_NOT_QUALIFIED',
  authoredExpectedSelectedValues:id==='unsupported-one'||id==='two-unsupported-sheets'?[3,42,42]:[3,42,7],
  warningExpectation:id==='supported-only'?'NONE':'ONCE_PER_PREVIEW',
  qualification:'Проверить native Excel calculated value42 и отсутствие repair; cache не является oracle'};
}
