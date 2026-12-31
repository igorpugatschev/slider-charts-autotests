import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import type {RegressionJob} from './regression-plan.js';

interface Input {file:string;sheet:string;range:string;sha256:string;oracle?:boolean}

function coordinate(address:string) {
  const match=/^([A-Z]{1,3})([1-9]\d*)$/.exec(address);
  if(!match)throw Error('RANGE');
  const column=[...match[1]!].reduce((n,c)=>n*26+c.charCodeAt(0)-64,0);
  return {column,row:Number(match[2])};
}

function fits(range:string,rows:number,columns:number) {
  const [first,last=first,...extra]=range.split(':');
  const a=coordinate(first!),b=coordinate(last!);
  return !extra.length && a.row<=b.row && a.column<=b.column && b.row<=rows && b.column<=columns;
}

async function checkBook(root:string,input:Input):Promise<string[]> {
  const issues:string[]=[];
  const file=path.resolve(root,input.file);
  try {
    const bytes=await readFile(file);
    if(createHash('sha256').update(bytes).digest('hex')!==input.sha256)issues.push('HASH');
    const {default:ExcelJS}=await import('exceljs');
    const book=new ExcelJS.Workbook();
    await book.xlsx.load(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
    const sheet=book.getWorksheet(input.sheet);
    if(!sheet)issues.push('SHEET');
    else if(!fits(input.range,sheet.rowCount,sheet.columnCount))issues.push('RANGE');
  } catch { issues.push('BOOK_UNREADABLE'); }
  if(input.oracle===true) {
    try {
      const oracle=JSON.parse(await readFile(file+'.oracle.json','utf8'));
      if(oracle.sourceSha256!==input.sha256)issues.push('ORACLE_HASH');
      if(!Array.isArray(oracle.cells)||!oracle.cells.length)issues.push('ORACLE_CELLS');
    } catch { issues.push('ORACLE_UNREADABLE'); }
  }
  return issues.map(reason=>`${file}: ${reason}`);
}

function valid(input:Input) {
  return input && typeof input.file==='string' && input.file.endsWith('.xlsx') &&
    typeof input.sheet==='string' && input.sheet.trim() && typeof input.range==='string' &&
    /^[a-f0-9]{64}$/.test(input.sha256) && (input.oracle===undefined||typeof input.oracle==='boolean');
}

export async function checkInputs(job:RegressionJob,root:string,env:NodeJS.ProcessEnv) {
  const manifest=JSON.parse(await readFile(path.resolve(root,job.env!.CHARTS_INPUTS!),'utf8'));
  const inputs:Input[]=manifest.inputs;
  if(manifest.jobId!==job.id||!Array.isArray(inputs)||!inputs.length||!inputs.every(valid))throw Error('INVALID_INPUT_MANIFEST');
  const base=path.resolve(root,env.SLIDER_R7_ARTIFACT_ROOT??'artifacts');
  return (await Promise.all(inputs.map(input=>checkBook(base,input)))).flat();
}
