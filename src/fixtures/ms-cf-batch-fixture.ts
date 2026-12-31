import { unzipArchive, zipArchive } from "../ooxml/async-archive.js";
import {createHash} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { strFromU8, strToU8 } from 'fflate';

const BASE='#123456',RED='#FF0000',BLUE='#0000FF',GREEN='#00FF00';
export const MS_CF_BATCH_GROUPS=[
 {id:'no-match',values:[3,2,1],expected:[RED,BASE,BASE]},
 {id:'not-equal',values:[4,5,6],expected:[RED,BASE,RED]},
 {id:'not-between-low',values:[1,2,3],expected:[RED,BASE,BASE]},
 {id:'not-between-high',values:[5,6,7],expected:[BASE,BASE,RED]},
 {id:'reverse-priority',values:[2,5,6],expected:[BLUE,RED,RED]},
 {id:'priority-extra-boundaries',values:[1,3,7],expected:[BLUE,BLUE,RED]},
 {id:'outside-scope',values:[5,5],expected:[BASE,BASE]},
 {id:'color-scale',values:[2,5,8],expected:[BLUE,GREEN,RED]},
 {id:'top-one',values:[2,5,8],expected:[BASE,BASE,RED]},
 {id:'duplicates',values:[5,5,8],expected:[RED,RED,BASE]}
] as const;
export type BatchCell={cell:string;case:string;value:number;expected:string};
export type MsCfBatchManifest={description:string;sheet:string;range:string;base:string;source_route:string;files:Record<string,string>;groups:Record<string,string>;cells:BatchCell[];refresh:{cell:string;values:number[];expected:string[];instruction:string}};
function column(n:number):string{let s='';while(n){const r=(n-1)%26;s=String.fromCharCode(65+r)+s;n=Math.floor((n-1)/26);}return s;}
export function msCfBatchCells():BatchCell[]{let i=2;return MS_CF_BATCH_GROUPS.flatMap(g=>g.values.map((value,j)=>({cell:column(i++)+'2',case:g.id,value,expected:g.expected[j]!})));}
/** Генерация пользовательских XLSX-данных, без обращения к продукту или native Office. */
export async function buildMsCfBatchFixtures(outputDir:string):Promise<MsCfBatchManifest>{
 if(!outputDir.trim())throw Error('FIXTURE_INVALID: каталог вывода обязателен');await mkdir(path.dirname(path.resolve(outputDir)),{recursive:true});try{await mkdir(outputDir);}catch(error){throw Error('FIXTURE_INVALID: нужен новый, ещё не существующий каталог вывода; live source не перезаписывается',{cause:error});}
 const cells=msCfBatchCells(),groups:Record<string,string>={};let next=2;
 for(const g of MS_CF_BATCH_GROUPS){groups[g.id]=column(next)+'2:'+column(next+g.values.length-1)+'2';next+=g.values.length;}
 const make=async(reset:boolean)=>{
  const w=new ExcelJS.Workbook();w.creator='Slider Diagram QA';w.created=new Date('2026-10-15T00:00:00Z');w.modified=w.created;
  const s=w.addWorksheet('Данные');s.addRow(['Проверка',...MS_CF_BATCH_GROUPS.flatMap(g=>g.values.map((_,j)=>g.id+':'+(j+1)))]);s.addRow(['CF',...cells.map((c,i)=>reset&&i===0?2:c.value)]);s.addRow(['Нулевой контроль 1',...cells.map(()=>0)]);s.addRow(['Нулевой контроль 2',...cells.map(()=>0)]);
  for(let c=2;c<=30;c++)s.getCell(2,c).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF123456'}};
  // ExcelJS не типизирует NOTequal/NOTbetween/duplicateValues; пишем стандартный OOXML явно.
  const blocks:string[]=[];
  const compare=(id:string,op:string,values:number[],priority:number)=>blocks.push(`<conditionalFormatting sqref="${groups[id]}"><cfRule type="cellIs" priority="${priority}" dxfId="1" operator="${op}">${values.map(v=>'<formula>'+v+'</formula>').join('')}</cfRule></conditionalFormatting>`);
  compare('no-match','greaterThan',[2],10);compare('not-equal','notEqual',[5],20);compare('not-between-low','notBetween',[2,6],30);compare('not-between-high','notBetween',[2,6],40);
  for(const [id,bp,rp] of [['reverse-priority',60,50],['priority-extra-boundaries',70,80]] as const)blocks.push(`<conditionalFormatting sqref="${groups[id]}"><cfRule type="cellIs" priority="${bp}" dxfId="0" operator="lessThan"><formula>6</formula></cfRule><cfRule type="cellIs" priority="${rp}" dxfId="1" operator="greaterThan"><formula>2</formula></cfRule></conditionalFormatting>`);
  blocks.push(`<conditionalFormatting sqref="${groups['color-scale']}"><cfRule type="colorScale" priority="90"><colorScale><cfvo type="num" val="2"/><cfvo type="num" val="5"/><cfvo type="num" val="8"/><color rgb="FF0000FF"/><color rgb="FF00FF00"/><color rgb="FFFF0000"/></colorScale></cfRule></conditionalFormatting>`);
  blocks.push(`<conditionalFormatting sqref="${groups['top-one']}"><cfRule type="top10" priority="100" dxfId="1" rank="1" percent="0" bottom="0"/></conditionalFormatting>`);
  blocks.push(`<conditionalFormatting sqref="${groups.duplicates}"><cfRule type="duplicateValues" priority="110" dxfId="1"/></conditionalFormatting>`);
  const zip=(await unzipArchive(new Uint8Array(await w.xlsx.writeBuffer())));
  const sheet=strFromU8(zip['xl/worksheets/sheet1.xml']!);const insertion=sheet.includes('<pageMargins')?'<pageMargins':'</worksheet>';
  zip['xl/worksheets/sheet1.xml']=strToU8(sheet.replace(insertion,blocks.join('')+insertion));
  const styles=strFromU8(zip['xl/styles.xml']!).replace(/<dxfs\b[^>]*\/>|<dxfs\b[\s\S]*?<\/dxfs>/,'');
  const dxfs='<dxfs count="2"><dxf><fill><patternFill patternType="solid"><fgColor rgb="FF0000FF"/></patternFill></fill></dxf><dxf><fill><patternFill patternType="solid"><fgColor rgb="FFFF0000"/></patternFill></fill></dxf></dxfs>';
  const following=styles.match(/<(?:tableStyles|colors|extLst)\b/)?.[0];zip['xl/styles.xml']=strToU8(following?styles.replace(following,dxfs+following):styles.replace('</styleSheet>',dxfs+'</styleSheet>'));
  return Buffer.from((await zipArchive(zip)));
 };
 const normal=await make(false),reset=await make(true),files:Record<string,string>={};
 for(const [name,bytes] of [['cf-remaining-batch-baseline.xlsx',normal],['cf-remaining-batch-source.xlsx',normal],['cf-remaining-batch-reset-value2.xlsx',reset]] as const){await writeFile(path.join(outputDir,name),bytes);files[name]=createHash('sha256').update(bytes).digest('hex');}
 const manifest:MsCfBatchManifest={description:'29 числовых CF-классов; три ряда, два контрольных ряда содержат настоящие нули. Формул нет.',sheet:'Данные',range:'A1:AD4',base:BASE,source_route:'Закрытый XLSX; source — собственная рабочая копия baseline',files,groups,cells,refresh:{cell:'B2',values:[3,2,3],expected:[RED,BASE,RED],instruction:'Только после согласования владельцев: заменить собственные source bytes на reset-value2, выполнить native refresh/Save/reopen; вернуть baseline и повторить refresh. Генератор этого не делает.'}};
 await writeFile(path.join(outputDir,'manifest.json'),JSON.stringify(manifest,null,2)+'\n');return manifest;
}
