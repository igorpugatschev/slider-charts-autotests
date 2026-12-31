import {randomUUID} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {expect,test} from '@playwright/test';
import {loadR7Options} from '../../../../src/config/r7-options.js';
import {createBlankPresentation} from '../../../../src/presentation/blank-presentation.js';
import {SliderDiagramDriver} from '../../../../src/r7/slider/slider-diagram-driver.js';
import type {R7Session} from '../../../../src/r7/windows/r7-application.js';
import {open,storedFileFill} from '../../../../tests/r7-desktop/cf-four-host-support.js';
import {withResourceLifecycle} from '../../../../src/desktop-office/resource-lifecycle.js';

// Только чтение профиля: CF_RELEASE_PROFILE_RECOVERY=1,
// CF_RELEASE_EXPECTED_FILE_FILL=true|false, SLIDER_R7_RUNNER_ENABLED=true.
// Собственный blank закрывается без Save; настройка и диаграммы не изменяются.
test('Р-7 slide: независимое подтверждение неизменённого профиля CF',async()=>{
 test.setTimeout(120000);
 test.skip(process.env.CF_RELEASE_PROFILE_RECOVERY!=='1'||!loadR7Options().enabled,'Только явный recovery opt-in при свободном GUI');
 const literal=process.env.CF_RELEASE_EXPECTED_FILE_FILL;
 expect(['true','false'],'Ожидание профиля должно быть явно задано из предыдущего evidence').toContain(literal);
 const expected=literal==='true',folder=path.join(loadR7Options().artifactRoot,'cf-profile-recovery-'+randomUUID());
 await mkdir(folder,{recursive:true});const document=path.join(folder,'Проверка-профиля.pptx');await createBlankPresentation(document);
 const receipt:Record<string,unknown>={document,expected,status:'NOT_RUN',scope:'Read-only storedFileFill; no setFileFill/createChart/editorSave'};
 let session:R7Session|undefined;
 await withResourceLifecycle(async()=>{try{
  session=await open('slide',document);receipt.pid=session.pid;
  const slider=new SliderDiagramDriver(session.cdp);await slider.openSliderTab();await slider.openCreateChart();
  const actual=await storedFileFill(session);receipt.actual=actual;receipt.status=actual===expected?'PASS':'FAIL';
  expect(actual,'Профиль совпадает с независимо зафиксированным исходным флагом').toBe(expected);
 }catch(error){receipt.error=String(error);if(receipt.status==='NOT_RUN')receipt.status='TEST_PRECONDITION';throw error;}
 },[async()=>{
  try{await session?.close({save:false});receipt.closedWithoutSave=true;}
  catch(error){receipt.cleanupError=String(error);receipt.status='CLEANUP_FAIL';throw error;}
 },async()=>{await writeFile(path.join(folder,'recovery-receipt.json'),JSON.stringify(receipt,null,2));}]);
});
