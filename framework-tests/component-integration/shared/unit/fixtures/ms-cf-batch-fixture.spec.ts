import {expect,test} from '@playwright/test';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import ExcelJS from 'exceljs';
import {strFromU8,unzipSync} from 'fflate';
import {msCfQuarantinePath} from '../../../../../src/desktop-office/ms-native-error-log.js';
import {buildMsCfBatchFixtures,msCfBatchCells} from '../../../../../src/fixtures/ms-cf-batch-fixture.js';

test('MS CF batch:29 независимых ожидаемых цветов и точные границы',()=>{
 const cells=msCfBatchCells();expect(cells).toHaveLength(29);expect(cells[0]).toEqual({cell:'B2',case:'no-match',value:3,expected:'#FF0000'});expect(cells.at(-1)).toEqual({cell:'AD2',case:'duplicates',value:8,expected:'#123456'});
 expect(cells.map(x=>x.expected)).toEqual(['#FF0000','#123456','#123456','#FF0000','#123456','#FF0000','#FF0000','#123456','#123456','#123456','#123456','#FF0000','#0000FF','#FF0000','#FF0000','#0000FF','#0000FF','#FF0000','#123456','#123456','#0000FF','#00FF00','#FF0000','#123456','#123456','#FF0000','#FF0000','#FF0000','#123456']);
 expect(cells.filter(x=>x.case==='outside-scope').map(x=>x.cell)).toEqual(['T2','U2']);
});
test('MS CF batch OOXML:scope/priorities/zeros/reset и hashes, без формул',async()=>{
 const parent=await mkdtemp(path.join(os.tmpdir(),'ms-cf-batch-')),dir=path.join(parent,'generated');
 try{
  const manifest=await buildMsCfBatchFixtures(dir);expect(manifest.range).toBe('A1:AD4');expect(Object.keys(manifest.groups)).toHaveLength(10);
  const buffers=await Promise.all(Object.keys(manifest.files).map(async name=>{const bytes=await readFile(path.join(dir,name));expect(createHash('sha256').update(bytes).digest('hex')).toBe(manifest.files[name]);return bytes;}));
  expect(buffers[0]!.equals(buffers[1]!)).toBe(true);
  const originalXml=strFromU8(unzipSync(buffers[0]!)['xl/worksheets/sheet1.xml']!),resetXml=strFromU8(unzipSync(buffers[2]!)['xl/worksheets/sheet1.xml']!);
  expect(resetXml.replace(/(<c\b[^>]*r="B2"[^>]*><v>)2(<\/v>)/,(_match,before:string,after:string)=>before+'3'+after),'Reset меняет только числовой B2, CF/scope/controls те же').toBe(originalXml);
  for(let index=0;index<buffers.length;index++){
   const w=new ExcelJS.Workbook();await w.xlsx.readFile(path.join(dir,Object.keys(manifest.files)[index]!));const s=w.getWorksheet('Данные')!;expect(s).toBeTruthy();expect(s.rowCount).toBe(4);expect(s.columnCount).toBe(30);
   expect(Array.from({length:29},(_,i)=>s.getCell(2,i+2).value)).toEqual(manifest.cells.map((c,i)=>index===2&&i===0?2:c.value));
   for(const row of [3,4])expect(Array.from({length:29},(_,i)=>s.getCell(row,i+2).value)).toEqual(Array(29).fill(0));
   const zip=unzipSync(buffers[index]!),xml=strFromU8(zip['xl/worksheets/sheet1.xml']!);const styles=strFromU8(zip['xl/styles.xml']!);expect(styles.indexOf('<dxfs')).toBeLessThan(styles.indexOf('<tableStyles'));expect(styles).toContain('<dxfs count="2">');expect(xml).not.toMatch(/<f[\s>]/);expect(xml).toContain('ref="A1:AD4"');
   const blocks=xml.match(/<conditionalFormatting\b[\s\S]*?<\/conditionalFormatting>/g)!;expect(blocks).toHaveLength(9);expect(blocks.some(x=>/sqref="T2:U2"/.test(x))).toBe(false);
   const reverse=blocks.find(x=>x.includes('sqref="N2:P2"'))!;expect(reverse).toMatch(/priority="60"/);expect(reverse).toMatch(/priority="50"/);expect(reverse).toContain('operator="lessThan"');expect(reverse).toContain('operator="greaterThan"');
   const notBetween=blocks.find(x=>x.includes('sqref="H2:J2"'))!;expect(notBetween).toContain('operator="notBetween"');expect(notBetween).toContain('<formula>2</formula><formula>6</formula>');
   const scale=blocks.find(x=>x.includes('sqref="V2:X2"'))!;for(const token of ['type="colorScale"','val="2"','val="5"','val="8"','rgb="FF0000FF"','rgb="FF00FF00"','rgb="FFFF0000"'])expect(scale).toContain(token);
   expect(blocks.find(x=>x.includes('sqref="Y2:AA2"'))).toContain('rank="1"');expect(blocks.find(x=>x.includes('sqref="AB2:AD2"'))).toContain('type="duplicateValues"');
   for(let c=2;c<=30;c++)expect(s.getCell(2,c).fill).toMatchObject({type:'pattern',pattern:'solid',fgColor:{argb:'FF123456'}});
  }
  await expect(buildMsCfBatchFixtures(dir)).rejects.toThrow('нужен новый');expect(await readFile(path.join(dir,'cf-remaining-batch-source.xlsx'))).toEqual(buffers[1]);
 }finally{await rm(parent,{recursive:true,force:true});}
});

test('MS CF quarantine переживает Playwright output cleanup: путь вне output и строгий hash',()=>{
 const root=path.resolve('artifacts'),output=path.join(root,'own-output'),guard=path.join(root,'own-guards'),sha='a'.repeat(64);
 expect(msCfQuarantinePath(guard,output,sha)).toBe(path.join(guard,'ms-cf-batch-'+sha+'.native-error'));
 expect(()=>msCfQuarantinePath(output,output,sha)).toThrow('вне очищаемого');
 expect(()=>msCfQuarantinePath(path.join(output,'nested'),output,sha)).toThrow('вне очищаемого');
 expect(()=>msCfQuarantinePath(guard,output,'../bad')).toThrow('ownedSHA256');
});
