
import { expect,test } from "@playwright/test";
import { hostSaveMock } from "../../../../../shared-tests/shared/unit/r7/macos-application.support.js";
import { cleanupMacSession,focusMacDocumentForSave,hasOnlyInheritedConverter,hasOnlyOwnedProcess,macR7Executable,parseMacListener,parseMacProcesses,saveMacHostDocument,selectMacDocumentTarget } from "../../../../../src/r7/macos/r7-application.js";
export function register01(){

test("Mac process identity требует точный executable, сохраняет пробелы", () => {
  expect(parseMacProcesses(` 41 ${macR7Executable}\n42 ${macR7Executable} Helper\n43 /tmp/R7-Office\n44 /Applications/Other App.app/Contents/MacOS/Other App`, macR7Executable)).toEqual([41]);
  expect(parseMacProcesses(`0 ${macR7Executable}\ninvalid`, macR7Executable)).toEqual([]);
});
}

export function register02(){

test("Mac CDP допускает IPv4/IPv6 loopback одного PID", () => {
  expect(parseMacListener("p41\nn127.0.0.1:8080\np41\nn[::1]:8080\n", 8080)).toBe(41);
  expect(parseMacListener("", 8080)).toBeUndefined();
});
}

export function register03(){

for (const [name, rows] of [
  ["wildcard", "p41\nn*:8080"],
  ["другой порт", "p41\nn127.0.0.1:8081"],
  ["внешний интерфейс", "p41\nn127.0.0.1:8080"],
  ["два владельца", "p41\nn127.0.0.1:8080\np42\nn[::1]:8080"],
  ["неизвестный PID", "p0\nn127.0.0.1:8080"],
  ["PID отсутствует", "n127.0.0.1:8080"]
]) {
  test(`Mac CDP отклоняет ${name}`, () => {
    expect(() => parseMacListener(rows!, 8080)).toThrow("CDP_OWNER_UNKNOWN");
  });
}
}

export function register09(){

test("Mac ждёт только прямого x2t потомка собственного Р-7", () => {
  const root = `41 10 S ${macR7Executable}`;
  const converter = "/Applications/R7-Office.app/Contents/Resources/converter/x2t";
  expect(hasOnlyInheritedConverter(`${root}\n42 41 S ${converter}`, 41)).toBe(true);
  expect(hasOnlyInheritedConverter(`${root}\n42 99 S ${converter}`, 41)).toBe(false);
  expect(hasOnlyInheritedConverter(`${root}\n42 41 S /tmp/x2t`, 41)).toBe(false);
  expect(hasOnlyInheritedConverter(`${root}\n42 41 S ${macR7Executable}`, 41)).toBe(false);
  expect(hasOnlyInheritedConverter(`42 41 S ${converter}`, 41)).toBe(false);
  expect(hasOnlyInheritedConverter(`${root}\n42 41 Z <defunct>`, 41)).toBe(true);
  expect(hasOnlyInheritedConverter(`${root}\n42 41 R (x2t)`, 41)).toBe(true);
  expect(hasOnlyInheritedConverter(`${root}\n42 99 R (x2t)`, 41)).toBe(false);
  expect(hasOnlyInheritedConverter(`${root}\n42 41 R (other)`, 41)).toBe(false);
  expect(hasOnlyInheritedConverter(`${root}\n42 99 Z <defunct>`, 41)).toBe(false);
  expect(hasOnlyInheritedConverter(`${root}\n42 41 S <defunct>`, 41)).toBe(false);
});
}

export function register10(){

test("Mac cleanup останавливает свой процесс даже при ошибке CDP close", async () => {
  let stopped = false;
  await expect(cleanupMacSession(async () => { throw new Error("cdp-close"); }, async () => { stopped = true; })).rejects.toThrow("Не удалось полностью закрыть Р-7 Mac");
  expect(stopped).toBe(true);
});
}

