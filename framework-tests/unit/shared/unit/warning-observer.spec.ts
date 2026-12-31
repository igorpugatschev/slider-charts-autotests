import { expect,test } from '@playwright/test';
import { Script,runInNewContext } from 'node:vm';
import { options } from "../../../../shared-tests/shared/unit/warning-observer.support.js";
import { WARNING_CLICK_TARGET_READ,WARNING_DIRECT_READ,WARNING_SOURCE_SHEETS_READ,validateWarningObserverOptions } from "../../../../src/desktop-office/warning-observer.js";

export function register001() {
test('warning observer отказывает remote,wrongport,unowned и неквалифицированному SHA',()=>{
 for(const delta of [{endpoint:'http://example.com:9335/'},{endpoint:'http://localhost:8080/'},{guiSlotOwned:false},{sourceSha256:'cached'}])expect(()=>validateWarningObserverOptions({...options,...delta})).toThrow('TEST_PRECONDITION');
 expect(validateWarningObserverOptions(options).port).toBe('9335');
});
}

export function register002() {
test('warning observer проверяет уникальность и chart ID до чтения DOM',()=>{
 expect(()=>new Script(`(${WARNING_DIRECT_READ})`)).not.toThrow();
 const read=runInNewContext(`(${WARNING_DIRECT_READ})`) as (this:unknown[],id:string)=>unknown;
 expect(()=>read.call([],'own')).toThrow('EDITOR_NOT_UNIQUE');
 expect(()=>read.call([{chartEditor:{getChartController:()=>({currentChartData:{id:'other'}})}}],'own')).toThrow('WRONG_OWNED_CHART');
});
}

export function register004() {
test('warning click readiness сохраняет покрывающий элемент и не выдаёт координаты готовыми',()=>{
 const style={display:'block',visibility:'visible',opacity:'1'};
 const target={isConnected:true,parentElement:null,hidden:false,textContent:'Хорошо',outerHTML:'<button>Хорошо</button>',ownerDocument:{defaultView:{getComputedStyle:()=>style}},getBoundingClientRect:()=>({x:10,y:20,width:40,height:30}),contains:(node:unknown)=>node===target};
 const overlay={outerHTML:'<dialog>overlay</dialog>'};
 const run=(hit:unknown,matches:unknown[]=[target])=>runInNewContext(`(${WARNING_CLICK_TARGET_READ})('.confirm','Хорошо')`,{document:{querySelectorAll:()=>matches,elementFromPoint:()=>hit}}) as {ready:boolean;hit:string;x:number;y:number};
 expect(run(overlay)).toMatchObject({ready:false,hit:overlay.outerHTML,x:30,y:35});
 expect(run(target)).toMatchObject({ready:true,x:30,y:35});
 expect(run(target,[target,target]).ready).toBe(false);
 style.display='none';expect(run(target).ready).toBe(false);
});
}

export function register005() {
test('warning readiness допускает только пустой staging и точные исходные листы',()=>{
 const source={name:'Данные',data:[[1],[2]]};
 const ready=(sheets:unknown[])=>runInNewContext(`(${WARNING_SOURCE_SHEETS_READ})(['Данные'])`,{luckysheet:{getAllSheets:()=>sheets},window:{}}) as {ready:boolean};
 expect(ready([source,{name:'',data:[[]],celldata:[]}]).ready).toBe(true);
 expect(ready([source]).ready).toBe(true);
 for(const extra of [{name:'',data:[[{f:'=SUM(1)'}]],celldata:[]},{name:'',data:[[{v:0}]],celldata:[]},{name:'',data:[[{m:'text'}]],celldata:[]},{name:'Чужой',data:[[]]}])expect(ready([source,extra]).ready).toBe(false);
 expect(ready([source,source]).ready).toBe(false);
 expect(ready([{name:'',data:[[]]}]).ready).toBe(false);
});
}
