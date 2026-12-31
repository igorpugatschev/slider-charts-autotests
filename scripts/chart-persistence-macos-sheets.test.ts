import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {test} from 'node:test';
import {zipArchive} from '../src/ooxml/async-archive.js';
import {inspectXlsxSliderShapes,savedSheetObservation} from '../src/ooxml/xlsx-slider-inspector.js';
import {createBlankWorkbook} from '../src/presentation/blank-workbook.js';
import {factories,resolveMacPersistence,withMacPersistence} from '../src/adapters/chart-persistence-macos.js';
import {chartFactory} from '../src/adapters/chart-persistence.js';
import {PARITY_PROFILES} from '../src/config/platform-parity.js';

const model={chartType:'bar',datasets:[{values:[8]}]};

async function syntheticWorkbook(root:string,name:string,options:{count?:number;sheet?:number;value?:number;ole?:boolean}={}) {
  const count=options.count ?? 1, sheet=options.sheet ?? 1;
  const binary=Buffer.from(`\u0001Ole10Native${JSON.stringify({chartType:'bar',datasets:[{values:[options.value ?? 8]}]})}`);
  const targetName=options.ole===false?'absent.bin':'oleObject.bin';
  const rels=`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${Array.from({length:count},(_,i)=>
    `<Relationship Id="rId${i+1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/oleObject" Target="../embeddings/${targetName}"/>`).join('')}</Relationships>`;
  const sheetXml=`<worksheet><drawing><oleObjects>${Array.from({length:count},(_,i)=>
    `<oleObject progId="SliderDiagram" r:id="rId${i+1}"/>`).join('')}</oleObjects></drawing></worksheet>`;
  const archive:Record<string,Uint8Array>={
    'xl/worksheets/sheet1.xml':new TextEncoder().encode(sheetXml),
    'xl/worksheets/_rels/sheet1.xml.rels':new TextEncoder().encode(rels)
  };
  if(options.ole!==false) archive['xl/embeddings/oleObject.bin']=binary;
  if(sheet>1) {
    archive['xl/worksheets/sheet2.xml']=new TextEncoder().encode(sheetXml);
    archive['xl/worksheets/_rels/sheet2.xml.rels']=archive['xl/worksheets/_rels/sheet1.xml.rels']!;
  }
  const file=path.join(root,name);
  await writeFile(file,await zipArchive(archive));
  return file;
}

test('macOS: профиль Р-7 Таблиц сверяется с PARITY_PROFILES',()=>{
  assert.deepEqual(resolveMacPersistence(),{project:'macos-r7-presentations',host:'r7-presentations',placement:'slide',evidenceHost:'R7'});
  assert.deepEqual(resolveMacPersistence({project:'macos-r7-spreadsheets',host:'r7-spreadsheets',placement:'sheet'}),
    {project:'macos-r7-spreadsheets',host:'r7-spreadsheets',placement:'sheet',evidenceHost:'R7'});
  assert.throws(()=>resolveMacPersistence({project:'macos-excel'}),/MAC_PERSISTENCE_PROFILE_MISMATCH/);
  assert.throws(()=>resolveMacPersistence({project:'macos-r7-spreadsheets',placement:'slide'}),/MAC_PERSISTENCE_PROFILE_MISMATCH/);
  assert.throws(()=>resolveMacPersistence({project:'windows-r7-spreadsheets',host:'r7-spreadsheets',placement:'sheet'}),/MAC_PERSISTENCE_PROFILE_MISMATCH/);
});

