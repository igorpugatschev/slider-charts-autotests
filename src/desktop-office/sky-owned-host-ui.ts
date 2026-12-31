import {win32} from 'node:path';
import {WindowsOwnedHostBackend,type NativeHostUi,type OwnedHostIdentity} from './owned-windows-host.js';
export interface SkyWindow {id:string|number;app:string;title:string}
export interface HostSkyClient {
 list_windows():Promise<unknown>;
 get_window(options:{id:string|number;app:string}):Promise<unknown>;
 get_window_state(options:{window:unknown;include_text:true;include_screenshot:false}):Promise<unknown>;
 press_key(options:{window:unknown;key:'Alt_L+F4'}):Promise<unknown>;
}
/** Вызывать только из штатного NodeRepl Sky runtime; клиент передаётся явно. */
export function createSkyHostUi(sky:HostSkyClient,apps:Record<OwnedHostIdentity['host'],string>,timeoutMs=15_000,validateWindow:(identity:OwnedHostIdentity,window:SkyWindow)=>Promise<void>=(identity,window)=>new WindowsOwnedHostBackend().assertWindowIdentity(identity,window)):NativeHostUi {
 const list=async():Promise<SkyWindow[]>=>{const raw=await sky.list_windows();const items=Array.isArray(raw)?raw:(raw as {windows?:unknown[]})?.windows;if(!Array.isArray(items))throw Error('TESTABILITY_GAP: неизвестный Sky list_windows response');return items.filter((value):value is SkyWindow=>!!value&&typeof value==='object'&&typeof value.app==='string'&&typeof value.title==='string'&&(typeof value.id==='string'||typeof value.id==='number'));};
 const find=async(identity:OwnedHostIdentity)=>{const deadline=Date.now()+timeoutMs;do{const matches=(await list()).filter(item=>item.app===apps[identity.host]&&matchesOwnedDocumentTitle(item.title,identity.document));if(matches.length>1)throw Error('TEST_PRECONDITION: неоднозначное окно собственного документа');if(matches[0])return matches[0];await new Promise(resolve=>setTimeout(resolve,100));}while(Date.now()<deadline);throw Error('TESTABILITY_GAP: окно собственного документа не найдено');};
 return {assertDocument:async identity=>{const descriptor=await find(identity);await validateWindow(identity,descriptor);const window=await sky.get_window({id:descriptor.id,app:descriptor.app});await sky.get_window_state({window,include_text:true,include_screenshot:false});},requestClose:async identity=>{
  const descriptor=await find(identity),window=await sky.get_window({id:descriptor.id,app:descriptor.app});
  await validateWindow(identity,descriptor);
  // Sky может потерять закрывшийся HWND при подтверждении отправленного Alt+F4.
  // Не повторять ввод: caller всё равно обязан дождаться выхода owned PID.
  try{await sky.press_key({window,key:'Alt_L+F4'});}catch(error){if(!isClosingWindowError(error))throw error;}
  const remaining=(await list()).find(item=>item.id===descriptor.id&&item.app===descriptor.app);
  if(remaining){let state:unknown;try{state=await sky.get_window_state({window,include_text:true,include_screenshot:false});}catch(error){if(!isClosingWindowError(error))throw error;}if(/save changes|сохранить изменения|сохранить документ|don't save|не сохранять/i.test(JSON.stringify(state)??''))throw Error('CLEANUP_FAILED: неожиданный запрос сохранения; требуется ручное решение');}
 }};
}

function isClosingWindowError(error:unknown):boolean {
 const message=error&&typeof error==='object'&&'message' in error?String(error.message):String(error);
 return message.includes('window is not a usable app window');
}

/** Суффиксы вроде own.xlsx.bak не являются own.xlsx. */
export function matchesOwnedDocumentTitle(title:string,document:string):boolean {
 const basename=win32.basename(document).replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
 return new RegExp(`(?:^|[\\s\\[({])${basename}(?=$|[\\s\\])}*])`,'i').test(title);
}
