import path from 'node:path';
import {test,expect} from '@playwright/test';
import {runSubprocess} from '../../src/config/async-subprocess.js';

// Скрипты управляют окнами PowerPoint через Win32 API и вне Windows не имеют предмета проверки.
// Гейт не ослабляет проверки: на win32 оба теста выполняются полностью.
test.skip(process.platform!=='win32','требуется Windows: скрипты управляют окнами PowerPoint через Win32 API');

test('owned updater pure PowerShell controls exact snapshot и wrong version/button/owner без UI actions',async()=>{
  const controls=await runSubprocess('pwsh',['-NoProfile','-File',path.resolve('scripts/windows/owned-r7-updater.ps1'),'-RunUnitControls'],{maxOutputBytes:128*1024});
  expect(controls.code,controls.stderr).toBe(0);expect(controls.signal).toBeNull();expect(controls.truncated).toBe(false);
  const rows=JSON.parse(controls.stdout) as {name:string;status:string;expected:boolean;actual:boolean}[];
  expect(rows.length).toBeGreaterThanOrEqual(18);expect(rows.every(row=>row.status==='PASS'&&row.actual===row.expected)).toBe(true);
  expect(rows.filter(row=>row.expected).map(row=>row.name)).toEqual(['exact updater','equivalent whitespace','Console JSON transport']);
});

test('PowerPoint close observations закрывают только own frames, LastSaved повторяется, modal и подмена отклоняются',async()=>{
  const controls=await runSubprocess('pwsh',['-NoProfile','-File',path.resolve('scripts/windows/owned-powerpoint-close.ps1'),'-RunUnitControls'],{maxOutputBytes:128*1024});
  expect(controls.code,controls.stderr+'\n'+controls.stdout).toBe(0);expect(controls.signal).toBeNull();expect(controls.truncated).toBe(false);
  const rows=JSON.parse(controls.stdout) as {name:string;status:string;sent:number[];expectedSent:number[];error:string|null;expectedError:string|null}[];
  expect(rows).toHaveLength(10);expect(rows.every(row=>row.status==='PASS'&&JSON.stringify(row.sent)===JSON.stringify(row.expectedSent)&&row.error===row.expectedError)).toBe(true);
  expect(rows.find(row=>row.name==='second own LastSaved frame')?.sent).toEqual([100,200]);
  expect(rows.find(row=>row.name==='save prompt after first close')?.sent).toEqual([100]);
});
