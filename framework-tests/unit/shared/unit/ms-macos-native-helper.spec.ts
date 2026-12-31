import {test, expect} from "@playwright/test";
import {officePythonHelper} from "../../../../src/scenarios/ms-macos-python-helper.js";
for(const [host,pid] of [["Safari",1],["Excel",0],["Excel",true]] as const) {
  test(`владелец ${host}/${pid} отклонён до frameworks`, async () => {
    expect(await officePythonHelper({action:"validate-owner",host,pid,path:"/tmp/test.xlsx"})).toEqual({ok:false,error:"OFFICE_OWNER_INVALID"});
  });
}
test("глобальный ввод требует явного разрешения",async()=>{
  expect(await officePythonHelper({action:"selection-approval-guard"})).toEqual({ok:false,error:"GLOBAL_INPUT_REQUIRES_EXPLICIT_APPROVAL"});
});
for(const [name,shapes] of [["картинка",[{metadata_present:false}]],["пусто",[]],["дубликаты",[{},{}]]] as const) {
 test(name,async()=>{expect(await officePythonHelper({action:"column",receipt:{shapes},expected:[136,178,76]})).toEqual({ok:false,error:"SLIDER_METADATA_MISSING"});});
}
function shape(value:number){return {name:"owned",metadata_present:true,model:{id:"test",datasets:[{values:[value]},{values:[178]},{values:[76]}]}};}
test("старое значение не принимается",async()=>{const r=await officePythonHelper({action:"column",receipt:{shapes:[shape(87)]},expected:[136,178,76]});expect(r.ok).toBe(false);expect(r.error).toContain("COLUMN_MISMATCH");});
test("независимая сумма 390",async()=>{const r=await officePythonHelper({action:"column",receipt:{shapes:[shape(136)]},expected:[136,178,76]});expect(r.ok).toBe(true);expect(r.result).toMatchObject({first_column:[136,178,76],total:390});});

for (const action of ["native-observe", "native-restore-editor", "native-read-value", "native-focus-editor", "native-addin-control"]) {
  test(`${action}: без native opt-in действие отклонено`, async () => {
    expect(await officePythonHelper({action,host:"Excel",pid:700,path:"/tmp/owned.xlsx"})).toEqual({ok:false,error:"OFFICE_NATIVE_OPT_IN_REQUIRED"});
  });
  test(`${action}: неверный владелец отклонён до frameworks`, async () => {
    expect(await officePythonHelper({action,allowNative:true,globalInput:true,host:"Safari",pid:1,path:"/tmp/owned.xlsx"})).toEqual({ok:false,error:"OFFICE_OWNER_INVALID"});
  });
}

import { runJsonHelper } from "../../../../src/scenarios/ms-macos-python-helper.js";
import { fileURLToPath } from "node:url";
test("после Cmd+A обычный Enter сбрасывает унаследованный Command", async () => {
 const helperRoot=fileURLToPath(new URL("../../../../scripts/macos/office",import.meta.url));
 const code=`import sys,json,types
sys.path.insert(0,sys.argv[1])
from native_office import NativeOffice
class Ax:
 def __init__(self): self.flags={};self.sent=[];self.next=0
 def CGEventCreateKeyboardEvent(self,*args):
  self.next+=1;self.flags[self.next]=1<<20;return self.next
 def CGEventSetFlags(self,e,f):self.flags[e]=f
 def CGEventPostToPid(self,pid,e):self.sent.append(self.flags[e])
a=NativeOffice.__new__(NativeOffice);a.ax=Ax();a.cf=types.SimpleNamespace(CFRelease=lambda e:None)
a.pid=1;a.global_input=False;a._bind=lambda *args:None;a.guard_document=lambda *args:None;a.guard_process=lambda:None
a._keyboard(0,command=True);a._keyboard(36)
print(json.dumps({'ok':True,'result':a.ax.sent}))`;
 expect(await runJsonHelper(process.env.SLIDER_PYTHON??"python3",["-B","-c",code,helperRoot],{})).toEqual({ok:true,result:[1<<20,1<<20,0,0]});
});

