export interface HintKeyboardCdp {
  call(method:string,params:Record<string,unknown>):Promise<unknown>;
  evaluate<T>(expression:string):Promise<T>;
}
export type HintKeyboardEvidence={prefix:string;steps:unknown[];events:unknown[]};

// Только наблюдение DOM; ввод выполняется через trusted CDP keyboard.
// Token может быть NAME либо =NAME: это DOM readback, не доказательство autocomplete.
export async function probeHintKeyboard(cdp:unknown,prefix:string,frameExpression:string):Promise<HintKeyboardEvidence>{
 if(!cdp||typeof (cdp as HintKeyboardCdp).call!=='function'||typeof (cdp as HintKeyboardCdp).evaluate!=='function')throw new Error('TESTABILITY_GAP: hint требует native CDP call');
 if(!/^=[A-Z]+$/.test(prefix))throw new Error('TEST_PRECONDITION: keyboard hint probe поддерживает ASCII =NAME');
 const client=cdp as HintKeyboardCdp,steps:unknown[]=[];let events:unknown[];let failure:unknown;
 const key='__qaHintKeyboardObservation';
 await client.evaluate(`(()=>{const frame=${frameExpression},doc=frame?.contentDocument;if(!doc)throw new Error('TESTABILITY_GAP: hint frame отсутствует');if(doc.${key})throw new Error('TESTABILITY_GAP: чужой hint observer');const events=[],handler=e=>{if(e.isTrusted)events.push({type:e.type,key:e.key,keyCode:e.keyCode,inputType:e.inputType,text:e.target?.textContent});};for(const type of ['keydown','keypress','input','keyup'])doc.addEventListener(type,handler,true);doc.${key}={events,handler};})()`);
 try{
  for(let index=0;index<prefix.length;index++){
   const character=prefix[index]!,vk=character==='='?187:character.charCodeAt(0),code=character==='='?'Equal':'Key'+character,common={key:character,code,windowsVirtualKeyCode:vk,nativeVirtualKeyCode:vk};
   await client.call('Input.dispatchKeyEvent',{type:'rawKeyDown',...common});
   await client.call('Input.dispatchKeyEvent',{type:'char',text:character,unmodifiedText:character,...common});
   await client.call('Input.dispatchKeyEvent',{type:'keyUp',...common});
   const expected=prefix.slice(0,index+1);
   const state=await client.evaluate(`(async()=>{const frame=${frameExpression},win=frame?.contentWindow,doc=frame?.contentDocument;const end=Date.now()+2000;let state;do{const editor=doc?.querySelector('#luckysheet-rich-text-editor'),selection=win?.getSelection();let caret=null;if(editor&&selection?.rangeCount&&editor.contains(selection.anchorNode)){const range=selection.getRangeAt(0).cloneRange();range.selectNodeContents(editor);range.setEnd(selection.anchorNode,selection.anchorOffset);caret=range.toString().length;}const token=selection?.anchorNode?.nodeType===3?selection.anchorNode.parentElement?.textContent:null;state={active:doc?.activeElement===editor,text:editor?.textContent,collapsed:selection?.isCollapsed,caret,token,html:editor?.innerHTML};if(state.active&&state.text===${JSON.stringify(expected)}&&state.collapsed&&state.caret===${expected.length}&&(${expected.length}===1||state.token===${JSON.stringify(expected.slice(1))}||state.token===${JSON.stringify(expected)}))return state;await new Promise(resolve=>win.setTimeout(resolve,20));}while(Date.now()<end);throw new Error('TESTABILITY_GAP: hint keyboard readback '+JSON.stringify(state));})()`);
   steps.push(state);
  }
 }catch(error){failure=error;}finally{events=await client.evaluate<unknown[]>(`(()=>{const doc=(${frameExpression})?.contentDocument,ob=doc?.${key};if(!ob)return[];for(const type of ['keydown','keypress','input','keyup'])doc.removeEventListener(type,ob.handler,true);delete doc.${key};return ob.events;})()`);}
 if(failure)throw new Error(String(failure)+'; hintInputEvidence='+JSON.stringify({prefix,steps,events}),{cause:failure});
 return{prefix,steps,events};
}
