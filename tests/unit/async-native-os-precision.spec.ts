import {test,expect} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import {runSubprocess} from '../../src/config/async-subprocess.js';
test('project OS helper сохраняет microseconds JSON DateTime и ISO строки',async()=>{
 test.skip(process.platform!=='win32','Реальный Windows PowerShell adapter проверяется на Windows');
 const file=fileURLToPath(new URL('../../scripts/windows/owned-identity.ps1',import.meta.url));
 const command=`. '${file.replaceAll("'","''")}'\n$iso='2026-10-29T01:02:03.1234560Z';$json=('{"startedAt":"'+$iso+'"}'|ConvertFrom-Json -AsHashtable); @{fromJson=(Convert-OwnedTimestamp $json.startedAt).ToString('o'); fromString=(Convert-OwnedTimestamp $iso).ToString('o')}|ConvertTo-Json -Compress`;
 const result=await runSubprocess('pwsh',['-NoProfile','-Command',command]);expect(result.code).toBe(0);expect(JSON.parse(result.stdout)).toEqual({fromJson:'2026-10-29T01:02:03.1234560Z',fromString:'2026-10-29T01:02:03.1234560Z'});
});
