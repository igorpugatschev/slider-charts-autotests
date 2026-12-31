/** Маски CDP Input: Alt1, Control2, Meta4, Shift8. Только semantic selection scope. */
export interface SelectionCdp {
  dispatchMouseClick(x:number,y:number,modifiers?:number):Promise<void>;
}
export interface NavigatorPlatformReader {
  evaluate<T>(expression:string):Promise<T>;
}
export type AppleSelectionPlatform=Readonly<{source:"plugin-navigator.platform";platform:string}>;
const platforms=new WeakMap<object,object>();
const active=new WeakSet<object>();
/** Отдельный read-only getter берёт navigator именно открытого plugin editor, не ОС Node. */
export async function readAppleSelectionPlatform(client:NavigatorPlatformReader):Promise<AppleSelectionPlatform>{
  const platform=await client.evaluate<unknown>(`(()=>{
    const frame=document.querySelector('iframe[name="frameEditor"]')?.contentDocument?.querySelector('iframe[name="pluginFrameEditor"]');
    return frame?.contentWindow?.navigator?.platform??null;
  })()`);
  if(typeof platform!=="string"||!/^(MacIntel|MacPPC|Mac68K|MacARM64|Macarm64|iPhone|iPad|iPod)$/.test(platform))throw new Error("MAC_SELECTION_APPLE_PLATFORM_REQUIRED");
  const proof=Object.freeze({source:"plugin-navigator.platform" as const,platform});
  platforms.set(proof,client);
  return proof;
}
export function macSelectionModifiers(mask:number):number{
  if(!Number.isInteger(mask)||mask<0||mask>15)throw new Error("MAC_SELECTION_MODIFIERS_UNKNOWN");
  if((mask&2)&&(mask&4))throw new Error("MAC_SELECTION_MODIFIERS_AMBIGUOUS");
  return mask&2?(mask&~2)|4:mask;
}
/** Instance не заменяется proxy/subclass: сохраняются instanceof, this и остальные методы. */
export async function withMacSelectionModifiers<T>(client:SelectionCdp,platform:AppleSelectionPlatform,operation:()=>Promise<T>):Promise<T>{
  if(active.has(client))throw new Error("MAC_SELECTION_SCOPE_ALREADY_ACTIVE");
  if(!platform||platforms.get(platform)!==client)throw new Error("MAC_SELECTION_PLATFORM_PROOF_REQUIRED");
  const own=Object.getOwnPropertyDescriptor(client,"dispatchMouseClick");
  let descriptor=own,prototype:object|null=Object.getPrototypeOf(client);
  while(!descriptor&&prototype){descriptor=Object.getOwnPropertyDescriptor(prototype,"dispatchMouseClick");prototype=Object.getPrototypeOf(prototype);}
  if(!descriptor||!("value" in descriptor)||typeof descriptor.value!=="function"||own&&own.configurable===false&&own.writable===false||!own&&!Object.isExtensible(client))throw new Error("MAC_SELECTION_CLICK_DESCRIPTOR_UNSUPPORTED");
  const original=descriptor.value as SelectionCdp["dispatchMouseClick"];
  const wrapper=async function(this:SelectionCdp,x:number,y:number,modifiers=0){
    if(this!==client)throw new Error("MAC_SELECTION_RECEIVER_CHANGED");
    await original.call(client,x,y,macSelectionModifiers(modifiers));
  };
  active.add(client);
  let operationFailed=false,operationError:unknown,result:T|undefined,restoreFailed=false,restoreError:unknown;
  try{
    Object.defineProperty(client,"dispatchMouseClick",own?{...own,value:wrapper}:{value:wrapper,writable:true,configurable:true,enumerable:false});
    result=await operation();
  }catch(error){operationFailed=true;operationError=error;}
  finally{
    try{
      if(own)Object.defineProperty(client,"dispatchMouseClick",own);
      else if(!Reflect.deleteProperty(client,"dispatchMouseClick")){restoreFailed=true;restoreError=new Error("MAC_SELECTION_DESCRIPTOR_RESTORE_FAILED");}
    }catch(error){restoreFailed=true;restoreError=error;}
    finally{active.delete(client);}
  }
  if(restoreFailed){
    if(operationFailed)throw new AggregateError([operationError,restoreError],"MAC_SELECTION_OPERATION_AND_RESTORE_FAILED",{cause:restoreError});
    throw restoreError;
  }
  if(operationFailed)throw operationError;
  return result as T;
}
