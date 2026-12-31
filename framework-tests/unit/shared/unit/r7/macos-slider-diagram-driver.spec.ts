import {test,expect} from "@playwright/test";
import {SliderDiagramDriver as MacDriver} from "../../../../../src/r7/macos/slider-diagram-driver.js";
import {SliderDiagramDriver as SharedDriver,type SliderCdp,type BarRoundedSelectionState} from "../../../../../src/r7/slider/slider-diagram-driver.js";
class FakeCdp implements SliderCdp {
  platform="MacIntel";clicks:number[][]=[];
  async evaluate<T>():Promise<T>{return this.platform as T;}
  async dispatchMouseClick(x:number,y:number,modifiers=0){this.clicks.push([x,y,modifiers]);}
  async dispatchMouseMove(){} async dispatchMouseDown(){} async dispatchMouseUp(){} async dispatchMouseContextClick(){} async insertText(){}
}
const selection:BarRoundedSelectionState={selectedColumnKeys:['1:'],totalColumnKeys:['0:','1:'],selectedPointIndexes:[1],selectedElementCount:1,totalPointIndexes:[0,1]};
async function sharedStub(operation:SharedDriver['selectBarColumnsForRounding'],run:()=>Promise<void>){
 const original=Object.getOwnPropertyDescriptor(SharedDriver.prototype,'selectBarColumnsForRounding')!;
 Object.defineProperty(SharedDriver.prototype,'selectBarColumnsForRounding',{...original,value:operation});
 try{await run();}finally{Object.defineProperty(SharedDriver.prototype,'selectBarColumnsForRounding',original);}
}
test('Mac driver повторно использует semantic shared call и scoped перевод modifier',async()=>{
 const cdp=new FakeCdp(),driver=new MacDriver(cdp),click=cdp.dispatchMouseClick,keys=['1:'];
 await sharedStub(async function(this:SharedDriver,input){expect(this).toBe(driver);expect(input).toBe(keys);await cdp.dispatchMouseClick(10,20,2);return selection;},async()=>{
  expect(await driver.selectBarColumnsForRounding(keys)).toBe(selection);expect(driver).toBeInstanceOf(SharedDriver);expect(cdp.clicks).toEqual([[10,20,4]]);expect(cdp.dispatchMouseClick).toBe(click);await cdp.dispatchMouseClick(10,20,2);expect(cdp.clicks.at(-1)).toEqual([10,20,2]);
 });
});
test('Windows shared driver продолжает отправлять Control без Mac преобразования',async()=>{
 const cdp=new FakeCdp();cdp.platform='Win32';const driver=new SharedDriver(cdp);
 await sharedStub(async function(){await cdp.dispatchMouseClick(1,2,2);return selection;},async()=>{await driver.selectBarColumnsForRounding(['1:']);expect(cdp.clicks).toEqual([[1,2,2]]);});
});
test('Mac driver unknown platform не вызывает shared algorithm или input',async()=>{
 const cdp=new FakeCdp();cdp.platform='Win32';let called=false;
 await sharedStub(async function(){called=true;return selection;},async()=>{await expect(new MacDriver(cdp).selectBarColumnsForRounding(['1:'])).rejects.toThrow('APPLE_PLATFORM_REQUIRED');expect(called).toBe(false);expect(cdp.clicks).toEqual([]);});
});
test('Mac driver exception восстанавливает CDP descriptor и не переопределяет другие методы',async()=>{
 const cdp=new FakeCdp(),driver=new MacDriver(cdp),before=Object.getOwnPropertyDescriptor(cdp,'dispatchMouseClick'),failure=new Error('selection-failed');
 await sharedStub(async function(){await cdp.dispatchMouseClick(1,2,10);throw failure;},async()=>{await expect(driver.selectBarColumnsForRounding(['1:'])).rejects.toBe(failure);expect(cdp.clicks).toEqual([[1,2,12]]);expect(Object.getOwnPropertyDescriptor(cdp,'dispatchMouseClick')).toEqual(before);});
 expect(Object.getOwnPropertyNames(MacDriver.prototype).sort()).toEqual(['constructor','selectBarColumnsForRounding']);expect(driver.readBarRoundedSelectionState).toBe(SharedDriver.prototype.readBarRoundedSelectionState);
});
