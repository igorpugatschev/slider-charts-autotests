import {runInNewContext} from "node:vm";
import {expect,test} from "@playwright/test";
import {assertMacDocumentIdentity,attachMacNativeTextSelectAll,observeMacNativeSaveWrite,readMacNativeTextFocus} from "../../../../../src/r7/macos/r7-application.js";
import type {CdpClient} from "../../../../../src/r7/cdp/cdp-client.js";
import type {NativeSaveWriteDependencies,NativeSaveWriteReceipt} from "../../../../../src/r7/macos/native-save-write-barrier.js";

class FakeConnection {
  calls:Array<{method:string;params:Record<string,unknown>}>=[];
  async call<T>(method:string,params:Record<string,unknown>={}):Promise<T>{
    this.calls.push({method,params});return {method} as T;
  }
}
const doc="/owned/sample.pptx";
test("Mac capability сохраняет instance, this, generic Runtime passthrough и Promise.all",async()=>{
  const c=new FakeConnection();let reads=0;
  attachMacNativeTextSelectAll(c,{documentPath:doc,assertOwned:async()=>{},observe:()=>{},readFocus:async raw=>{reads++;await raw("Runtime.evaluate",{});return{kind:"native-input",identity:"node1",textLength:3,selectedLength:3};}});
  const result=await Promise.all([c.call<{method:string}>("Runtime.evaluate"),c.call<{method:string}>("DOM.describeNode")]);
  expect(c).toBeInstanceOf(FakeConnection);expect(result.map(r=>r.method)).toEqual(["Runtime.evaluate","DOM.describeNode"]);expect(reads).toBe(0);
  await c.call("Input.dispatchKeyEvent",{type:"keyDown",key:"a",modifiers:2});
  await c.call("Input.dispatchKeyEvent",{type:"keyUp",key:"a",modifiers:2});
  expect(c.calls.filter(x=>x.method==="Input.dispatchKeyEvent").map(x=>x.params.modifiers)).toEqual([4,4]);
  expect(c.calls.some(x=>x.method==="Page.bringToFront")).toBe(false);
  expect(()=>attachMacNativeTextSelectAll(c,{documentPath:doc,assertOwned:async()=>{},observe:()=>{}})).toThrow("ALREADY_SCOPED");
});
test("Mac capability отклоняет wrong owner до reader и native dispatch",async()=>{
  const c=new FakeConnection();let reads=0;
  attachMacNativeTextSelectAll(c,{documentPath:doc,assertOwned:async()=>{throw new Error("OWNER_CHANGED");},observe:()=>{},readFocus:async()=>{reads++;throw new Error("unexpected");}});
  await expect(c.call("Input.dispatchKeyEvent",{type:"keyDown",key:"a",modifiers:2})).rejects.toThrow("OWNER_CHANGED");
  expect(reads).toBe(0);expect(c.calls).toEqual([]);
});
test("Mac capability отклоняет замену focused input после dispatch",async()=>{
  const c=new FakeConnection();let n=0;
  attachMacNativeTextSelectAll(c,{documentPath:doc,assertOwned:async()=>{},observe:()=>{},readFocus:async()=>({kind:"contenteditable",identity:String(++n),textLength:3,selectedLength:3})});
  await expect(c.call("Input.dispatchKeyEvent",{type:"keyDown",key:"a",modifiers:2})).rejects.toThrow("FOCUS_CHANGED");
});
test("Read-only focus reader проверяет document и освобождает node при несовпадении",async()=>{
  const calls:string[]=[];
  const raw=(async(method:string,params:Record<string,unknown>)=>{
    calls.push(method);
    if(method==="Runtime.evaluate"){
      expect(params.expression).toContain("MAC_NATIVE_TEXT_DOCUMENT_MISMATCH");
      expect(params.expression).toContain("pluginFrameEditor");
      return {result:{objectId:"node"}};
    }
    if(method==="DOM.describeNode")return{node:{backendNodeId:42}};
    if(method==="Runtime.callFunctionOn"){
      expect(params.functionDeclaration).toContain("c.active!==this");
      expect(params.functionDeclaration).toContain("SELECTION_OUTSIDE_INPUT");
      return{result:{},exceptionDetails:{}};
    }
    return{};
  }) as CdpClient["call"];
  await expect(readMacNativeTextFocus(raw,doc)).rejects.toThrow("FOCUS_READ_FAILED");
  expect(calls.at(-1)).toBe("Runtime.releaseObject");
});
function saveDeps(modified:unknown,changeAt=20500){
  let now=0,actions=0,reads=0;
  const deps:NativeSaveWriteDependencies={assertOwner:async()=>{},readModified:async()=>modified,readMetadata:async()=>{reads++;return{canonicalPath:doc,isFile:true,isSymlink:false,mtimeNs:now>=changeAt?2n:1n,size:10n};},action:async()=>{actions++;},now:()=>now,sleep:async ms=>{now+=ms;}};
  return{deps,state:()=>({now,actions,reads})};
}
for(const modified of [false,null])test(`Mac Save modified=${modified}: action сохранён, polling отсутствует`,async()=>{
  const s=saveDeps(modified);const receipts:NativeSaveWriteReceipt[]=[];
  await observeMacNativeSaveWrite({documentPath:doc,artifactRoot:"/owned"},s.deps,async r=>{receipts.push(r);});
  expect(s.state()).toEqual({now:0,actions:1,reads:1});expect(receipts[0]?.status).toBe(modified===false?"NOT_APPLICABLE":"UNKNOWN");
});
test("Mac Save modified=true ждёт реальную запись 20.5s, action ровно один",async()=>{
  const s=saveDeps(true);let receipt:NativeSaveWriteReceipt|undefined;
  await observeMacNativeSaveWrite({documentPath:doc,artifactRoot:"/owned"},s.deps,async r=>{receipt=r;});
  expect(s.state().now).toBe(20500);expect(s.state().actions).toBe(1);expect(receipt?.status).toBe("WRITE_OBSERVED");
});
test("Mac Save timeout сохраняет receipt до ошибки и не повторяет action",async()=>{
  const s=saveDeps(true,Infinity);let receipt:NativeSaveWriteReceipt|undefined;
  await expect(observeMacNativeSaveWrite({documentPath:doc,artifactRoot:"/owned"},s.deps,async r=>{receipt=r;})).rejects.toThrow("TIMED_OUT");
  expect(receipt?.status).toBe("TIMED_OUT");expect(s.state().now).toBe(60000);expect(s.state().actions).toBe(1);
});
test("Mac Save не подавляет disabled native UI ошибку даже modified=false",async()=>{
  const s=saveDeps(false);const error=new Error("DISABLED_SAVE");s.deps.action=async()=>{throw error;};let written=false;
  await expect(observeMacNativeSaveWrite({documentPath:doc,artifactRoot:"/owned"},s.deps,async()=>{written=true;})).rejects.toBe(error);expect(written).toBe(false);
});