import { mkdtemp, writeFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { zipSync, strToU8 } from "fflate";
import { readMacPowerPointModels } from "../../../../src/ooxml/mac-powerpoint-tags.js";
for (const variant of ["linked", "orphan", "external", "escape", "duplicate"] as const) {
 test(`Mac PPTX tags: ${variant}`, async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "mac-pptx-tags-"));
  try {
   const model = {id:"owned-model",datasets:[{values:[123]},{values:[178]},{values:[76]}]};
   const tag = `<p:tag name="SLIDER_CHART_DATA" val="${JSON.stringify(model).replaceAll('"', '&quot;')}"/>`;
   const tags = `<p:tagLst>${tag}${variant === "duplicate" ? tag : ""}</p:tagLst>`;
   const picture = '<p:pic><p:cNvPr name="SLIDERAIWATERFALLCHART!5"/><p:tags r:id="rId1"/></p:pic>';
   const target = variant === "escape" ? "../../outside.xml" : "../tags/tag1.xml";
   const rel = `<Relationships><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/tags" Target="${target}"${variant === "external" ? ' TargetMode="External"' : ""}/></Relationships>`;
   const document = path.join(root, "owned.pptx");
   await writeFile(document, zipSync({
    "ppt/slides/slide1.xml":strToU8(`<p:sld>${variant === "orphan" ? "" : picture}</p:sld>`),
    "ppt/slides/_rels/slide1.xml.rels":strToU8(rel),
    "ppt/tags/tag1.xml":strToU8(tags)
   }));
   if (variant === "linked") expect(await readMacPowerPointModels(document)).toEqual([model]);
   else if (variant === "orphan") expect(await readMacPowerPointModels(document)).toEqual([]);
   else await expect(readMacPowerPointModels(document)).rejects.toThrow(/MAC_PPTX_/);
  } finally {await rm(root, {recursive:true,force:true});}
 });
}

for (const action of ["native-focus-value", "native-select-value", "native-preview-click", "native-addin-control"]) {
 test(`${action}: новый ввод отклонён без разрешения`, async () => {
  expect(await officePythonHelper({action,host:"PowerPoint",pid:1,path:"/tmp/owned.pptx"}))
   .toEqual({ok:false,error:"OFFICE_NATIVE_OPT_IN_REQUIRED"});
 });
 test(`${action}: глобальная очередь требует явного разрешения`, async () => {
  expect(await officePythonHelper({action,allowNative:true,host:"PowerPoint",pid:1,path:"/tmp/owned.pptx"}))
   .toEqual({ok:false,error:"GLOBAL_INPUT_REQUIRES_EXPLICIT_APPROVAL"});
 });
}

import {inspectMacOfficeDocument, editAndSaveMacOffice} from "../../../../src/scenarios/ms-macos-live.js";
test("Excel: рамка локальной связи не считается отдельной Slider-моделью", async () => {
 const root=await mkdtemp(path.join(os.tmpdir(),"mac-xlsx-models-"));
 try {
  const model={id:"owned",datasets:[{values:[136]}]};
  const title=JSON.stringify(model).replaceAll('"','&quot;');
  const file=path.join(root,"owned.xlsx");
  await writeFile(file,zipSync({"xl/drawings/drawing1.xml":strToU8(`<drawing xmlns:xdr="urn:xdr"><anchor><xdr:cNvPr name="SLIDERAIWATERFALLCHART!1" title="${title}" descr="model"/><xdr:cNvPr name="__slider_charts_linked_range_shape__1"/></anchor></drawing>`)}));
  expect(await inspectMacOfficeDocument("Excel",file)).toEqual([model]);
 } finally {await rm(root,{recursive:true,force:true});}
});