export function register11(){

test("Mac cleanup сохраняет обе ошибки", async () => {
  const cdp = new Error("cdp-close"); const stop = new Error("process-stop");
  try {
    await cleanupMacSession(async () => { throw cdp; }, async () => { throw stop; });
    throw new Error("cleanup обязан завершиться ошибкой");
  } catch (error) {
    expect(error).toBeInstanceOf(AggregateError);
    expect((error as AggregateError).errors).toEqual([cdp, stop]);
  }
});
}

export function register12(){


test("Mac discovery повторяет снимок после исчезновения второго listener PID", () => {
  expect(hasOnlyOwnedProcess(`41 20 S ${macR7Executable}`, 41)).toBe(true);
  expect(hasOnlyOwnedProcess(`41 20 S ${macR7Executable}\n42 20 S /tmp/foreign`, 41)).toBe(false);
  expect(hasOnlyOwnedProcess(`42 20 S ${macR7Executable}`, 41)).toBe(false);
  expect(hasOnlyOwnedProcess(`41 20 S /tmp/foreign`, 41)).toBe(false);
  expect(hasOnlyOwnedProcess("", 41)).toBe(false);
});
}

export function register13(){


test("Mac document target требует точный XLSX title/kind и единственность", () => {
  const sheet={type:"page",url:"file:///editor?doctype=spreadsheet&title=own.xlsx",title:"own",webSocketDebuggerUrl:"ws://127.0.0.1:8080/1"};
  expect(selectMacDocumentTarget([sheet],"/tmp/own.xlsx")).toBe(sheet);
  for(const targets of [[],[sheet,sheet],[{...sheet,url:sheet.url.replace("own.xlsx","other.xlsx")}],[{...sheet,url:sheet.url.replace("spreadsheet","presentation")}],[{...sheet,webSocketDebuggerUrl:undefined}],[{...sheet,url:"broken"}]])
    expect(()=>selectMacDocumentTarget(targets,"/tmp/own.xlsx")).toThrow("MAC_SPREADSHEET_TARGET_NOT_UNIQUE");
  expect(()=>selectMacDocumentTarget([sheet],"/tmp/own.docx")).toThrow("MAC_DOCUMENT_KIND_UNSUPPORTED");
});
}

export function register14(){


test("Mac Save focus проверяет точный документ до и после bringToFront",async()=>{
  for(const [file,doctype] of [["own.pptx","presentation"],["own.xlsx","spreadsheet"]]){
    const calls:string[]=[];
    const connection={async evaluate<T>():Promise<T>{calls.push("identity");return{title:file,doctype} as T;},async call<T>(method:string):Promise<T>{calls.push(method);return{} as T;}};
    await focusMacDocumentForSave(connection,"/tmp/"+file);
    expect(calls).toEqual(["identity","Page.bringToFront","identity"]);
  }
});
}

export function register15(){
test("Mac Save focus не активирует чужой document или host kind",async()=>{
  for(const actual of [{title:"other.pptx",doctype:"presentation"},{title:"own.pptx",doctype:"spreadsheet"},{title:null,doctype:null}]){
    const calls:string[]=[];const connection={async evaluate<T>():Promise<T>{return actual as T;},async call<T>(method:string):Promise<T>{calls.push(method);return{} as T;}};
    await expect(focusMacDocumentForSave(connection,"/tmp/own.pptx")).rejects.toThrow("CDP_DOCUMENT_MISMATCH");expect(calls).toEqual([]);
  }
});
}

export function register16(){
test("Mac Save focus запрещает навигацию во время bringToFront",async()=>{
  let title="own.pptx";const calls:string[]=[];const connection={async evaluate<T>():Promise<T>{return{title,doctype:"presentation"} as T;},async call<T>(method:string):Promise<T>{calls.push(method);title="other.pptx";return{} as T;}};
  await expect(focusMacDocumentForSave(connection,"/tmp/own.pptx")).rejects.toThrow("CDP_DOCUMENT_MISMATCH");expect(calls).toEqual(["Page.bringToFront"]);
});
}

