import {test,expect} from "@playwright/test";
import {macSelectionModifiers,readAppleSelectionPlatform,withMacSelectionModifiers,type AppleSelectionPlatform} from "../../../../../src/r7/macos/selection-modifiers.js";
class FakeCdp {
  calls:Array<{x:number;y:number;modifiers:number;receiver:unknown}>=[];
  platform:unknown="MacIntel";
  reads:string[]=[];
  async evaluate<T>(expression:string):Promise<T>{this.reads.push(expression);return this.platform as T;}
  async dispatchMouseClick(x:number,y:number,modifiers=0){this.calls.push({x,y,modifiers,receiver:this});}
  other(){return "untouched";}
}
test("Mac selection переводит Control в Meta и сохраняет Alt/Shift",()=>{
 for(const [input,output] of [[0,0],[1,1],[2,4],[3,5],[4,4],[5,5],[8,8],[9,9],[10,12],[11,13],[12,12],[13,13]])expect(macSelectionModifiers(input!)).toBe(output);
 for(const input of [-1,16,NaN,Infinity,1.5,6,7,14,15])expect(()=>macSelectionModifiers(input)).toThrow();
});
test("Mac selection требует реальный plugin navigator.platform receipt того же instance",async()=>{
 const client=new FakeCdp(),other=new FakeCdp();const proof=await readAppleSelectionPlatform(client);
 expect(client.reads[0]).toContain('contentWindow?.navigator?.platform');expect(proof).toEqual({source:'plugin-navigator.platform',platform:'MacIntel'});expect(Object.isFrozen(proof)).toBe(true);
 for(const invalid of [{...proof},{source:'plugin-navigator.platform',platform:'MacIntel'} as AppleSelectionPlatform,await readAppleSelectionPlatform(other)])await expect(withMacSelectionModifiers(client,invalid,async()=>{})).rejects.toThrow('PLATFORM_PROOF_REQUIRED');
});
test("Mac selection отвергает Windows/unknown/spoof platform до input",async()=>{
 for(const platform of ['Win32','Linux x86_64','Windows MacIntel','Mac',null,undefined,42]){const client=new FakeCdp();client.platform=platform;await expect(readAppleSelectionPlatform(client)).rejects.toThrow('APPLE_PLATFORM_REQUIRED');expect(client.calls).toEqual([]);}
});
test("Mac selection scope сохраняет instance, x/y, receiver и другие методы",async()=>{
 const client=new FakeCdp(),proof=await readAppleSelectionPlatform(client),original=client.dispatchMouseClick,other=client.other,prototype=Object.getPrototypeOf(client);
 const returned=await withMacSelectionModifiers(client,proof,async()=>{expect(client).toBeInstanceOf(FakeCdp);expect(client.other).toBe(other);await client.dispatchMouseClick(12.25,-9,2);await client.dispatchMouseClick(3,4);return 17;});
 expect(returned).toBe(17);expect(client.calls.map(c=>[c.x,c.y,c.modifiers])).toEqual([[12.25,-9,4],[3,4,0]]);expect(client.calls.every(c=>c.receiver===client)).toBe(true);expect(client.dispatchMouseClick).toBe(original);expect(Object.getOwnPropertyDescriptor(client,'dispatchMouseClick')).toBeUndefined();expect(Object.getPrototypeOf(client)).toBe(prototype);
 await client.dispatchMouseClick(1,2,2);expect(client.calls.at(-1)!.modifiers).toBe(2);
});
test("Mac selection восстанавливает точный own descriptor после success и exception",async()=>{
 for(const fail of [false,true]){const client=new FakeCdp();Object.defineProperty(client,'dispatchMouseClick',{value:client.dispatchMouseClick,writable:true,configurable:false,enumerable:true});const descriptor=Object.getOwnPropertyDescriptor(client,'dispatchMouseClick'),proof=await readAppleSelectionPlatform(client);
 const run=withMacSelectionModifiers(client,proof,async()=>{await client.dispatchMouseClick(1,2,2);if(fail)throw new Error('operation-failed');});if(fail)await expect(run).rejects.toThrow('operation-failed');else await run;expect(Object.getOwnPropertyDescriptor(client,'dispatchMouseClick')).toEqual(descriptor);}
});
test("Mac selection nested/concurrent scope отвергаются; после finally возможен новый scope",async()=>{
 const client=new FakeCdp(),proof=await readAppleSelectionPlatform(client);let release!:()=>void;const barrier=new Promise<void>(resolve=>{release=resolve;});
 const first=withMacSelectionModifiers(client,proof,async()=>{await expect(withMacSelectionModifiers(client,proof,async()=>{})).rejects.toThrow('ALREADY_ACTIVE');await barrier;});
 await expect(withMacSelectionModifiers(client,proof,async()=>{})).rejects.toThrow('ALREADY_ACTIVE');release();await first;await withMacSelectionModifiers(client,proof,async()=>{});
});
test("Mac selection неизвестные masks не достигают underlying dispatch и descriptor восстановлен",async()=>{
 const client=new FakeCdp(),original=client.dispatchMouseClick,proof=await readAppleSelectionPlatform(client);
 await expect(withMacSelectionModifiers(client,proof,()=>client.dispatchMouseClick(1,2,6))).rejects.toThrow('AMBIGUOUS');expect(client.calls).toEqual([]);expect(client.dispatchMouseClick).toBe(original);
});
test("Mac selection не вызывает accessor и не меняет immutable/nonextensible client",async()=>{
 for(const kind of ['accessor','immutable','sealed']){const client=new FakeCdp();let getterCalls=0;
 if(kind==='accessor')Object.defineProperty(client,'dispatchMouseClick',{get(){getterCalls++;return FakeCdp.prototype.dispatchMouseClick;},configurable:true});if(kind==='immutable')Object.defineProperty(client,'dispatchMouseClick',{value:client.dispatchMouseClick,writable:false,configurable:false});if(kind==='sealed')Object.preventExtensions(client);
 const descriptor=Object.getOwnPropertyDescriptor(client,'dispatchMouseClick'),proof=await readAppleSelectionPlatform(client);let operationCalls=0;
 await expect(withMacSelectionModifiers(client,proof,async()=>{operationCalls++;})).rejects.toThrow('DESCRIPTOR_UNSUPPORTED');expect(getterCalls).toBe(0);expect(operationCalls).toBe(0);expect(Object.getOwnPropertyDescriptor(client,'dispatchMouseClick')).toEqual(descriptor);}
});
test("Mac selection underlying dispatch error сохраняется и this нельзя подменить",async()=>{
 const client=new FakeCdp(),proof=await readAppleSelectionPlatform(client);Object.defineProperty(client,'dispatchMouseClick',{value:async()=>{throw new Error('cdp-error');},writable:true,configurable:true});const descriptor=Object.getOwnPropertyDescriptor(client,'dispatchMouseClick');
 await expect(withMacSelectionModifiers(client,proof,()=>client.dispatchMouseClick(1,2,2))).rejects.toThrow('cdp-error');expect(Object.getOwnPropertyDescriptor(client,'dispatchMouseClick')).toEqual(descriptor);
 await withMacSelectionModifiers(client,proof,async()=>{await expect(client.dispatchMouseClick.call(new FakeCdp(),1,2,2)).rejects.toThrow('RECEIVER_CHANGED');});
});
test("Mac selection восстанавливает configurable readonly own descriptor без изменения prototype",async()=>{
 const client=new FakeCdp();Object.defineProperty(client,'dispatchMouseClick',{value:client.dispatchMouseClick,writable:false,configurable:true,enumerable:false});const descriptor=Object.getOwnPropertyDescriptor(client,'dispatchMouseClick'),proof=await readAppleSelectionPlatform(client);
 await withMacSelectionModifiers(client,proof,async()=>{await client.dispatchMouseClick(1,2,10);});expect(client.calls[0]!.modifiers).toBe(12);expect(Object.getOwnPropertyDescriptor(client,'dispatchMouseClick')).toEqual(descriptor);
});
test("Mac selection не скрывает невозможность descriptor restore и первоначальную ошибку",async()=>{
 const client=new FakeCdp(),proof=await readAppleSelectionPlatform(client),originalError=new Error('operation-failed');
 try{await withMacSelectionModifiers(client,proof,async()=>{Object.defineProperty(client,'dispatchMouseClick',{configurable:false,writable:false});throw originalError;});throw new Error('must fail');}
 catch(error){expect(error).toBeInstanceOf(AggregateError);expect((error as AggregateError).errors[0]).toBe(originalError);expect(String((error as AggregateError).errors[1])).toContain("DESCRIPTOR_RESTORE_FAILED");}
});