test("запуск надстройки: неподдержанный AXPress заменяется точным наблюдённым элементом", async () => {
 const helperRoot=fileURLToPath(new URL("../../../../scripts/macos/office",import.meta.url));
 const code=`import sys,json
sys.path.insert(0,sys.argv[1])
from native_office import NativeOffice
a=NativeOffice.__new__(NativeOffice);a.app=1
a.press=lambda *args:(_ for _ in ()).throw(RuntimeError('AX_PRESS:-25200'))
a.find=lambda *args:2
a.attr=lambda *args:3
a.geometry=lambda e:[100,200,80,60] if e==2 else [0,100,1000,800]
sent=[];a.click_window=lambda x,y:sent.append([x,y])
a.launch_addin_entry()
print(json.dumps({'ok':True,'result':sent}))`;
 expect(await runJsonHelper(process.env.SLIDER_PYTHON??"python3",["-B","-c",code,helperRoot],{}))
   .toEqual({ok:true,result:[[0.14,0.1625]]});
});
for(const variant of ["uncertain","outside"] as const)test(`запуск надстройки: ${variant} не разрешает резервный ввод`,async()=>{
 const helperRoot=fileURLToPath(new URL("../../../../scripts/macos/office",import.meta.url));
 const code=`import sys,json
sys.path.insert(0,sys.argv[1])
from native_office import NativeOffice
a=NativeOffice.__new__(NativeOffice);a.app=1
a.press=lambda *args:(_ for _ in ()).throw(RuntimeError('${variant==="uncertain"?"AX_PRESS:-25205":"AX_PRESS:-25200"}'))
a.find=lambda *args:2
a.attr=lambda *args:3
a.geometry=lambda e:[1100,200,80,60] if e==2 else [0,100,1000,800]
sent=[];a.click_window=lambda *args:sent.append(args)
try:a.launch_addin_entry()
except RuntimeError as error:print(json.dumps({'ok':True,'result':{'error':str(error),'sent':sent}}))`;
 expect(await runJsonHelper(process.env.SLIDER_PYTHON??"python3",["-B","-c",code,helperRoot],{}))
  .toEqual({ok:true,result:{error:variant==="uncertain"?"AX_PRESS:-25205":"OFFICE_ADDIN_ENTRY_NOT_VISIBLE",sent:[]}});
});
test("Excel: Slider-рисунок без модели не скрывается фильтром рамок", async () => {
 const root=await mkdtemp(path.join(os.tmpdir(),"mac-xlsx-invalid-"));
 try {
  const file=path.join(root,"owned.xlsx");
  await writeFile(file,zipSync({"xl/drawings/drawing1.xml":strToU8('<drawing xmlns:xdr="urn:xdr"><anchor><xdr:cNvPr name="SLIDERAIWATERFALLCHART!1"/></anchor></drawing>')}));
  await expect(inspectMacOfficeDocument("Excel",file)).rejects.toThrow("SLIDER_METADATA_MISSING");
 } finally {await rm(root,{recursive:true,force:true});}
});
test("live сценарий не начинает GUI без явного разрешения",async()=>{
 await expect(editAndSaveMacOffice({host:"Excel",pid:1,document:"/tmp/owned.xlsx",evidenceRoot:"/tmp/owned-evidence",value:1,allowNative:false,allowGlobalInput:false})).rejects.toThrow("OPT_IN_REQUIRED");
});

import {handleKnownEditorDialog, EDITOR_ALREADY_OPEN} from "../../../../src/scenarios/ms-macos-known-dialog.js";
test("известный диалог закрывается только Cancel с повторной проверкой процесса",async()=>{
 const calls:string[]=[];let observed=0;
 const result=await handleKnownEditorDialog(async request=>{
  calls.push(String(request.action));
  if(request.action==='native-dialog-cancel')return{ok:true,result:{sent:true}};
  return{ok:true,result:observed++===0?{state:'candidate',title:'Slider Diagram',message:EDITOR_ALREADY_OPEN,buttons:['Yes','Cancel'],scriptPid:123}: {state:'absent'}};
 },{host:'PowerPoint',pid:1,path:'/tmp/owned.pptx',serverPid:2,serverSha256:'a'.repeat(64)});
 expect(result.status).toBe('CANCELLED');expect(calls).toEqual(['native-dialog-snapshot','native-dialog-cancel','native-dialog-snapshot']);
});
for(const variant of ['foreign-text','unknown-buttons','ambiguous'] as const){
 test(`неизвестное предупреждение ${variant} не закрывается`,async()=>{
  const calls:string[]=[];
  const result=await handleKnownEditorDialog(async request=>{
   calls.push(String(request.action));
   return{ok:true,result:variant==='ambiguous'?{state:'ambiguous'}:{state:'candidate',title:'Slider Diagram',message:variant==='foreign-text'?'Другое сообщение':EDITOR_ALREADY_OPEN,buttons:variant==='unknown-buttons'?['Yes','No']:['Yes','Cancel'],scriptPid:123}};
  },{host:'PowerPoint',pid:1,path:'/tmp/owned.pptx',serverPid:2,serverSha256:'a'.repeat(64)});
  expect(result.status).toBe('UNHANDLED');expect(calls).toEqual(['native-dialog-snapshot']);
 });
}

import {replaceMacTestSourceB2} from "../../../../src/scenarios/ms-macos-links.js";
import {unzipArchive} from "../../../../src/ooxml/async-archive.js";
import {readFile} from "node:fs/promises";
import {strFromU8} from "fflate";
for(const wrong of [false,true])test(`источник B2: ${wrong?'неверная база не меняет файл':'меняется только ожидаемая ячейка'}`,async()=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'mac-link-source-'));
 try{
  const file=path.join(root,'source.xlsx');
  const bytes=zipSync({'xl/worksheets/sheet1.xml':strToU8('<worksheet><c r="B2"><v>10</v></c><c r="C2"><v>20</v></c></worksheet>'),'kept.xml':strToU8('unchanged')});
  await writeFile(file,bytes);
  if(wrong){await expect(replaceMacTestSourceB2(file,99,12)).rejects.toThrow('SOURCE_VALUE_MISMATCH');expect(await readFile(file)).toEqual(Buffer.from(bytes));}
  else {await replaceMacTestSourceB2(file,10,12);const zip=await unzipArchive(await readFile(file));expect(strFromU8(zip['xl/worksheets/sheet1.xml']!)).toBe('<worksheet><c r="B2"><v>12</v></c><c r="C2"><v>20</v></c></worksheet>');expect(strFromU8(zip['kept.xml']!)).toBe('unchanged');}
 }finally{await rm(root,{recursive:true,force:true});}
});

