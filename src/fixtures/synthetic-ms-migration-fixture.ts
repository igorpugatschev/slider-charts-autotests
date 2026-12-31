import { zipArchive, unzipArchive } from "../ooxml/async-archive.js";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { deflate } from "node:zlib";
import { promisify } from "node:util";
import ExcelJS from "exceljs";
import { strFromU8, strToU8 } from "fflate";
import { inspectSliderShapes } from "../ooxml/pptx-inspector.js";
import { createBlankPresentation } from "../presentation/blank-presentation.js";

const deflateAsync = promisify(deflate);
type FixtureCell = {value:{v:unknown}};
type FixtureModel = Record<string,unknown> & {contexts:Record<string,unknown>;datasets:Array<Record<string,unknown>>;data:{values:FixtureCell[][];rows:{offset:number;sizes:number[];init:number};columns:{offset:number;sizes:number[];init:number}}};
export const SYNTHETIC_MS_SHAPE = "SLIDERAIWATERFALLCHART!QA_SYNTHETIC";
export type SyntheticMigrationFixture = {file:string;host:"slide"|"cell";chartType:"line"|"table";widthMm:number;heightMm:number;xMm:number;yMm:number;dataHash:string;sourceHash:string;model:Record<string,unknown>;attestation:"SYNTHETIC_COMMON_JSON_NOT_MS_ORIGINAL"};
export async function createSyntheticMSMigrationFixture(file:string,chartType:"line"|"table",scale=1):Promise<SyntheticMigrationFixture>{
 let originalModel:Record<string,unknown>;
 if(chartType==="table"&&!process.env.SLIDER_TABLE_MIGRATION_PROTOTYPE){
  originalModel=JSON.parse(await readFile(new URL("../../data/common/migration/table-prototype.json",import.meta.url),"utf8")) as Record<string,unknown>;
 }else{
  const prototype=chartType==="table"?process.env.SLIDER_TABLE_MIGRATION_PROTOTYPE!:"data/common/pptx/line-editor11-capture.pptx";
  const shapes=await inspectSliderShapes(prototype),original=shapes.find(s=>s.chartType===chartType);
  if(!original)throw new Error("FIXTURE_INVALID: нет подтверждённого QA JSON prototype "+prototype);
  originalModel=original.model;
 }
 const model=structuredClone(originalModel) as FixtureModel;model.id="qa-synthetic-migration";model.dataLinks=[];model.dependencies=[];model.customPalette=[];
 if(chartType==="line"){
  model.dataLabels=["A","B","C"];model.datasets=[{...model.datasets[0],label:"QA",values:[11,22,33],colors:Array.from({length:3},()=>({type:"solid",colors:[{value:"#225588"},{value:"#225588"}]})),options:{},labelsOptions:[]}];model.diffArrows=[];model.annotations=[];model.scaleBreaks=[];
  for(const key of ["formulas","linkedDataCells","colorCells","hiddenColsNRows","sorted","datasetOptions"])delete model.contexts[key];
 }else{
  model.data={values:[["A","B","C"],["11","22","33"]].map(row=>row.map(text=>({value:{v:text,m:text,ct:{t:"s"}},customFormat:{border:{all:null,top:null,right:null,bottom:null,left:null},background:{type:"solid",colors:[{value:"#b63854"}]}}}))),rows:{offset:0,sizes:[40,40],init:2},columns:{offset:0,sizes:[120,120,120],init:3}};
 }
 const host=file.endsWith(".xlsx")?"cell":"slide",widthMm=(chartType==="table"?95.25:127)*scale,heightMm=(chartType==="table"?80*25.4/96:63.5)*scale,xMm=10,yMm=15;
 const title=escapeXml(JSON.stringify(model)),cx=Math.round(widthMm*36000),cy=Math.round(heightMm*36000),x=Math.round(xMm*36000),y=Math.round(yMm*36000);
 const image=await makePreviewPNG(chartType==="table"?360:480,chartType==="table"?80:240),archive:Record<string,Uint8Array>=host==="slide"?await blankSlide(file):await blankSheet(file);
 if(host==="slide"){
  const sp=`<p:sp><p:nvSpPr><p:cNvPr id="2" name="${SYNTHETIC_MS_SHAPE}" title="${title}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:blipFill><a:blip r:embed="rIdQaPreview"/><a:stretch><a:fillRect/></a:stretch></a:blipFill><a:ln><a:noFill/></a:ln></p:spPr></p:sp>`;
  archive["ppt/slides/slide1.xml"]=strToU8(strFromU8(archive["ppt/slides/slide1.xml"]!).replace("</p:spTree>",sp+"</p:spTree>"));
  const rel="ppt/slides/_rels/slide1.xml.rels";archive[rel]=strToU8(strFromU8(archive[rel]!).replace("</Relationships>",'<Relationship Id="rIdQaPreview" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/qa-ms-preview.png"/></Relationships>'));archive["ppt/media/qa-ms-preview.png"]=image;
 }else{
  const drawing=`<?xml version="1.0" encoding="UTF-8"?><xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><xdr:absoluteAnchor><xdr:pos x="${x}" y="${y}"/><xdr:ext cx="${cx}" cy="${cy}"/><xdr:sp><xdr:nvSpPr><xdr:cNvPr id="2" name="${SYNTHETIC_MS_SHAPE}" title="${title}"/><xdr:cNvSpPr/></xdr:nvSpPr><xdr:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:blipFill><a:blip r:embed="rIdQaPreview"/><a:stretch><a:fillRect/></a:stretch></a:blipFill><a:ln><a:noFill/></a:ln></xdr:spPr></xdr:sp><xdr:clientData/></xdr:absoluteAnchor></xdr:wsDr>`;
  archive["xl/drawings/drawing1.xml"]=strToU8(drawing);archive["xl/drawings/_rels/drawing1.xml.rels"]=strToU8(rels('<Relationship Id="rIdQaPreview" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/qa-ms-preview.png"/>'));archive["xl/media/qa-ms-preview.png"]=image;
  archive["xl/worksheets/_rels/sheet1.xml.rels"]=strToU8(rels('<Relationship Id="rIdQaDrawing" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing1.xml"/>'));
  const sheet=strFromU8(archive["xl/worksheets/sheet1.xml"]!);archive["xl/worksheets/sheet1.xml"]=strToU8(sheet.replace('</worksheet>','<drawing r:id="rIdQaDrawing"/></worksheet>'));
  archive["[Content_Types].xml"]=strToU8(strFromU8(archive["[Content_Types].xml"]!).replace('</Types>','<Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/></Types>'));
 }
 const contentTypes=strFromU8(archive["[Content_Types].xml"]!);if(!/Extension="png"/.test(contentTypes))archive["[Content_Types].xml"]=strToU8(contentTypes.replace('</Types>','<Default Extension="png" ContentType="image/png"/></Types>'));
 await writeFile(file,(await zipArchive(archive,{level:6})));const bytes=await readFile(file);validateMetadata((await unzipArchive(bytes)),host);
 return{file,host,chartType,widthMm,heightMm,xMm,yMm,dataHash:migrationDataHash(model),sourceHash:createHash("sha256").update(bytes).digest("hex"),model,attestation:"SYNTHETIC_COMMON_JSON_NOT_MS_ORIGINAL"};
}
export function migrationDataHash(model:Record<string,unknown>){const protectedData=model.chartType==="table"?{type:model.chartType,values:(model.data as {values:FixtureCell[][]}).values.map(row=>row.map(c=>c.value?.v))}:{type:model.chartType,labels:model.dataLabels,values:(model.datasets as Array<{values:unknown}>).map(d=>d.values)};return createHash("sha256").update(JSON.stringify(protectedData)).digest("hex");}
async function blankSlide(file:string){await createBlankPresentation(file);return (await unzipArchive(await readFile(file)));}
async function blankSheet(file:string){const wb=new ExcelJS.Workbook();wb.addWorksheet("Диаграмма");await wb.xlsx.writeFile(file);return (await unzipArchive(await readFile(file)));}
function rels(body:string){return`<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${body}</Relationships>`;}
function escapeXml(text:string){return text.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");}
function validateMetadata(archive:Record<string,Uint8Array>,host:string){const xml=strFromU8(archive[host==="slide"?"ppt/slides/slide1.xml":"xl/drawings/drawing1.xml"]!);if(!xml.includes(SYNTHETIC_MS_SHAPE)||!xml.includes('title="')||!xml.includes(host==="slide"?'<p:nvSpPr>':'<xdr:nvSpPr>'))throw new Error("FIXTURE_INVALID: metadata отсутствует");const rel=archive[host==="slide"?"ppt/slides/_rels/slide1.xml.rels":"xl/drawings/_rels/drawing1.xml.rels"];if(!rel||!strFromU8(rel).includes('rIdQaPreview')||!strFromU8(archive['[Content_Types].xml']!).includes('image/png'))throw new Error("FIXTURE_INVALID: image relationship/content type");}
async function makePreviewPNG(width:number,height:number){const raw=Buffer.alloc((width*4+1)*height);for(let y=0;y<height;y++){const row=y*(width*4+1);for(let x=0;x<width;x++){const i=row+1+x*4;const border=x===0||y===0||x===width-1||y===height-1||x===width/3||x===2*width/3||y===height/2;raw[i]=border?0:182;raw[i+1]=border?0:56;raw[i+2]=border?0:84;raw[i+3]=255;}}const header=Buffer.alloc(13);header.writeUInt32BE(width,0);header.writeUInt32BE(height,4);header[8]=8;header[9]=6;return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),pngChunk('IHDR',header),pngChunk('IDAT',await deflateAsync(raw)),pngChunk('IEND',Buffer.alloc(0))]);}
function pngChunk(type:string,data:Buffer){const body=Buffer.concat([Buffer.from(type),data]),result=Buffer.alloc(data.length+12);result.writeUInt32BE(data.length);body.copy(result,4);let crc=0xffffffff;for(const b of body){crc^=b;for(let n=0;n<8;n++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}result.writeUInt32BE((crc^0xffffffff)>>>0,result.length-4);return result;}


// VML хранит размеры в pt, а position сериализуется с округлением до целого pt.
export function savedVmlGeometryMatches(sheet:string,vml:string,expected:{xMm:number;yMm:number;widthMm:number;heightMm:number}):boolean{
 const ids=[...new Set([...sheet.matchAll(/<oleObject\b[^>]*shapeId="(\d+)"/g)].map(m=>m[1]))];if(ids.length!==1)return false;
 const shapes=[...vml.matchAll(/<v:shape\b([^>]*)>/g)].filter(m=>m[1]!.includes('id="_x0000_s'+ids[0]+'"'));if(shapes.length!==1)return false;
 const style=shapes[0]![1]!.match(/style="([^"]*)"/)?.[1];if(!style)return false;
 const pt=(key:string)=>{const value=style.match(new RegExp('(?:^|;)'+key+':(-?[0-9.]+)pt(?:;|$)'))?.[1];return value===undefined?NaN:Number(value);};
 const anchor=sheet.match(/<from>([\s\S]*?)<\/from>/)?.[1],rowHeight=Number(sheet.match(/<sheetFormatPr\b[^>]*defaultRowHeight="([^"]+)"/)?.[1]);if(!anchor||!Number.isFinite(rowHeight))return false;if(/<row\b[^>]*ht=/.test(sheet))throw new Error('TESTABILITY_GAP: VML anchor custom row height вне fixture scope');const number=(key:string)=>Number(anchor.match(new RegExp('<xdr:'+key+'>([0-9]+)</xdr:'+key+'>'))?.[1]);if(number('col')!==0)throw new Error('TESTABILITY_GAP: VML anchor col0 scope');const x=number('colOff')/36000,y=number('row')*rowHeight*25.4/72+number('rowOff')/36000;return Math.abs(x-expected.xMm)<.1&&Math.abs(y-expected.yMm)<.1&&Math.abs(pt('width')*25.4/72-expected.widthMm)<.1&&Math.abs(pt('height')*25.4/72-expected.heightMm)<.1;
}
