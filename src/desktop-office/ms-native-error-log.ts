import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import path from 'node:path';
export type MsNativeError={recordId:number;timeUtc:string;values:string[];processId?:number};
const runFile=promisify(execFile);
/** Не вызывает FormatDescription: незарегистрированные message resources не мешают чтению. */
export function buildMsNativeErrorCommand(since:Date):string{
 if(!Number.isFinite(since.getTime()))throw Error('TEST_PRECONDITION: неверная дата начала наблюдения');
 const stamp=since.toISOString();
 return `[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false);$ErrorActionPreference='Stop';$query=[System.Diagnostics.Eventing.Reader.EventLogQuery]::new('Application',[System.Diagnostics.Eventing.Reader.PathType]::LogName,"*[System[Provider[@Name='Slider_AI'] and TimeCreated[@SystemTime>='${stamp}']]]");$reader=[System.Diagnostics.Eventing.Reader.EventLogReader]::new($query);$items=@();try{while($null -ne ($entry=$reader.ReadEvent())){try{$values=@($entry.Properties | ForEach-Object {[string]$_.Value});if(($values -join ' ') -match 'Ошибка в редакторе диаграмм'){$xml=[xml]$entry.ToXml();$items+=@{recordId=[long]$entry.RecordId;timeUtc=$entry.TimeCreated.ToUniversalTime().ToString('o');processId=[int]$xml.Event.System.Execution.ProcessID;values=$values}}}finally{$entry.Dispose()}}}finally{$reader.Dispose()};ConvertTo-Json -InputObject @($items) -Depth 5 -Compress`;
}
export function parseMsNativeErrors(stdout:string):MsNativeError[]{
 const parsed:unknown=JSON.parse(stdout.replace(/^\uFEFF/,'').trim()||'[]');
 if(!Array.isArray(parsed)||parsed.some(item=>!item||!Number.isSafeInteger(item.recordId)||item.recordId<1||typeof item.timeUtc!=='string'||!Number.isFinite(Date.parse(item.timeUtc))||!Array.isArray(item.values)||item.values.some((v:unknown)=>typeof v!=='string')||!item.values.join(' ').includes('Ошибка в редакторе диаграмм')||(item.processId!==undefined&&(!Number.isSafeInteger(item.processId)||item.processId<0))))throw Error('TEST_PRECONDITION: EventLog вернул неверную структуру');
 return parsed as MsNativeError[];
}
/** Только чтение; фильтрация происходит ДО вывода, без информационных/license событий. */
export async function readMsNativeErrors(since:Date):Promise<MsNativeError[]>{
 const command=buildMsNativeErrorCommand(since);
 try{const result=await runFile('powershell.exe',['-NoProfile','-NonInteractive','-Command',command],{encoding:'utf8',windowsHide:true,timeout:15000,maxBuffer:1024*1024});return parseMsNativeErrors(result.stdout);}
 catch(error){throw Error('TEST_PRECONDITION: read-only Application/Slider_AI недоступен',{cause:error});}
}
/** Карантин хранится вне каталога, который Playwright очищает при запуске. */
export function msCfQuarantinePath(guardDir:string,outputDir:string,ownedSha256:string):string{
 if(!guardDir.trim()||!/^[a-f0-9]{64}$/.test(ownedSha256))throw Error('TEST_PRECONDITION: guardDir и ownedSHA256 обязательны');
 const guard=path.resolve(guardDir),output=path.resolve(outputDir),relative=path.relative(output,guard);
 if(relative===''||(!relative.startsWith('..'+path.sep)&&relative!=='..'&&!path.isAbsolute(relative)))throw Error('TEST_PRECONDITION: guardDir должен быть вне очищаемого Playwright output');
 return path.join(guard,'ms-cf-batch-'+ownedSha256+'.native-error');
}