function nativeDomReader(options:{wrongTitle?:boolean;outside?:boolean;replace?:boolean;foreignTop?:boolean;inaccessibleTop?:boolean}={}){
  const rect=()=>({width:10,height:10,top:10});
  const style=()=>({display:"block",visibility:"visible",opacity:"1"});
  const doc:Record<string,unknown>={defaultView:{getComputedStyle:style},hasFocus:()=>true};
  const input:Record<string,unknown>={tagName:"DIV",isContentEditable:true,textContent:"abc",getBoundingClientRect:rect,ownerDocument:doc};
  input.contains=(node:unknown)=>node===input;
  const box={getBoundingClientRect:rect,ownerDocument:doc,contains:(node:unknown)=>node===input};
  const range={startContainer:options.outside?{}:input,endContainer:input,toString:()=>"abc"};
  doc.defaultView={getComputedStyle:style,getSelection:()=>({rangeCount:1,getRangeAt:()=>range,anchorNode:input,focusNode:input})};
  doc.querySelector=(selector:string)=>selector==="#luckysheet-input-box"?box:input;doc.activeElement=input;
  const win={luckysheet:{getRange:()=>[{row:[0,0],column:[1,1]}],getSheet:()=>({index:0})}};
  const frame={src:"file:///plugin",contentDocument:doc,contentWindow:win,getBoundingClientRect:rect,ownerDocument:doc};
  const host={querySelectorAll:()=>[frame],activeElement:frame};
  const outer={src:"file:///host",contentDocument:host,getBoundingClientRect:rect,ownerDocument:doc};
  const top={querySelectorAll:()=>[outer],activeElement:outer};
  const topWindow={document:top,location:{href:`file:///editor?doctype=presentation&title=${options.wrongTitle?"foreign.pptx":"sample.pptx"}`}};
  const context={URL,window:{top:topWindow},location:topWindow.location,document:top,active:input};
  const pluginContext={URL,window:{top:topWindow},location:{href:"file:///plugin/editor.html"},document:doc,active:input};
  (doc.defaultView as Record<string,unknown>).top=topWindow;
  const methods:string[]=[];
  const raw=(async(method:string,params:Record<string,unknown>)=>{
    methods.push(method);
    try{
      if(method==="Runtime.evaluate")return {result:{objectId:runInNewContext(String(params.expression),context)?"node":undefined}};
      if(method==="DOM.describeNode")return {node:{backendNodeId:41}};
      if(method==="Runtime.callFunctionOn"){
        if(options.replace)doc.activeElement={...input};
        if(options.foreignTop)(doc.defaultView as Record<string,unknown>).top={document:top,location:{href:"file:///editor?doctype=presentation&title=foreign.pptx"}};
        if(options.inaccessibleTop)Object.defineProperty(doc.defaultView,"top",{get(){throw new Error("SecurityError");}});
        return{result:{value:runInNewContext(`(${params.functionDeclaration}).call(active)`,pluginContext)}};
      }
      return{};
    }catch{return{result:{},exceptionDetails:{}};}
  }) as CdpClient["call"];
  return{raw,methods};
}
test("Фактический reader: top evaluate и plugin-realm node function сохраняют exact document и backend identity",async()=>{
  const r=nativeDomReader();const actual=await readMacNativeTextFocus(r.raw,doc);
  expect(actual.kind).toBe("contenteditable");expect(actual.textLength).toBe(3);expect(actual.selectedLength).toBe(3);expect(actual.identity).toContain("41");expect(actual.identity).toContain("sample.pptx");expect(actual.identity).not.toContain("editor.html");
  expect(r.methods.at(-1)).toBe("Runtime.releaseObject");
});
for(const [name,options] of [["wrong document",{wrongTitle:true}],["foreign range",{outside:true}],["replaced input",{replace:true}],["foreign owner top",{foreignTop:true}],["cross-origin inaccessible top",{inaccessibleTop:true}]] as const)test(`Фактический reader failclosed: ${name}`,async()=>{
  const r=nativeDomReader(options);await expect(readMacNativeTextFocus(r.raw,doc)).rejects.toThrow("FOCUS_READ_FAILED");
});

