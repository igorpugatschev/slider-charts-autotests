import { expect,test } from '@playwright/test';
import ts from 'typescript';
import { readScenarioSource as readFile } from "../../../../src/config/scenario-source.js";
export function register01(){

for(const mode of ['single','multi','unqualified','duration','barrier-error','press-error'] as const)test('TEXT-HEIGHT: stateful opening '+mode,async()=>{
 const source=await readFile('tests/r7-desktop/multiline-label-editor-height-release.spec.ts','utf8');
 const tree=ts.createSourceFile('height.ts',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TS);
 const declaration=tree.statements.find((node):node is ts.FunctionDeclaration=>ts.isFunctionDeclaration(node)&&node.name?.text==='openLabel');
 expect(declaration).toBeDefined();const js=ts.transpileModule(declaration!.getText(tree),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
 const calls:Record<string,unknown>[]=[],stages:string[]=[];
 const none={type:'none',count:0,main:null,input:false,action:false,menu:false,drag:false};
 const multi={type:'label',count:2,main:{dataIndex:0,datasetIndex:0},input:false,action:false,menu:true,drag:false};
 const input={...multi,count:1,input:true,action:true};
 const states=mode==='single'?[none,input,input]:[none,multi,multi,mode==='unqualified'?none:multi,multi,input,input];
 let resolvePress:(()=>void)|undefined;let pressDrained=false;class FakeCdp{async call(method:string,args:Record<string,unknown>){calls.push({method,...args});if(args.type==='mousePressed'){if(mode==='press-error')throw new Error('press failed');await new Promise<void>(resolve=>{resolvePress=resolve;});pressDrained=true;}if(args.type==='mouseReleased')resolvePress?.();}async evaluate(script:string){if(script.includes('return [...(win.__qaTextTrustedEvents'))return -1;if(script.includes('two-raf-input-barrier')){stages.push('barrier');if(mode==='barrier-error')throw new Error('barrier error');return 'two-raf-input-barrier';}if(script.includes('return up&&down'))return mode==='duration'?210:40;const state=states.shift();if(!state)throw new Error('unexpected readback');return state;}}
 const cdp=new FakeCdp(),timings=new WeakMap<object,Record<string,unknown>[]>(),session={cdp};
 const open=new Function('CdpClient','resetLabelSelectionNative','stableLabelTarget','expect','context','dispatchTimings','task29048',`${js};return openLabel;`)(FakeCdp,async()=>{stages.push('reset');},async()=>{stages.push('geometry');return{stable:true,hover:true,point:{x:100,y:200}};},expect,'',timings,false);
 if(mode==='duration')await expect(open(session)).rejects.toThrow('TEST_PRECONDITION: native click duration');else if(mode==='barrier-error'||mode==='press-error')await expect(open(session)).rejects.toThrow('TESTABILITY_GAP: native label input dispatch');else if(mode==='unqualified')await expect(open(session)).rejects.toThrow('TESTABILITY_GAP: неподтверждённый переход');else await open(session);
 const count=mode==='multi'?2:1;expect(stages.filter(x=>x==='reset')).toHaveLength(1);expect(stages.filter(x=>x==='geometry')).toHaveLength(count*2);
 expect(calls.filter(x=>x.type==='mousePressed')).toHaveLength(count);expect(calls.filter(x=>x.type==='mouseReleased')).toHaveLength(count);
 expect(calls.filter(x=>x.type==='mousePressed'||x.type==='mouseReleased').every(x=>x.clickCount===1)).toBe(true);
 for(const timing of timings.get(session)??[]){if(!timing.type)continue;expect(timing.responseDate).toBeGreaterThanOrEqual(timing.sendDate as number);expect(timing.responseMonotonic).toBeGreaterThanOrEqual(timing.sendMonotonic as number);}
 expect(stages.filter(x=>x==='barrier')).toHaveLength(count);expect(pressDrained).toBe(mode!=='press-error');expect(states).toHaveLength(mode==='unqualified'?3:mode==='duration'||mode==='barrier-error'||mode==='press-error'?6:0);
});
}

export function register02(){

test('TEXT-HEIGHT: отсутствие SDK при restart возвращает pending, а не TypeError',async()=>{
 const source=await readFile('tests/r7-desktop/multiline-label-editor-height-release.spec.ts','utf8');
 const tree=ts.createSourceFile('height.ts',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TS);
 let script='';
 function visit(node:ts.Node){
  if(ts.isFunctionDeclaration(node)&&node.name?.text==='hostModels'){
   function find(n:ts.Node){if(ts.isNoSubstitutionTemplateLiteral(n))script=n.text;ts.forEachChild(n,find);}
   find(node);
  }
  ts.forEachChild(node,visit);
 }
 visit(tree);expect(script).toContain('WordControl');
 const execute=new Function('document',`return ${script}`);
 for(const frame of [null,{contentWindow:{}},{contentWindow:{Asc:{editor:{}}}}]){
  expect(execute({querySelector:()=>frame})).toBeNull();
 }
 const model={id:'owned-model',chartType:'bar'};
 const frame={contentWindow:{Asc:{editor:{WordControl:{m_oLogicDocument:{CurPage:0,Slides:[{cSld:{spTree:[{isOleObject:()=>true,m_sData:JSON.stringify(model)}]}}]}}}}}};
 expect(execute({querySelector:()=>frame})).toEqual([model]);
 expect(source).toContain("assertDocument(session,file,1,evidence,'restartReady')");
});
}

export function register05(){

test('TEXT-HEIGHT native Enter: keyDown содержит CR, keyUp гарантирован',async()=>{
 const source=await readFile('tests/r7-desktop/multiline-label-editor-height-release.spec.ts','utf8');
 const tree=ts.createSourceFile('height.ts',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TS);
 const declaration=tree.statements.find((node):node is ts.FunctionDeclaration=>ts.isFunctionDeclaration(node)&&node.name?.text==='nativeTextEnter');
 expect(declaration).toBeDefined();const js=ts.transpileModule(declaration!.getText(tree),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
 for(const reject of [false,true]){const calls:Record<string,unknown>[]=[];class Cdp{async call(_method:string,args:Record<string,unknown>){calls.push(args);if(reject&&args.type==='keyDown')throw new Error('dispatch failed');}}
 const enter=new Function('CdpClient',`${js};return nativeTextEnter;`)(Cdp),pending=enter({cdp:new Cdp()});if(reject)await expect(pending).rejects.toThrow('dispatch failed');else await pending;
 expect(calls).toEqual([{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,nativeVirtualKeyCode:13,text:'\r',unmodifiedText:'\r'},{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,nativeVirtualKeyCode:13}]);}
});
}
