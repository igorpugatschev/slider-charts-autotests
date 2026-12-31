import {expect,test} from '@playwright/test';
import {runInNewContext} from 'node:vm';
import {probeHintKeyboard} from '../../../../../src/r7/slider/hint-keyboard-probe.js';

test('hint keyboard: требует call, не использует char-only fallback',async()=>{
 await expect(probeHintKeyboard({evaluate:async()=>undefined},'=SUM','null')).rejects.toThrow('TESTABILITY_GAP');
});
test('hint keyboard: полные события и readback каждой буквы, observer удаляется',async()=>{
 const events:Record<string,unknown>[]=[],scripts:string[]=[];
 const client={call:async(_method:string,args:Record<string,unknown>)=>{events.push(args);},evaluate:async<T>(script:string):Promise<T>=>{scripts.push(script);return (script.includes('return ob.events')?[]:{}) as T;}};
 const result=await probeHintKeyboard(client,'=SUM','document.querySelector("iframe")');
 expect(events.map(e=>e.type)).toEqual(Array.from({length:4},()=>['rawKeyDown','char','keyUp']).flat());
 expect(events.filter(e=>e.type==='char').map(e=>e.text)).toEqual(['=','S','U','M']);
 expect(events.filter(e=>e.type==='rawKeyDown').map(e=>e.windowsVirtualKeyCode)).toEqual([187,83,85,77]);
 expect(result.steps).toHaveLength(4);expect(scripts).toHaveLength(6);
 for(const script of scripts.slice(1,-1)){expect(script).toContain('state.caret');expect(script).toContain('state.token');expect(script).not.toContain('removeAllRanges');expect(script).not.toContain('.focus()');}
 expect(scripts.at(-1)).toContain('removeEventListener');
});
test('hint keyboard: неуспешный readback не повторяет ввод и удаляет observer',async()=>{
 const scripts:string[]=[];let calls=0;
 const client={call:async()=>{calls++;},evaluate:async<T>(script:string):Promise<T>=>{scripts.push(script);if(script.includes('const end='))throw new Error('TESTABILITY_GAP: caret');return [] as T;}};
 await expect(probeHintKeyboard(client,'=SUM','null')).rejects.toThrow('TESTABILITY_GAP: caret');
 expect(calls).toBe(3);expect(scripts.at(-1)).toContain('removeEventListener');
});

test('hint keyboard: фактический readback допускает NAME и =NAME, сохраняя focus/text/caret guards',async()=>{
 const scripts:string[]=[];
 const client={call:async()=>undefined,evaluate:async<T>(script:string):Promise<T>=>{scripts.push(script);return [] as T;}};
 await probeHintKeyboard(client,'=S','fixture');
 const expression=scripts.filter(s=>s.includes('const end='))[1]!;
 const run=(token:string,text='=S',caret=2,focused=true)=>{
  const editor={textContent:text,innerHTML:`<span>${token}</span>`,contains:()=>true};
  const range={selectNodeContents:()=>undefined,setEnd:()=>undefined,toString:()=>text.slice(0,caret)};
  const selection={rangeCount:1,isCollapsed:true,anchorOffset:caret,anchorNode:{nodeType:3,parentElement:{textContent:token}},getRangeAt:()=>({cloneRange:()=>range})};
  const fixture={contentDocument:{activeElement:focused?editor:null,querySelector:()=>editor},contentWindow:{getSelection:()=>selection,setTimeout:(fn:()=>void)=>fn()}};
  let time=0;
  return Promise.resolve(runInNewContext(expression,{fixture,Date:{now:()=>{time+=3000;return time;}}})) as Promise<{token:string;caret:number}>;
 };
 await expect(run('S')).resolves.toMatchObject({token:'S',caret:2});
 await expect(run('=S')).resolves.toMatchObject({token:'=S',caret:2});
 await expect(run('X')).rejects.toThrow('TESTABILITY_GAP');
 await expect(run('=S','=X')).rejects.toThrow('TESTABILITY_GAP');
 await expect(run('=S','=S',1)).rejects.toThrow('TESTABILITY_GAP');
 await expect(run('=S','=S',2,false)).rejects.toThrow('TESTABILITY_GAP');
});