for(const timing of ["before-action","during-poll"] as const)test(`Mac Save actual document guard refuse ${timing}, без focus mutation`,async()=>{
  const s=saveDeps(true);let calls=0,written=false;
  const connection={evaluate:async<T>()=>({title:timing==="before-action"||calls>1?"foreign.pptx":"sample.pptx",doctype:"presentation"}) as T};
  s.deps.assertOwner=()=>assertMacDocumentIdentity(connection,doc);
  s.deps.action=async()=>{calls++;};
  const sleep=s.deps.sleep;s.deps.sleep=async ms=>{await sleep(ms);calls++;};
  await expect(observeMacNativeSaveWrite({documentPath:doc,artifactRoot:"/owned"},s.deps,async()=>{written=true;})).rejects.toThrow("CDP_DOCUMENT_MISMATCH");
  expect(calls).toBe(timing==="before-action"?0:2);expect(written).toBe(false);
});
test("Actual document guard требует exact title и doctype без bring-to-front",async()=>{
  let expression="";const c={evaluate:async<T>(input:string)=>{expression=input;return{title:"sample.pptx",doctype:"spreadsheet"} as T;}};
  await expect(assertMacDocumentIdentity(c,doc)).rejects.toThrow("CDP_DOCUMENT_MISMATCH");expect(expression).toContain("window.top.location.href");
});