import {waitForMacEditorValue} from "../../../../src/scenarios/ms-macos-live.js";
test("ввод ждёт фактических данных редактора, а не только размера окна",async()=>{
 let calls=0;
 await waitForMacEditorValue(async()=>++calls<3?'':'136','136',{timeoutMs:1000,intervalMs:1});
 expect(calls).toBe(3);
});
test("пустое поле не считается готовой моделью",async()=>{
 await expect(waitForMacEditorValue(async()=>'', '136',{timeoutMs:5,intervalMs:1})).rejects.toThrow('EDITOR_VALUE_NOT_READY');
});

import {ensureMacOfficeAddin} from "../../../../src/scenarios/ms-macos-addin-startup.js";
const startupOwner={host:"Excel" as const,pid:123,document:"/tmp/owned.xlsx",allowNative:true,allowGlobalInput:true};
function startupObservation(ready:boolean, ribbon=false) {
 return {ok:true,result:{elements:[
  ...(ribbon?[{role:"AXRadioButton",title:"Слайдер диаграммы"}]:[]),
  ...(ready?[{role:"AXButton",title:"Создать диаграмму"},{role:"AXButton",title:"Ссылки на данные"}]:[])
 ]}};
}
test("готовая надстройка не запускается повторно",async()=>{
 const calls:string[]=[];
 const result=await ensureMacOfficeAddin(startupOwner,async r=>{
  calls.push(String(r.control??r.action));return startupObservation(true,true);
 });
 expect(result).toMatchObject({status:"UI_READY",route:"already-loaded"});
  expect(calls).toEqual(["native-observe"]);
});
test("видимая команда Надстройки не сворачивает вкладку Главная повторным нажатием",async()=>{
 const calls:string[]=[];let launched=false;
 await ensureMacOfficeAddin(startupOwner,async r=>{
  calls.push(String(r.control??r.action));
  if(r.control==="entry")launched=true;
  if(r.action!=="native-observe")return {ok:true,result:true};
  return launched?startupObservation(true,true):
   {ok:true,result:{elements:[{role:"AXButton",title:"Надстройки"}]}};
 });
 expect(calls).not.toContain("home");
});
test("после установки: открыть список, запустить надстройку и проверить команды",async()=>{
 const calls:string[]=[];let launched=false;let selected=false;
 const result=await ensureMacOfficeAddin(startupOwner,async r=>{
  calls.push(String(r.control??r.action));
  if(r.control==="entry")launched=true;
  if(r.control==="ribbon")selected=true;
  return r.action==="native-observe"?startupObservation(selected,launched):{ok:true,result:true};
 },{timeoutMs:20,intervalMs:1});
 expect(result).toMatchObject({status:"UI_READY",route:"addin-entry"});
 expect(calls).toEqual(["native-observe","home","addins","native-observe","entry","native-observe","ribbon","native-observe"]);
});
test("отсутствующие команды не дают успешный startup",async()=>{
 await expect(ensureMacOfficeAddin(startupOwner,async r=>r.action==="native-observe"?
  startupObservation(false):{ok:true,result:true},{timeoutMs:5,intervalMs:1})).rejects.toThrow("OFFICE_ADDIN_READINESS_TIMEOUT");
});
test("startup без разрешения не обращается к GUI",async()=>{
 let calls=0;
 await expect(ensureMacOfficeAddin({...startupOwner,allowGlobalInput:false},async()=>{
  calls++;return startupObservation(true);
 })).rejects.toThrow("OFFICE_NATIVE_OPT_IN_REQUIRED");
  expect(calls).toBe(0);
});
test("строковое opt-in не разрешает GUI",async()=>{
 let calls=0;
 await expect(ensureMacOfficeAddin({...startupOwner,allowNative:"true" as unknown as boolean},async()=>{
  calls++;return startupObservation(true);
 })).rejects.toThrow("OFFICE_NATIVE_OPT_IN_REQUIRED");
 expect(calls).toBe(0);
});
