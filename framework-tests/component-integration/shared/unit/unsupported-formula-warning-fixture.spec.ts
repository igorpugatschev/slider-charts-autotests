import {mkdtemp,readFile,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import ExcelJS from 'exceljs';
import {expect,test} from '@playwright/test';
import {lookupFormula,prepareWarningFixture} from '../../../../src/fixtures/unsupported-formula-warning-fixture.js';

test('warning fixture: lookup inputs и outside range независимы от cached значения',async()=>{
 const dir=await mkdtemp(path.join(os.tmpdir(),'slider-warning-'));
 try{
  const manifest=await prepareWarningFixture(dir,'unsupported-outside-selected-range');
  const book=new ExcelJS.Workbook();await book.xlsx.readFile(manifest.file);
  const sheet=book.getWorksheet('Данные')!;
  expect([sheet.getCell('F2').value,sheet.getCell('F3').value]).toEqual([1,2]);
  expect([sheet.getCell('G2').value,sheet.getCell('G3').value]).toEqual([11,42]);
  expect(sheet.getCell('H2').value).toEqual({formula:lookupFormula,result:42});
  expect(sheet.getCell('D2').value).toBe(7);
  expect(manifest.status).toBe('NATIVE_NOT_QUALIFIED');
  const before=await readFile(manifest.file);
  await expect(prepareWarningFixture(dir,manifest.id)).rejects.toMatchObject({code:'EEXIST'});
  expect(await readFile(manifest.file)).toEqual(before);
 }finally{await rm(dir,{recursive:true,force:true});}
});

test('warning fixture: два unsupported листа и поддержанный контроль',async()=>{
 const dir=await mkdtemp(path.join(os.tmpdir(),'slider-warning-'));
 try{
  for(const id of ['supported-only','two-unsupported-sheets'] as const){
   const item=await prepareWarningFixture(dir,id);const book=new ExcelJS.Workbook();await book.xlsx.readFile(item.file);
   expect(book.worksheets).toHaveLength(id==='supported-only'?1:2);
   for(const sheet of book.worksheets){
    expect(sheet.getCell('B2').value).toEqual({formula:'SUM(1,2)',result:3});
    expect(sheet.getCell('C2').value).toBe(42);
    expect(sheet.getCell('D2').value).toEqual(id==='supported-only'?7:{formula:lookupFormula,result:42});
   }
  }
 }finally{await rm(dir,{recursive:true,force:true});}
});