test('macOS: фабрика только для зарегистрированных Р-7 хостов, гейт и рабочий каталог',async()=>{
  const macos=PARITY_PROFILES.filter(p=>p.platform==='macos');
  assert.deepEqual(macos.filter(chartFactory).map(p=>p.id),['macos-r7-presentations','macos-r7-spreadsheets']);
  const profile=macos.find(p=>p.id==='macos-r7-spreadsheets')!;
  const old=process.env.SLIDER_R7_MAC_ENABLED;
  try {
    delete process.env.SLIDER_R7_MAC_ENABLED;
    await assert.rejects(chartFactory(profile)!(profile,'.'),/NOT_RUN/);
    process.env.SLIDER_R7_MAC_ENABLED='true';
    await assert.rejects(chartFactory(profile)!(profile,'.'),/MAC_SCENARIO_WORKSPACE_REQUIRED/);
    assert.equal(factories.excel,undefined);
    assert.equal(factories.powerpoint,undefined);
  } finally {
    if(old===undefined) delete process.env.SLIDER_R7_MAC_ENABLED;
    else process.env.SLIDER_R7_MAC_ENABLED=old;
  }
});

test('macOS: параметры withMacPersistence не ослабляют проверки PPTX',async()=>{
  await assert.rejects(withMacPersistence('.',async()=>{}, {project:'macos-excel',host:'excel',placement:'sheet'}),
    /MAC_PERSISTENCE_PROFILE_MISMATCH/);
  const old=process.env.SLIDER_R7_MAC_ENABLED;
  try {
    delete process.env.SLIDER_R7_MAC_ENABLED;
    await assert.rejects(withMacPersistence('.',async()=>{}, {project:'macos-r7-spreadsheets',host:'r7-spreadsheets',placement:'sheet'}),
      /NOT_RUN: требуется macOS и SLIDER_R7_MAC_ENABLED=true/);
  } finally {
    if(old===undefined) delete process.env.SLIDER_R7_MAC_ENABLED;
    else process.env.SLIDER_R7_MAC_ENABLED=old;
  }
});

test('Пустая книга XLSX: один лист, корректный ZIP',async ()=>{
  const root=await mkdtemp(path.join(tmpdir(),'mac-workbook-'));
  try {
    const file=path.join(root,'empty.xlsx');
    await createBlankWorkbook(file);
    const data=await readFile(file);
    assert.equal(data.subarray(0,2).toString(),'PK');
    const {unzipArchive}=await import('../src/ooxml/async-archive.js');
    const entries=Object.keys(await unzipArchive(new Uint8Array(data)));
    assert.ok(entries.includes('xl/worksheets/sheet1.xml'));
    assert.ok(entries.includes('xl/workbook.xml'));
  } finally { await rm(root,{recursive:true,force:true}); }
});

test('Независимый oracle OLE на листе XLSX: один OLE, B2 и отказы',async()=>{
  const root=await mkdtemp(path.join(tmpdir(),'mac-xlsx-ole-'));
  try {
    const ok=await syntheticWorkbook(root,'ok.xlsx');
    const shapes=await inspectXlsxSliderShapes(ok);
    assert.equal(shapes.length,1);
    assert.equal(shapes[0]?.sheetNumber,1);
    assert.equal(shapes[0]?.storage,'ole');
    assert.deepEqual(shapes[0]?.model,model);
    assert.deepEqual(savedSheetObservation(shapes),{type:'bar',value:8,placement:'sheet'});

    const duplicate=await syntheticWorkbook(root,'duplicate.xlsx',{count:2});
    const duplicateShapes=await inspectXlsxSliderShapes(duplicate);
    assert.throws(()=>savedSheetObservation(duplicateShapes),/одна OLE-диаграмма/);
    const wrongSheet=await syntheticWorkbook(root,'sheet2.xlsx',{sheet:2});
    const wrongSheetShapes=await inspectXlsxSliderShapes(wrongSheet);
    assert.throws(()=>savedSheetObservation(wrongSheetShapes),/первом листе/);
    const missing=await syntheticWorkbook(root,'missing.xlsx',{ole:false});
    await assert.rejects(inspectXlsxSliderShapes(missing),/не найден/);
    const wrongValue=await syntheticWorkbook(root,'value.xlsx',{value:1});
    assert.equal(savedSheetObservation(await inspectXlsxSliderShapes(wrongValue)).value,1);
  } finally { await rm(root,{recursive:true,force:true}); }
});
