import {expect,test} from '@playwright/test';
import {buildMsNativeErrorCommand,parseMsNativeErrors} from '../../../../src/desktop-office/ms-native-error-log.js';
test('EventLog query filters provider/time before output and avoids message resource rendering',()=>{
 const command=buildMsNativeErrorCommand(new Date('2026-10-20T06:17:00Z'));
 expect(command).toContain('EventLogQuery');expect(command).toContain('EventLogReader');expect(command).toContain("Provider[@Name='Slider_AI']");expect(command).toContain("2026-10-20T06:17:00.000Z");
 expect(command).not.toMatch(/Get-WinEvent|FormatDescription/);expect(command.indexOf("-match 'Ошибка в редакторе диаграмм'")).toBeLessThan(command.indexOf('$entry.ToXml()'));expect(command).toContain('$xml.Event.System.Execution.ProcessID');expect(command).toContain('$entry.Dispose()');expect(command).toContain('$reader.Dispose()');
});
test('native reader accepts only normalized error properties, retaining event identity/PID',()=>{
 const event={recordId:14985,timeUtc:'2026-10-20T06:17:58.0000000Z',processId:29512,values:['Ошибка в редакторе диаграмм','TypeError: Cannot read properties of undefined (reading getContext)']};
 expect(parseMsNativeErrors('\uFEFF'+JSON.stringify([event]))).toEqual([event]);expect(parseMsNativeErrors('[]')).toEqual([]);expect(parseMsNativeErrors('')).toEqual([]);
});
test('native reader rejects malformed/error/unfiltered payload instead of silent PASS',()=>{
 for(const raw of ['<Event><System><EventRecordID>14985</EventRecordID></System></Event>','resource type not found','{}','[{}]',JSON.stringify([{recordId:1,timeUtc:'2026-10-20T06:17:58Z',values:['license activation']}])])expect(()=>parseMsNativeErrors(raw)).toThrow();
 expect(()=>buildMsNativeErrorCommand(new Date('invalid'))).toThrow('TEST_PRECONDITION');
});
