import { createServer,type RequestListener } from "node:http";
import type { AddressInfo } from "node:net";


export async function withServer(handler: RequestListener, check: (port: number) => Promise<void>): Promise<void> {
  const server = createServer(handler);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  try { await check((server.address() as AddressInfo).port); }
  finally { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); }
}


export function hostSaveMock(){
  const state={clicks:[] as Array<[number,number]>,owned:0,toolbar:true,overrides:{} as Record<string,Record<string,unknown>>,target:{selector:'#btn-save',x:25,y:30,visible:true,enabled:true,hit:true,title:'own.pptx' as string|null,doctype:'presentation' as string|null}};
  const connection={async evaluate<T>(expression:string):Promise<T>{
    if(!expression.includes('dataSelector='))return{title:'own.pptx',doctype:'presentation'} as T;
    if(expression.includes('dataSelector="toolbar"')&&!state.toolbar)return null as T;
    const kind=expression.includes('dataSelector="file-tab"')?'file-tab':expression.includes('dataSelector="file-save"')?'file-save':'toolbar';
    return{...state.target,...state.overrides[kind],selector:kind==='file-tab'?'host-exact-file-tab':kind==='file-save'?'#fm-btn-save':state.target.selector} as T;
  },async call<T>():Promise<T>{return{} as T;},async dispatchMouseClick(x:number,y:number){state.clicks.push([x,y]);}};
  return{state,connection,owned:async()=>{state.owned++;}};
}