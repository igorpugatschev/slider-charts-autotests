import { mkdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { loadR7Options } from "../../../../src/config/r7-options.js";
import { CdpClient } from "../../../../src/r7/cdp/cdp-client.js";
import { SliderDiagramDriver } from "../../../../src/r7/slider/slider-diagram-driver.js";
import { type R7Session } from "../../../../src/r7/windows/r7-application.js";
import { createSyntheticMSMigrationFixture, migrationDataHash, SYNTHETIC_MS_SHAPE } from "../../../../src/fixtures/synthetic-ms-migration-fixture.js";
import { cases, open, hostShapes, assertOle, nativeConvert, nativeSave, dismissCompletedInfo, converterMetadata, beginSpreadsheetEdit, editorVisible, oleReady, diskReady, assertImageFit, assertTableCells, type ConverterProbe, captureConverterProbe, nativeFileSaveProbe } from "../../../../shared-tests/windows/r7-desktop/migration-size-release.support.js";

export function registerScenario0(): void {

for(const scenario of cases)test(`28684/28686: synthetic ${scenario.host}/${scenario.chartType} ×${scenario.scale}, native convert/geometry/restart`,async()=>{
 test.setTimeout(240000);const options=loadR7Options();test.skip(!options.enabled,'Р-7 выключен');await mkdir(options.artifactRoot,{recursive:true});const file=path.join(options.artifactRoot,`migration-size-${scenario.host}-${scenario.chartType}-${scenario.scale}-${Date.now()}.${scenario.host==='cell'?'xlsx':'pptx'}`);const fixture=await createSyntheticMSMigrationFixture(file,scenario.chartType,scenario.scale);
 const evidence:Record<string,unknown>={taskIds:[28684,28686],attestation:fixture.attestation,sourceHash:fixture.sourceHash,widthMm:fixture.widthMm,heightMm:fixture.heightMm,expectedDataHash:fixture.dataHash,status:'running',layer:'synthetic legacy metadata; native convert'};let session:R7Session|undefined;let converterProbe:ConverterProbe|undefined;
 try{
  session=await open(file,fixture);let slider=new SliderDiagramDriver(session.cdp);await slider.openSliderTab();await expect.poll(async()=>{const shapes=await hostShapes(session!,fixture.host);const source=shapes.find(s=>s.name===SYNTHETIC_MS_SHAPE&&!s.ole&&s.title);evidence.documentReadiness={shapeCount:shapes.length,oleCount:shapes.filter(s=>s.ole).length,sourcePresent:!!source};try{return shapes.length===1&&!!source&&migrationDataHash(JSON.parse(source.title!))===fixture.dataHash;}catch{return false;}},{timeout:30000,message:'TESTABILITY_GAP: host загрузил именно текущий fixture, а не прежний документ'}).toBe(true);
  const before=await hostShapes(session,fixture.host);evidence.hostBefore=before.map(s=>({name:s.name,kind:s.kind,ole:s.ole,width:s.width,height:s.height,x:s.x,y:s.y,titlePresent:!!s.title}));
  const legacy=before.find(s=>s.name===SYNTHETIC_MS_SHAPE);
  if(!legacy||legacy.ole||!legacy.shape||!legacy.title)throw new Error('FIXTURE_INVALID: host не загрузил metadata autoShape/Title');
  if(fixture.chartType==='table'){const model=JSON.parse(legacy.title) as {data:{values:Array<Array<{customFormat?:{border?:Record<string,null>}}> >}};if(!model.data.values.every(row=>row.every(cell=>['top','right','bottom','left'].every(side=>cell.customFormat?.border?.[side]===null))))throw new Error('FIXTURE_INVALID: zero-padding table требует явные null borders');}
  if(migrationDataHash(JSON.parse(legacy.title))!==fixture.dataHash)throw new Error('FIXTURE_INVALID: host Title data не соответствует OOXML');
  if(Math.abs(legacy.width-fixture.widthMm)>.1||Math.abs(legacy.height-fixture.heightMm)>.1||Math.abs(legacy.x-fixture.xMm)>.1||Math.abs(legacy.y-fixture.yMm)>.1)throw new Error('FIXTURE_INVALID: host shape dimensions/coordinates не соответствуют независимому OOXML oracle');
  evidence.fixtureHostValidated=true;converterProbe=await captureConverterProbe(session,evidence);evidence.converterBefore=await converterMetadata(session);await nativeConvert(session,evidence);
  await expect.poll(async()=>(await hostShapes(session!,fixture.host)).filter(s=>s.ole).length,{timeout:60000,message:'native converter создаёт один редактируемый OLE'}).toBe(1);
  if(fixture.chartType==='table')evidence.convertedImageFit=await assertImageFit(session,fixture,evidence,'convertedImageFit');
  const converted=await hostShapes(session,fixture.host);evidence.converted=converted.map(s=>({...s,title:undefined,model:undefined,dataHash:s.model?migrationDataHash(s.model):undefined}));expect(converted.filter(s=>s.name===SYNTHETIC_MS_SHAPE&&!s.ole)).toHaveLength(0);assertOle(converted.find(s=>s.ole)!,fixture);
  const beforeSaveMtime=(await stat(file)).mtimeMs;await dismissCompletedInfo(session,evidence);await nativeSave(session,evidence);
  if(fixture.host==='slide'){let shortcutReady=false;try{await expect.poll(()=>diskReady(file,fixture,beforeSaveMtime,evidence),{timeout:5000}).toBe(true);shortcutReady=true;}catch{/* Отдельный штатный File Save probe, без изменения dirty state. */}evidence.diskAfterShortcut=shortcutReady;if(!shortcutReady)await nativeFileSaveProbe(session,evidence);}
  await expect.poll(()=>diskReady(file,fixture,beforeSaveMtime,evidence),{timeout:30000,message:'native save: свежий disk OLE payload и независимая OOXML геометрия'}).toBe(true);
  evidence.diskPayloadValidated=true;
  await converterProbe?.finish();converterProbe=undefined;await session.close({save:false});session=undefined;session=await open(file,fixture);slider=new SliderDiagramDriver(session.cdp);await slider.openSliderTab();
  await expect.poll(async()=>{const objects=(await hostShapes(session!,fixture.host)).filter(s=>s.ole);return objects.length===1&&oleReady(objects[0]!,fixture);},{timeout:30000,message:'restart: OLE JSON и геометрия готовы'}).toBe(true);
  const restored=(await hostShapes(session,fixture.host)).find(s=>s.ole)!;assertOle(restored,fixture);evidence.restoredDataHash=migrationDataHash(restored.model!);if(fixture.chartType==='table')evidence.restoredImageFit=await assertImageFit(session,fixture,evidence,'restoredImageFit');
  if(fixture.host==='cell')await beginSpreadsheetEdit(session);else await slider.openExistingChart({allowModelMigration:true});
  await expect.poll(()=>editorVisible(session!,fixture),{timeout:30000}).toBe(true);evidence.editable=true;
  if(fixture.chartType==='table'){
   const readTable=()=>session!.cdp.evaluate<{rows:number;columns:number;cells:number;finite:boolean}>(`(()=>{const f=document.querySelector('iframe[name="frameEditor"]').contentDocument.querySelector('iframe[name="pluginFrameEditor"]'),doc=f.contentDocument,t=doc.querySelector('.table_container'),rows=[...(t?.querySelectorAll('.table_row')??[])],cells=[...(t?.querySelectorAll('.cell[data-cell]')??[])];return{rows:rows.length,columns:rows[0]?.querySelectorAll('.cell[data-cell]').length??0,cells:cells.length,finite:cells.every(c=>{const r=c.getBoundingClientRect();return r.width>0&&r.height>0&&Number.isFinite(r.width)&&Number.isFinite(r.height);})};})()`);
   await expect.poll(readTable,{timeout:30000,message:'восстановленная таблица готова к проверке'}).toEqual({rows:2,columns:3,cells:6,finite:true});evidence.tableRender=await readTable();evidence.tableCellFit=await assertTableCells(session);
  }
  await slider.saveChart();evidence.status=test.info().errors.length?'failed':'passed';
 }catch(error){evidence.status='failed';evidence.error=String(error);if(session){try{evidence.converterAfter=await converterMetadata(session); }catch(diagnostic){evidence.converterMetadataError=String(diagnostic);}try{evidence.actualHost=(await hostShapes(session,fixture.host)).map(s=>({...s,title:undefined,model:undefined,dataHash:s.model?migrationDataHash(s.model):undefined}));}catch(diagnostic){evidence.diagnosticError=String(diagnostic);}if(session.cdp instanceof CdpClient)try{const shot=await session.cdp.call<{data:string}>('Page.captureScreenshot',{format:'png'});await writeFile(file.replace(/\.(pptx|xlsx)$/,'-failure.png'),Buffer.from(shot.data,'base64'));}catch(diagnostic){evidence.screenshotError=String(diagnostic);}}throw error;}
 finally{try{await converterProbe?.finish();await writeFile(file.replace(/\.(pptx|xlsx)$/,'.json'),JSON.stringify(evidence,null,2));}finally{await session?.close({save:false});}}
});
}