export function register17(){
test("Mac Save focus отклоняет неподдерживаемое расширение до input",async()=>{
  const connection={async evaluate<T>():Promise<T>{throw new Error("must not evaluate");},async call<T>():Promise<T>{throw new Error("must not input");}};
  await expect(focusMacDocumentForSave(connection,"/tmp/own.docx")).rejects.toThrow("KIND_UNKNOWN");
});
}

export function register18(){
test('Mac host Save выполняет trusted toolbar click точного документа',async()=>{
 const {state,connection,owned}=hostSaveMock();expect(await saveMacHostDocument(connection,'/tmp/own.pptx',owned)).toMatchObject({action:'native-host-save',expectedDocument:'own.pptx',targetSelector:'#btn-save',hit:true,keyboardExecuted:false});expect(state.clicks).toEqual([[25,30]]);expect(state.owned).toBe(2);
});
}

export function register19(){
test('Mac host Save disabled/occluded/hidden/wrong document не нажимается',async()=>{
 for(const override of [{enabled:false},{hit:false},{visible:false},{x:NaN},{title:'other.pptx'},{doctype:'spreadsheet'}]){
  const {state,connection,owned}=hostSaveMock();Object.assign(state.target,override);await expect(saveMacHostDocument(connection,'/tmp/own.pptx',owned)).rejects.toThrow();expect(state.clicks).toEqual([]);
 }
});
}

export function register20(){
test('Mac host Save при отсутствующем toolbar использует host File и точный Save',async()=>{
 const {state,connection,owned}=hostSaveMock();state.toolbar=false;expect(await saveMacHostDocument(connection,'/tmp/own.pptx',owned)).toMatchObject({targetSelector:'#fm-btn-save',action:'native-host-save'});expect(state.clicks).toEqual([[25,30],[25,30]]);expect(state.owned).toBe(3);
});
}

export function register21(){
test('Mac host Save повторяет ownership guard перед нажатием',async()=>{
 const {state,connection}=hostSaveMock();let count=0;await expect(saveMacHostDocument(connection,'/tmp/own.pptx',async()=>{if(++count===2)throw new Error('OWNER_CHANGED');})).rejects.toThrow('OWNER_CHANGED');expect(state.clicks).toEqual([]);
});
}

export function register22(){

test('Mac disabled toolbar допускает enabled host File Save без изменения flags',async()=>{
 const {state,connection,owned}=hostSaveMock();state.overrides.toolbar={enabled:false};
 expect(await saveMacHostDocument(connection,'/tmp/own.pptx',owned)).toMatchObject({toolbarUnavailableReason:'disabled',targetSelector:'#fm-btn-save',targets:[{phase:'toolbar',enabled:false},{phase:'file-tab',enabled:true},{phase:'file-save',enabled:true}]});expect(state.clicks).toHaveLength(2);expect(state.overrides.toolbar.enabled).toBe(false);
});
}

export function register23(){
test('Mac disabled toolbar и File Save отказывают с безопасной target диагностикой',async()=>{
 const {state,connection,owned}=hostSaveMock();state.overrides.toolbar={enabled:false};state.overrides['file-save']={enabled:false};
 try{await saveMacHostDocument(connection,'/tmp/own.pptx',owned);throw new Error('must fail');}catch(error){expect(error).toMatchObject({message:'MAC_HOST_SAVE_TARGET_NOT_ACTIONABLE',targets:[{phase:'toolbar',enabled:false},{phase:'file-tab',enabled:true},{phase:'file-save',enabled:false}]});expect(JSON.stringify(error)).not.toContain('own.pptx');}expect(state.clicks).toHaveLength(1);
});
}

export function register24(){
test('Mac disabled toolbar с перекрытием либо wrong identity не запускает File fallback',async()=>{
 for(const override of [{enabled:false,hit:false},{enabled:false,title:'foreign-private-document.pptx'}]){
 const {state,connection,owned}=hostSaveMock();state.overrides.toolbar=override;await expect(saveMacHostDocument(connection,'/tmp/own.pptx',owned)).rejects.toThrow();expect(state.clicks).toEqual([]);}
});
}
