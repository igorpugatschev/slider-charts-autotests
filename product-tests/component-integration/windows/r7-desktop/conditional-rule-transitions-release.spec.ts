import { unzipArchive, zipArchive } from "../../../../src/ooxml/async-archive.js";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import ExcelJS from "exceljs";
import { strFromU8, strToU8 } from "fflate";
import { expect, test } from "@playwright/test";
import { loadR7Options } from "../../../../src/config/r7-options.js";
import { CdpClient } from "../../../../src/r7/cdp/cdp-client.js";
import { createBlankPresentation } from "../../../../src/presentation/blank-presentation.js";
import { SliderDiagramDriver } from "../../../../src/r7/slider/slider-diagram-driver.js";
import { R7Application, type R7Session } from "../../../../src/r7/windows/r7-application.js";
const context = "const qaVisible=e=>{if(!e)return false;const r=e.getBoundingClientRect();if(r.width<=0||r.height<=0)return false;for(let n=e;n;n=n.parentElement){const w=n.ownerDocument.defaultView,st=w.getComputedStyle(n);if(n.hidden||n.getAttribute('aria-hidden')==='true'||n.getAttribute('data-state')==='hidden'||st.display==='none'||st.visibility==='hidden'||st.visibility==='collapse'||Number(st.opacity)===0)return false;}return true;};const qaOuters=[...document.querySelectorAll('iframe[name=\"frameEditor\"]')].filter(qaVisible);if(qaOuters.length!==1)throw new Error('TESTABILITY_GAP: неоднозначный visible host frame');const outer=qaOuters[0],qaFrames=[...outer.contentDocument.querySelectorAll('iframe[name=\"pluginFrameEditor\"]')].filter(qaVisible);if(qaFrames.length!==1)throw new Error('TESTABILITY_GAP: неоднозначный visible plugin frame');const frame=qaFrames[0],doc=frame.contentDocument,win=frame.contentWindow,data=win.SliderChartEditor.registry.getEditorController().getChartController().currentChartData;const qaWindowPoint=(x,y)=>{for(const f of [outer,frame])for(let n=f;n;n=n.parentElement){const w=n.ownerDocument.defaultView,t=w.getComputedStyle(n).transform;if(t!=='none'){const m=new w.DOMMatrixReadOnly(t);if(!m.is2D||Math.abs(m.b)>0.000001||Math.abs(m.c)>0.000001||m.a<=0||m.d<=0)throw new Error('TESTABILITY_GAP: rotated/skewed frame transform');}}const a=outer.getBoundingClientRect(),b=frame.getBoundingClientRect(),sx=a.width/outer.offsetWidth,sy=a.height/outer.offsetHeight,px=b.width/frame.offsetWidth,py=b.height/frame.offsetHeight;if(![sx,sy,px,py].every(v=>Number.isFinite(v)&&v>0)||Math.abs(win.innerWidth-frame.clientWidth)>2||Math.abs(outer.contentWindow.innerWidth-outer.clientWidth)>2)throw new Error('TESTABILITY_GAP: неподтверждённый frame viewport transform');const localX=b.x+(frame.clientLeft+x)*px,localY=b.y+(frame.clientTop+y)*py,q={x:a.x+(outer.clientLeft+localX)*sx,y:a.y+(outer.clientTop+localY)*sy};if(document.elementFromPoint(q.x,q.y)!==outer||outer.contentDocument.elementFromPoint(localX,localY)!==frame)throw new Error('TESTABILITY_GAP: native point перекрыт вне plugin');return {...q,localX:x,localY:y};};const qaTips=()=>[...doc.querySelectorAll('.tippy-box')].filter(e=>qaVisible(e)&&e.getBoundingClientRect().right>0&&e.getBoundingClientRect().bottom>0&&e.getBoundingClientRect().left<win.innerWidth&&e.getBoundingClientRect().top<win.innerHeight);";
async function hasManager(session:R7Session){return session.cdp.evaluate<boolean>(`(()=>{${context}return [...doc.querySelectorAll('.slider-modal[open]')].some(e=>e.querySelector('.header')?.textContent?.trim()==='Привязки');})()`);}
async function tooltipButton(session:R7Session,text:string){
 if(!(session.cdp instanceof CdpClient))throw new Error('TESTABILITY_GAP: native CDP');
 const count=await session.cdp.evaluate<number>(`(()=>{${context}if(!win.__qaCategoryPointerProbe){win.__qaCategoryPointerProbe=true;win.__qaCategoryHoverEvents=[];for(const type of ['mouseenter','mouseleave'])doc.addEventListener(type,e=>{if(!e.target?.matches?.('button.wrapper'))return;win.__qaCategoryHoverEvents.push({type,trusted:e.isTrusted,index:[...doc.querySelectorAll('button.wrapper')].indexOf(e.target),x:e.clientX,y:e.clientY});if(win.__qaCategoryHoverEvents.length>30)win.__qaCategoryHoverEvents.shift();},{capture:true,passive:true});doc.addEventListener('mousemove',e=>{win.__qaCategoryPointer={trusted:e.isTrusted,x:e.clientX,y:e.clientY,tag:e.target?.tagName};},{capture:true,passive:true});}return doc.querySelectorAll('button.wrapper').length;})()`);
 for(let index=0;index<count;index++){
  const target=await session.cdp.evaluate<{x:number;y:number}|null>(`(()=>{${context}const e=doc.querySelectorAll('button.wrapper')[${index}],r=e?.getBoundingClientRect();if(!qaVisible(e)||e.classList.contains('disabled')||r.width>=100||r.height>=100)return null;const x=r.x+r.width/2,y=r.y+r.height/2,hit=doc.elementFromPoint(x,y);if(hit!==e&&!e.contains(hit))return null;return qaWindowPoint(x,y);})()`);if(!target)continue;
  let leaves:Array<{x:number;y:number;localX:number;localY:number}>=[];await expect.poll(async()=>{leaves=await session.cdp.evaluate(`(()=>{${context}const result=[];for(const canvas of doc.querySelectorAll('canvas')){if(!qaVisible(canvas))continue;const r=canvas.getBoundingClientRect(),left=Math.max(1,r.left),top=Math.max(1,r.top),right=Math.min(win.innerWidth-1,r.right),bottom=Math.min(win.innerHeight-1,r.bottom);if(right-left<20||bottom-top<20)continue;for(const fy of [.12,.5,.88,.28,.72])for(const fx of [.12,.5,.88,.28,.72]){const x=left+(right-left)*fx,y=top+(bottom-top)*fy;if(doc.elementFromPoint(x,y)!==canvas)continue;try{result.push(qaWindowPoint(x,y));}catch{}}}return result.slice(0,12);})()`);return leaves.length;},{timeout:5000,message:'TESTABILITY_GAP: dense clipped canvas имеет actual native hits'}).toBeGreaterThan(0);
  let left=false;for(const leave of leaves){await session.cdp.call('Input.dispatchMouseEvent',{type:'mouseMoved',x:leave.x,y:leave.y,button:'none',buttons:0});left=await expect.poll(()=>session.cdp.evaluate<boolean>(`(()=>{${context}const pointer=win.__qaCategoryPointer;return pointer?.trusted===true&&Math.abs(pointer.x-${leave.localX})<2&&Math.abs(pointer.y-${leave.localY})<2&&![...doc.querySelectorAll('button.wrapper')].some(e=>e.matches(':hover'))&&qaTips().length===0;})()`),{timeout:600,message:'Native leave убрал actual button hover и действительно visible tooltip'}).toBe(true).then(()=>true,()=>false);if(left)break;}if(!left){const previous=lastTooltipTargets.get(session);if(previous){const recovery=await session.cdp.evaluate<{x:number;y:number}|null>(`(()=>{${context}const e=doc.querySelectorAll('button.wrapper')[${previous.index}],r=e?.getBoundingClientRect();if(!qaVisible(e))return null;const x=r.x+r.width/2,y=r.y+r.height/2,hit=doc.elementFromPoint(x,y);if(hit!==e&&!e.contains(hit))return null;return qaWindowPoint(x,y);})()`);if(recovery){await session.cdp.evaluate("(()=>{"+context+"win.__qaCategoryHoverEvents=[];})()");await session.cdp.call('Input.dispatchMouseEvent',{type:'mouseMoved',x:recovery.x,y:recovery.y,button:'none',buttons:0});const entered=await expect.poll(()=>session.cdp.evaluate<boolean>(`(()=>{${context}const e=doc.querySelectorAll('button.wrapper')[${previous.index}],tips=qaTips(),events=win.__qaCategoryHoverEvents??[];return e?.matches(':hover')&&events.some(v=>v.type==='mouseenter'&&v.trusted&&v.index===${previous.index})&&tips.length===1&&tips[0].textContent?.trim()===${JSON.stringify(previous.text)};})()`),{timeout:1500,message:'Native re-enter previous exact tooltip button'}).toBe(true).then(()=>true,()=>false);if(entered)for(const leave of leaves){await session.cdp.call('Input.dispatchMouseEvent',{type:'mouseMoved',x:leave.x,y:leave.y,button:'none',buttons:0});left=await expect.poll(()=>session.cdp.evaluate<boolean>(`(()=>{${context}const p=win.__qaCategoryPointer,events=win.__qaCategoryHoverEvents??[];return p?.trusted&&Math.abs(p.x-${leave.localX})<2&&Math.abs(p.y-${leave.localY})<2&&![...doc.querySelectorAll('button.wrapper')].some(e=>e.matches(':hover'))&&qaTips().length===0&&events.some(v=>v.type==='mouseleave'&&v.trusted&&v.index===${previous.index});})()`),{timeout:600,message:'Native recovery leave hides real tooltip'}).toBe(true).then(()=>true,()=>false);if(left)break;}}}if(!left)throw new Error('TESTABILITY_GAP: native leave сохраняет actual button hover/visible tooltip');}
  await session.cdp.call('Input.dispatchMouseEvent',{type:'mouseMoved',x:target.x,y:target.y,button:'none',buttons:0});const matched=await expect.poll(()=>session.cdp.evaluate<boolean>(`(()=>{${context}const e=doc.querySelectorAll('button.wrapper')[${index}],r=e?.getBoundingClientRect(),tips=qaTips();return win.__qaCategoryPointer?.trusted===true&&Math.abs(win.__qaCategoryPointer.x-r.x-r.width/2)<2&&Math.abs(win.__qaCategoryPointer.y-r.y-r.height/2)<2&&qaVisible(e)&&e.matches(':hover')&&(doc.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===e||e.contains(doc.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))&&tips.length===1&&tips[0].querySelector('.tippy-content')?.textContent?.trim()===${JSON.stringify(text)};})()`),{timeout:1500,message:'Единственный tooltip связан с фактически hovered candidate'}).toBe(true).then(()=>true,()=>false);if(matched){lastTooltipTargets.set(session,{index,text});await session.cdp.dispatchMouseClick(target.x,target.y);return;}
 }throw new Error('TESTABILITY_GAP: native tooltip target не найден: '+text);
}
async function nativeElement(session:R7Session,selector:string){let p:{x:number;y:number}|null=null;await expect.poll(async()=>{p=await session.cdp.evaluate<{x:number;y:number}|null>(`(()=>{${context}const e=${selector};if(!e)return null;const modal=e.closest('dialog');if(modal?.getAnimations({subtree:true}).some(animation=>animation.playState==='running'||animation.playState==='pending'))return null;const a=outer.getBoundingClientRect(),b=frame.getBoundingClientRect(),r=e.getBoundingClientRect();if(!r.width||!r.height)return null;const x=r.x+r.width/2,y=r.y+r.height/2,hit=doc.elementFromPoint(x,y);if(hit!==e&&!e.contains(hit))return null;return qaWindowPoint(x,y);})()`);return p!==null;},{timeout:10000,message:'Native target виден, animation завершена и центр попадает в кнопку'}).toBe(true);await session.cdp.dispatchMouseClick(p!.x,p!.y);}
async function addRange(session:R7Session,file:string,width:number,action:'apply'|'previewCancel'|'mergeCancel',managerOpen=false){
 if(!managerOpen){await tooltipButton(session,'Привязки к данным');await expect.poll(()=>hasManager(session)).toBe(true);}
 await session.cdp.evaluate(`(()=>{${context}const api=win.AscDesktopEditor;if(!api||typeof api.OpenFilenameDialog!=='function'||win.__qaOwnedPickerRestore)throw new Error('TESTABILITY_GAP: owned picker seam недоступен');const original=api.OpenFilenameDialog;win.__qaOwnedPickerRestore=()=>{api.OpenFilenameDialog=original;delete win.__qaOwnedPickerRestore;};api.OpenFilenameDialog=(_filter,_multiple,callback)=>callback(${JSON.stringify(file)});})()`);
 try{await nativeElement(session,"[...doc.querySelectorAll('.slider-modal[open]')].find(e=>e.querySelector('.header')?.textContent?.trim()==='Привязки')?.querySelector('.content_wrapper > .section button')");await expect.poll(()=>session.cdp.evaluate<boolean>(`(()=>{${context}return qaVisible(doc.querySelector('#btApplyExternalRangeSelection'));})()`),{timeout:20000}).toBe(true);}finally{await session.cdp.evaluate(`(()=>{${context}win.__qaOwnedPickerRestore?.();})()`);}
 if(action==='previewCancel'){await nativeElement(session,"doc.querySelector('#btBreakExternalRangeSelection')");await waitImportClosed(session);return;}
 await nativeRange(session,width);
 await nativeElement(session,"doc.querySelector('#btApplyExternalRangeSelection')");await expect.poll(()=>session.cdp.evaluate<boolean>(`(()=>{${context}return qaVisible(doc.querySelector('#btApplyRangeMerge'));})()`),{timeout:20000}).toBe(true);
 await nativeElement(session,action==='mergeCancel'?"doc.querySelector('#btBreakRangeMerge')":"doc.querySelector('#btApplyRangeMerge')");await waitImportClosed(session);
}
async function waitImportClosed(session:R7Session){await expect.poll(()=>session.cdp.evaluate<boolean>(`(()=>{${context}return ['#btApplyExternalRangeSelection','#btApplyRangeMerge'].some(s=>qaVisible(doc.querySelector(s)));})()`),{timeout:20000}).toBe(false);}
async function nativeRange(session:R7Session,width:number){
 let points:Array<{x:number;y:number}>|null=null;
 await expect.poll(async()=>{
  const result=await session.cdp.evaluate<{ready:boolean;points:Array<{x:number;y:number}>}>(`(()=>{${context}
   const rect=e=>{if(!e)return null;const r=e.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height};},safe=e=>e?{tag:e.tagName,id:e.id,classes:String(e.className??'').slice(0,100),rect:rect(e)}:null;
   const previews=[...doc.querySelectorAll('#spreadsheet_fullscreenContainer')].filter(qaVisible),roots=previews.flatMap(p=>[...p.querySelectorAll('#luckysheet-cell-main')].filter(qaVisible)),sheet=win.luckysheet.getSheet(),sizesAvailable=typeof win.luckysheet.getRowHeight==='function'&&typeof win.luckysheet.getColumnWidth==='function',rowHeights=sizesAvailable?win.luckysheet.getRowHeight([0,1]):null,columnWidths=sizesAvailable?win.luckysheet.getColumnWidth([0,1,2,3]):null,zoomNodes=previews.flatMap(p=>[...p.querySelectorAll('#luckysheet-zoom-ratioText')].filter(qaVisible)),zoomText=zoomNodes.length===1?zoomNodes[0].textContent?.trim():null,config=sheet?.config??{},hidden=Object.keys(config.rowhidden??{}).length>0||Object.keys(config.colhidden??{}).length>0,auto=[...Object.values(config.rowlen??{}),...Object.values(config.columnlen??{})].some(v=>v==='auto'),frozen=sheet?.frozen??sheet?.frozenstate??null,toCumulative=(sizes,count)=>{let n=0;return Array.from({length:count},(_,i)=>n+=Math.round((sizes[i]+1)*1));},sizesValid=sizesAvailable&&[rowHeights?.[0],rowHeights?.[1],...Array.from({length:4},(_,i)=>columnWidths?.[i])].every(v=>typeof v==='number'&&Number.isFinite(v)&&v>0),rows=sizesValid?toCumulative(rowHeights,2):null,cols=sizesValid?toCumulative(columnWidths,4):null;
   const diag={previews:previews.map(safe),allRoots:[...doc.querySelectorAll('#luckysheet-cell-main')].slice(0,4).map(e=>({...safe(e),visible:qaVisible(e),fullscreen:!!e.closest('#spreadsheet_fullscreenContainer'),scrollLeft:e.scrollLeft,scrollTop:e.scrollTop})),rootCount:roots.length,sheet:{name:sheet?.name,index:sheet?.index,rowCount:rows?.length,columnCount:cols?.length,rowBounds:rows?.slice(0,3),columnBounds:cols?.slice(0,5),rowHeights,columnWidths,zoomText,zoomRatio:sheet?.zoomRatio??null,hidden,auto,frozenPresent:frozen!=null&&(typeof frozen!=='object'||Object.keys(frozen).length>0),geometryBasis:'readonly public dimensions+1gridline, actual100% zoom'},viewport:{width:win.innerWidth,height:win.innerHeight},outer:rect(outer),frame:rect(frame),points:[]};
   win.__qaRebindRangeGeometry=diag;
   if(previews.length!==1||roots.length!==1||sheet?.name!=='Источник'||!sizesValid||zoomText!=='100%'||(sheet.zoomRatio!=null&&sheet.zoomRatio!==1)||hidden||auto||(frozen!=null&&(typeof frozen!=='object'||Object.keys(frozen).length>0))||!rows||!cols)return{ready:false,points:[]};
   const root=roots[0],r=root.getBoundingClientRect(),out=[];
   if(root.scrollLeft!==0||root.scrollTop!==0)return{ready:false,points:[]};
   for(const [row,col]of [[0,0],[1,${width}]]){
    const left=col?cols[col-1]:0,top=row?rows[row-1]:0,right=cols[col],bottom=rows[row];
    if(![left,top,right,bottom].every(Number.isFinite)||right<=left||bottom<=top)return{ready:false,points:[]};
    const x=r.x+(left+right)/2,y=r.y+(top+bottom)/2,hit=doc.elementFromPoint(x,y);
    diag.points.push({row,col,x,y,hit:safe(hit),insideRoot:!!hit&&(hit===root||root.contains(hit)),insideViewport:x>=0&&y>=0&&x<win.innerWidth&&y<win.innerHeight});
    if(x<r.left||x>=r.right||y<r.top||y>=r.bottom||x<0||y<0||x>=win.innerWidth||y>=win.innerHeight||!hit||!(root===hit||root.contains(hit)))return{ready:false,points:[]};
    try{out.push(qaWindowPoint(x,y));}catch(error){diag.frameHitError=String(error);return{ready:false,points:[]};}
   }
   return{ready:true,points:out};})()`);
  points=result.ready?result.points:null;return result.ready;
 },{timeout:20000,message:'TESTABILITY_GAP: current loaded preview unique root, actual grid/viewport hit для A1:end2'}).toBe(true);
 await session.cdp.dispatchMouseClick(points![0]!.x,points![0]!.y);await session.cdp.dispatchMouseClick(points![1]!.x,points![1]!.y,8);
 await expect.poll(()=>session.cdp.evaluate(`(()=>{${context}return win.luckysheet.getRange().map(r=>({row:r.row,column:r.column}));})()`),{timeout:5000,message:'Trusted click+Shift endpoint выбрал exact A1:end2'}).toEqual([{row:[0,1],column:[0,width]}]);
}
async function nativeTarget(session:R7Session,expression:string){
 if(!(session.cdp instanceof CdpClient))throw new Error('Native CDP отсутствует');
 const cdp=session.cdp;let point:{x:number;y:number}|undefined,last:unknown,wheels=0;
 await expect.poll(async()=>{
  const state=await cdp.evaluate<{ready:boolean;point?:{x:number;y:number};wheel?:{x:number;y:number;deltaY:number};diagnostic:unknown}>(`(async()=>{${domCtx}${expression}
   if(!e)return{ready:false,diagnostic:{reason:'target absent'}};
   const r=e.getBoundingClientRect(),style=win.getComputedStyle(e),a=outer.getBoundingClientRect(),b=frame.getBoundingClientRect();
   for(const f of [outer,frame])for(let n=f;n;n=n.parentElement){const t=n.ownerDocument.defaultView.getComputedStyle(n).transform;if(t!=='none'){const m=new DOMMatrixReadOnly(t);if(!m.is2D||Math.abs(m.b)>1e-6||Math.abs(m.c)>1e-6||m.a<=0||m.d<=0)throw new Error('TESTABILITY_GAP: frame transform');}}
   const sx=a.width/outer.offsetWidth,sy=a.height/outer.offsetHeight,px=b.width/frame.offsetWidth,py=b.height/frame.offsetHeight;
   if(![sx,sy,px,py].every(v=>Number.isFinite(v)&&v>0))throw new Error('TESTABILITY_GAP: frame scale');
   const map=(x,y)=>{const hx=b.x+(frame.clientLeft+x)*px,hy=b.y+(frame.clientTop+y)*py;return{x:a.x+(outer.clientLeft+hx)*sx,y:a.y+(outer.clientTop+hy)*sy,hx,hy};};
   const actualHit=(x,y)=>{const q=map(x,y);return document.elementFromPoint(q.x,q.y)===outer&&outer.contentDocument.elementFromPoint(q.hx,q.hy)===frame;};
   const clip={left:Math.max(0,(-b.x-frame.clientLeft*px)/px,((-a.x)/sx-outer.clientLeft-b.x-frame.clientLeft*px)/px),top:Math.max(0,(-b.y-frame.clientTop*py)/py,((-a.y)/sy-outer.clientTop-b.y-frame.clientTop*py)/py),right:Math.min(win.innerWidth,frame.clientWidth,(outer.contentWindow.innerWidth-b.x-frame.clientLeft*px)/px,((document.defaultView.innerWidth-a.x)/sx-outer.clientLeft-b.x-frame.clientLeft*px)/px),bottom:Math.min(win.innerHeight,frame.clientHeight,(outer.contentWindow.innerHeight-b.y-frame.clientTop*py)/py,((document.defaultView.innerHeight-a.y)/sy-outer.clientTop-b.y-frame.clientTop*py)/py)};let scroller=null;
   const frameAncestors=[];
   for(const [f,level] of [[frame,'host'],[outer,'top']])for(let n=f.parentElement;n;n=n.parentElement){const w=n.ownerDocument.defaultView,st=w.getComputedStyle(n),q=n.getBoundingClientRect(),nx=n.offsetWidth?q.width/n.offsetWidth:1,ny=n.offsetHeight?q.height/n.offsetHeight:1,l=q.left+n.clientLeft*nx,t=q.top+n.clientTop*ny,rr=l+n.clientWidth*nx,bb=t+n.clientHeight*ny;
    const invX=v=>level==='host'?(v-b.x)/px-frame.clientLeft:(((v-a.x)/sx-outer.clientLeft)-b.x)/px-frame.clientLeft;
    const invY=v=>level==='host'?(v-b.y)/py-frame.clientTop:(((v-a.y)/sy-outer.clientTop)-b.y)/py-frame.clientTop;
    if(/auto|scroll|hidden|clip/.test(st.overflowX)){clip.left=Math.max(clip.left,invX(l));clip.right=Math.min(clip.right,invX(rr));}
    if(/auto|scroll|hidden|clip/.test(st.overflowY)){clip.top=Math.max(clip.top,invY(t));clip.bottom=Math.min(clip.bottom,invY(bb));}
    if(/auto|scroll|hidden|clip/.test(st.overflowX+' '+st.overflowY))frameAncestors.push({level,tag:n.tagName,id:n.id,overflowX:st.overflowX,overflowY:st.overflowY,rect:{left:l,top:t,right:rr,bottom:bb}});
   }
   for(let parent=e.parentElement;parent;parent=parent.parentElement){const st=win.getComputedStyle(parent),q=parent.getBoundingClientRect();
    if(/auto|scroll|hidden|clip/.test(st.overflowY)){clip.top=Math.max(clip.top,q.top);clip.bottom=Math.min(clip.bottom,q.bottom);}
    if(/auto|scroll|hidden|clip/.test(st.overflowX)){clip.left=Math.max(clip.left,q.left);clip.right=Math.min(clip.right,q.right);}
    if(!scroller&&/auto|scroll/.test(st.overflowY)&&parent.scrollHeight>parent.clientHeight+1)scroller=parent;
   }
   const x=r.x+r.width/2,y=r.y+r.height/2,left=Math.max(r.left,clip.left),top=Math.max(r.top,clip.top),right=Math.min(r.right,clip.right),bottom=Math.min(r.bottom,clip.bottom),candidates=[];
   if(right-left>4&&bottom-top>4)for(const cy of [top+2,top+(bottom-top)*.25,(top+bottom)/2,bottom-2])for(const cx of [(left+right)/2,left+(right-left)*.25,right-2]){const mapped=map(cx,cy),hit=doc.elementFromPoint(cx,cy),topHit=document.elementFromPoint(mapped.x,mapped.y),hostHit=outer.contentDocument.elementFromPoint(mapped.hx,mapped.hy);candidates.push({cx,cy,mapped,hit:{tag:hit?.tagName,id:hit?.id},topHit:{tag:topHit?.tagName,id:topHit?.id},hostHit:{tag:hostHit?.tagName,id:hostHit?.id},valid:(hit===e||e.contains(hit))&&topHit===outer&&hostHit===frame});}
   const diagnostic={rect:{x:r.x,y:r.y,width:r.width,height:r.height},clip,outerRect:{x:a.x,y:a.y,width:a.width,height:a.height},frameRect:{x:b.x,y:b.y,width:b.width,height:b.height},frameAncestors,candidates,target:{tag:e.tagName,disabled:e.disabled},scrollTop:scroller?.scrollTop};
   const selected=candidates.find(candidate=>candidate.valid);
   if(selected&&style.display!=='none'&&style.visibility!=='hidden'&&!e.disabled){
    await new Promise(resolve=>win.requestAnimationFrame(resolve));const next=e.getBoundingClientRect();
    if(Math.abs(next.x-r.x)<.5&&Math.abs(next.y-r.y)<.5)return{ready:true,point:selected.mapped,diagnostic};
   }
   scroller??=doc.scrollingElement;
   if(scroller&&scroller.scrollHeight>scroller.clientHeight+1){const q=scroller.getBoundingClientRect();
    const left=Math.max(clip.left,q.left),top=Math.max(clip.top,q.top),right=Math.min(clip.right,q.right),bottom=Math.min(clip.bottom,q.bottom);
    if(right>left+2&&bottom>top+2){const wx=(left+right)/2,wy=(top+bottom)/2,deltaY=r.bottom>clip.bottom?400:r.top<clip.top?-400:0;
     if(deltaY&&actualHit(wx,wy))return{ready:false,wheel:{...map(wx,wy),deltaY},diagnostic};}
   }
   return{ready:false,diagnostic};})()`);
  last=state.diagnostic;if(state.ready){point=state.point;return true;}
  if(state.wheel&&wheels<12){await cdp.call('Input.dispatchMouseEvent',{type:'mouseWheel',...state.wheel,deltaX:0,button:'none',buttons:0});wheels++;}
  return false;
 },{timeout:20000,intervals:[100,250,500],message:'Native target видим, не перекрыт и стабилен; реальное wheel прокручивание'}).toBe(true).catch(error=>{throw new Error(String(error)+'; nativeTargetDiagnostic='+JSON.stringify({last,wheels}),{cause:error});});
 if(!point)throw new Error('TESTABILITY_GAP: native point отсутствует');
 await cdp.evaluate(`(()=>{${domCtx}${expression}win.__qaCfTargetEvents=[];for(const type of ['pointerdown','pointerup','click'])e.addEventListener(type,event=>win.__qaCfTargetEvents.push({type,trusted:event.isTrusted,x:event.clientX,y:event.clientY}),{once:true});})()`);
 await cdp.dispatchMouseMove(point.x,point.y);
 const verified=await cdp.evaluate<boolean>(`(()=>{${domCtx}${expression}const a=outer.getBoundingClientRect(),b=frame.getBoundingClientRect(),sx=a.width/outer.offsetWidth,sy=a.height/outer.offsetHeight,px=b.width/frame.offsetWidth,py=b.height/frame.offsetHeight,hx=(${point.x}-a.x)/sx-outer.clientLeft,hy=(${point.y}-a.y)/sy-outer.clientTop,x=(hx-b.x)/px-frame.clientLeft,y=(hy-b.y)/py-frame.clientTop,hit=doc.elementFromPoint(x,y);return document.elementFromPoint(${point.x},${point.y})===outer&&outer.contentDocument.elementFromPoint(hx,hy)===frame&&(hit===e||e.contains(hit));})()`);
 if(!verified)throw new Error('TESTABILITY_GAP: native target изменился после mouseMove');
 for(const type of ['mousePressed','mouseReleased'])await cdp.call('Input.dispatchMouseEvent',{type,x:point.x,y:point.y,button:'left',buttons:type==='mousePressed'?1:0,clickCount:1});
 const events=await cdp.evaluate<Array<{type:string;trusted:boolean}>>(`(()=>{${domCtx}return win.__qaCfTargetEvents;})()`);
 await test.info().attach('CF-native-target',{body:Buffer.from(JSON.stringify({expression,point,last,wheels,events})),contentType:'application/json'});
 expect(events.some(event=>event.type==='click'&&event.trusted),'Trusted click получил целевой элемент').toBe(true);
}
async function setFileFill(session:R7Session,value:boolean){const storedBefore=await storedFileFill(session);const settingsAlreadyOpen=await session.cdp.evaluate<boolean>(`(()=>{${domCtx}return [...doc.querySelectorAll('label.slider-checkbox')].some(e=>e.textContent.includes('Использовать заливку из прикрепленного файла'));})()`);if(!settingsAlreadyOpen&&storedBefore===value){await test.info().attach('CF-settings-precondition',{body:Buffer.from(JSON.stringify({storedFromTable:storedBefore,requested:value,action:'ALREADY_SATISFIED'})),contentType:'application/json'});return storedBefore;}if(!settingsAlreadyOpen)await nativeTarget(session,`const e=doc.querySelector('img[src$="settings.svg"]')?.closest('button');`);
 const expression=`const e=[...doc.querySelectorAll('label.slider-checkbox')].find(e=>e.textContent.includes('Использовать заливку из прикрепленного файла'));`;
 await expect.poll(()=>session.cdp.evaluate<boolean>(`(()=>{${domCtx}${expression}return !!e?.querySelector('input');})()`)).toBe(true);
 const before=await session.cdp.evaluate<boolean>(`(()=>{${domCtx}${expression}return e.querySelector('input').checked;})()`);if(!settingsAlreadyOpen)expect(before,'UI настройка соответствует фактически сохранённой настройке до изменения').toBe(storedBefore);if(before!==value)await nativeTarget(session,expression);
 await expect.poll(()=>session.cdp.evaluate<boolean>(`(()=>{${domCtx}${expression}return e.querySelector('input').checked;})()`)).toBe(value);
 await nativeTarget(session,`const label=[...doc.querySelectorAll('label.slider-checkbox')].find(e=>e.textContent.includes('Использовать заливку из прикрепленного файла'));let panel=label;while(panel&&!panel.querySelector('.header_text'))panel=panel.parentElement;const saves=[...panel?.querySelectorAll('button')??[]].filter(e=>e.textContent.trim()==='Сохранить'&&e.getBoundingClientRect().width>0);if(saves.length!==1)throw new Error('TESTABILITY_GAP: Global settings Save не уникальна');const e=saves[0];`);
 await test.info().attach('CF-settings-after-save',{body:Buffer.from(JSON.stringify({storedFromTable:await storedFileFill(session),panelOpen:await session.cdp.evaluate<boolean>(`(()=>{${domCtx}return [...doc.querySelectorAll('label.slider-checkbox')].some(e=>e.textContent.includes('Использовать заливку из прикрепленного файла'));})()`)})),contentType:'application/json'});
 await expect.poll(()=>session.cdp.evaluate<boolean>(`(()=>{${domCtx}return !!doc.querySelector('img[src$="settings.svg"]');})()`)).toBe(true);
 await expect.poll(()=>storedFileFill(session),{timeout:15000,message:"Global settings действительно сохранили fromTable"}).toBe(value);
 return storedBefore;}
async function storedFileFill(session:R7Session){return session.cdp.evaluate<boolean>(`(()=>{${domCtx}const raw=win.SliderChartEditor.registry.getStorage().getItem('slider_theme');const theme=JSON.parse(raw);const value=theme?.colorScheme?.defaults?.solid?.colors?.[0]?.fromTable;if(typeof value!=='boolean')throw new Error('TESTABILITY_GAP: stored fromTable отсутствует');return value;})()`);}
async function editNative(session:R7Session,row:number,column:number,formula:string){
 if(!(session.cdp instanceof CdpClient))throw new Error("Требуется native CDP");
 await waitSpreadsheetReady(session,row,column,false);
 let p:{x:number;y:number}|undefined,previous:{x:number;y:number}|null=null;
 let geometry:unknown;
 // Открытая панель ещё может менять layout: размеры sheet уже готовы,
 // но B2 пока перекрыта или находится за нижним краем native viewport.
 // Ждём реальный устойчивый hit; API selection/scroll не заменяет mouse input.
 try{await expect.poll(async()=>{
 const target=await session.cdp.evaluate<{point:{x:number;y:number}|null;geometry:unknown}>(`(()=>{${context}
 const file=win.luckysheet.getLuckysheetfile().find(x=>x.index===win.luckysheet.getSheet().index),cols=file.visibledatacolumn,rows=file.visibledatarow;
 const roots=[...doc.querySelectorAll('#luckysheet-cell-main')].filter(qaVisible);if(roots.length!==1)throw new Error('TESTABILITY_GAP: неоднозначный active cell viewport');const main=roots[0],r=main.getBoundingClientRect();
 if(![cols?.[${column}],rows?.[${row}]].every(Number.isFinite))throw new Error('TESTABILITY_GAP: cell cumulative dimensions');
 const x=r.x+((cols[${column-1}]??0)+cols[${column}])/2-main.scrollLeft,y=r.y+((rows[${row-1}]??0)+rows[${row}])/2-main.scrollTop,hit=doc.elementFromPoint(x,y);
 const geometry={cell:{row:${row},column:${column},x,y},main:{x:r.x,y:r.y,width:r.width,height:r.height,scrollLeft:main.scrollLeft,scrollTop:main.scrollTop},viewport:{width:win.innerWidth,height:win.innerHeight},hit:hit?{tag:hit.tagName,id:hit.id,classes:String(hit.className??'').slice(0,150)}:null};
 if(x<=Math.max(0,r.left)||x>=Math.min(win.innerWidth,r.right)||y<=Math.max(0,r.top)||y>=Math.min(win.innerHeight,r.bottom)||!hit||(!main.contains(hit)&&hit.tagName!=='CANVAS'))return{point:null,geometry};
 try{return{point:qaWindowPoint(x,y),geometry};}catch(error){if(!String(error).includes('native point перекрыт вне plugin'))throw error;return{point:null,geometry:{...geometry,reason:String(error)}};}})()`);
 geometry=target.geometry;p=target.point??undefined;const stable=p!==undefined&&previous!==null&&Math.abs(p.x-previous.x)<.5&&Math.abs(p.y-previous.y)<.5;previous=p??null;return stable;
 },{timeout:15000,intervals:[100,250,500],message:'TESTABILITY_GAP: B2 имеет устойчивый реальный native hit после открытия панели'}).toBe(true);
 }finally{await test.info().attach('CF-native-cell-geometry',{body:Buffer.from(JSON.stringify({row,column,point:p,geometry})),contentType:'application/json'});}
 if(!p)throw new Error('TESTABILITY_GAP: cell target не подтверждён');
 await session.cdp.dispatchMouseClick(p.x,p.y);
 await expect.poll(()=>session.cdp.evaluate(`(()=>{${context}return win.luckysheet.getRange().map(r=>({row:r.row,column:r.column}));})()`),{timeout:15000,message:'Native single click выбрал exact целевую ячейку до редактирования'}).toEqual([{row:[row,row],column:[column,column]}]);
 await test.info().attach('CF-native-edit-cell',{body:Buffer.from(JSON.stringify({row,column,point:p})),contentType:'application/json'});
 await session.cdp.dispatchMouseMove(p.x,p.y);
 for(const type of ['mousePressed','mouseReleased'])await session.cdp.call('Input.dispatchMouseEvent',{type,x:p.x,y:p.y,button:'left',buttons:type==='mousePressed'?1:0,clickCount:2});
 // Native double click уже открыл редактирование. После warning OK фокус
 // может остаться на dialog/body: видимость редактора и фокус — разные условия.
 await expect.poll(async()=>session.cdp.evaluate<boolean>(`(()=>{${context}
 const ok=[...doc.querySelectorAll('dialog[open] button')].find(x=>/^(ок|ok)$/i.test(x.textContent.trim()));
 const input=doc.querySelector('#luckysheet-input-box'),r=input?.getBoundingClientRect();
 return !!ok||!!(r?.width&&r.height&&Number.parseFloat(input.style.top)>0);})()`),{timeout:15000}).toBe(true);
 const warning=await session.cdp.evaluate<boolean>(`(()=>{${context}return !![...doc.querySelectorAll('dialog[open] button')].find(x=>/^(ок|ok)$/i.test(x.textContent.trim()));})()`);
 if(warning){await nativeElement(session,`[...doc.querySelectorAll('dialog[open] button')].find(e=>/^(ок|ok)$/i.test(e.textContent.trim()))`);}
 await expect.poll(async()=>session.cdp.evaluate<boolean>(`(()=>{${context}
 const input=doc.querySelector('#luckysheet-input-box'),rich=doc.querySelector('#luckysheet-rich-text-editor'),r=input?.getBoundingClientRect(),e=rich?.getBoundingClientRect();
 return !!(rich instanceof win.HTMLElement&&rich.isContentEditable&&input instanceof win.HTMLElement&&r?.width&&r.height&&e?.width&&e.height&&Number.parseFloat(input.style.top)>0);
 })()`),{timeout:15000,message:'Открытый native contenteditable видим после warning'}).toBe(true);
 const editPoint=await session.cdp.evaluate<{x:number;y:number}>(`(()=>{${context}
 const rich=doc.querySelector('#luckysheet-rich-text-editor'),r=rich.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2,hit=doc.elementFromPoint(x,y);if(!qaVisible(rich)||!hit||(hit!==rich&&!rich.contains(hit)))throw new Error('TESTABILITY_GAP: rich editor native hit');return qaWindowPoint(x,y);})()`);
 // Только native click/keyboard: не используем focus(), Range или DOM selection.
 await session.cdp.dispatchMouseClick(editPoint.x,editPoint.y);
 await expect.poll(async()=>session.cdp.evaluate<boolean>(`(()=>{${context}return !!doc.activeElement?.isContentEditable;})()`),
 {timeout:10000,message:'Native click фокусирует contenteditable, без проверки конкретного id'}).toBe(true);
 const focus=await session.cdp.evaluate(`(()=>{${context}const active=doc.activeElement;return{id:active?.id,className:active?.className,isContentEditable:active?.isContentEditable};})()`);
 for(const type of ['keyDown','keyUp'])await session.cdp.call('Input.dispatchKeyEvent',{type,key:'a',code:'KeyA',windowsVirtualKeyCode:65,modifiers:2});
 await session.cdp.insertText(formula);await session.cdp.dispatchEnter();
 return focus;
}
async function waitSpreadsheetReady(session:R7Session,row:number,column:number,overlay:boolean){
 await expect.poll(async()=>session.cdp.evaluate<boolean>(`(()=>{${ctx}
 const sheet=win.luckysheet,current=sheet?.getSheet?.(),files=sheet?.getLuckysheetfile?.();
 const file=files?.find(x=>String(x.index)===String(current?.index))??files?.[0];
 const cols=file?.visibledatacolumn,rows=file?.visibledatarow;
 const main=doc.querySelector('#luckysheet-cell-main'),canvas=doc.querySelector('#luckysheetTableContent'),r=main?.getBoundingClientRect(),c=canvas?.getBoundingClientRect();
 if(!Array.isArray(cols)||!Array.isArray(rows)||cols.length<=${column}||rows.length<=${row})return false;
 if(![cols[0],cols[1],cols[${column}],rows[0],rows[1],rows[${row}]].every(Number.isFinite))return false;
 if(!(cols[1]>cols[0])||!(rows[1]>rows[0])||!r?.width||!r.height||!c?.width||!c.height)return false;
 const loader=[...doc.querySelectorAll('img[alt="ожидайте..."]')].some(x=>{const r=x.getBoundingClientRect(),s=win.getComputedStyle(x);return r.width>0&&r.height>0&&s.display!=='none'&&s.visibility!=='hidden';});
 if(loader)return false;
 if(${overlay}){
  const visible=[...doc.querySelectorAll('.selection-container')].filter(x=>{const r=x.getBoundingClientRect();return r.width>0&&r.height>0;});
  if(visible.length!==1)return false;
  const element=visible[0],box=element.getBoundingClientRect();
  if(win.getComputedStyle(element).cursor!=='move')return false;
  const hit=doc.elementFromPoint(box.x+Math.min(20,box.width/2),box.y+Math.min(10,box.height/2));
  if(!hit||!element.contains(hit))return false;
 }
 return true;})()`),{timeout:20000,intervals:[100,250,500],message:'Luckysheet layout и доступный native overlay готовы'}).toBe(true);
}

const domCtx = `const outer=document.querySelector('iframe[name="frameEditor"]'),frame=outer.contentDocument.querySelector('iframe[name="pluginFrameEditor"]'),win=frame.contentWindow,doc=frame.contentDocument;`;
const ctx = domCtx + `const controller=win.SliderChartEditor.registry.getEditorController().getChartController(),data=controller.currentChartData,chart=controller.currentChart;`;
const lastTooltipTargets = new WeakMap<R7Session, { index: number; text: string }>();
const RED = [255, 0, 0], GREEN = [0, 176, 80];
const cases = [
  { operator: "lessThan" as const, operands: [5], steps: [4.999, 5, 5.001], colors: [RED, GREEN, GREEN] },
  { operator: "notEqual" as const, operands: [5], steps: [4.999, 5, 5.001, 5, 4.999], colors: [RED, GREEN, RED, GREEN, RED] },
  { operator: "notBetween" as const, operands: [4, 6], steps: [3.999, 4, 5, 6, 6.001, 6, 3.999], colors: [RED, GREEN, GREEN, GREEN, RED, GREEN, RED] }
];
for (const item of cases) test(`28904: ${item.operator} import, native value и сброс CF`, async () => {
  test.setTimeout(300_000);
  const options = loadR7Options(); test.skip(!options.enabled, "Р‑7 выключен");
  await mkdir(options.artifactRoot, { recursive: true });
  const stem = path.join(options.artifactRoot, `conditional-rule-transitions-${item.operator}-${Date.now()}`), file = stem + ".pptx", source = stem + ".xlsx";
  const evidence: Record<string, unknown> = { taskId: 28904, operator: item.operator, phase: "fixture", status: "running", sourcePayloadLineage: "UNKNOWN", scope: "HYBRID_NATIVE_BUSINESS_PICKER_FIXTURE; native import range/apply и cell input; controlled OS picker; raster table+chart; persistence NOT_RUN", observations: [] };
  let session: R7Session | undefined, restoreSetting: boolean | undefined;
  try {
    evidence.fixture = await fixture(source, item.operator, item.operands, item.steps[0]!);
    const sourceHash = createHash("sha256").update(await readFile(source)).digest("hex");
    await createBlankPresentation(file); session = await new R7Application(options).openPresentation(file);
    const slider = new SliderDiagramDriver(session.cdp);
    // Создание — существующий fixture seam. Проверяемая import/edit цепочка native.
    await slider.openSliderTab(); await slider.openCreateChart();
    restoreSetting = await storedFileFill(session); await setFileFill(session, true);
    await slider.selectChartType("bar"); await slider.createChart();
    await slider.setData([[null, "К1", "К2", "К3"], ["QA", 3.999, 7, 8]]);
    await session.cdp.evaluate(`(()=>{${ctx}data.contexts.style.useGradient=false;controller.update();})()`);
    evidence.phase = "native-import";
    await addRange(session, source, 3, "apply");
    // Панель данных открывается реальным кликом.
    const panelOpen = await session.cdp.evaluate<boolean>(`(()=>{${ctx}return doc.querySelector('button.panel_button')?.classList.contains('selected')===true;})()`);
    if (!panelOpen) await nativeElement(session, "doc.querySelector('button.panel_button')");
    for (let index = 0; index < item.steps.length; index++) {
      const value = item.steps[index]!, color = item.colors[index]!;
      evidence.phase = index ? `native-value-${value}-${index}` : "initial-import";
      if (index) await editNative(session, 1, 1, String(value));
      // Штатная панель откладывает обновление chart до display transition.
      // Реальный pointerdown на chart, затем native повторное открытие данных.
      await nativeElement(session, "doc.querySelector('[data-is-chart]')");
      await expect.poll(() => session!.cdp.evaluate<boolean>(`(()=>{${ctx}return doc.querySelector('button.panel_button')?.classList.contains('selected')===true;})()`), { timeout: 10_000 }).toBe(false);
      await nativeElement(session, "doc.querySelector('button.panel_button')");
      // Evidence записывается до product assertions: отсутствие rule не означает
      // проверенный reset, а неверный initial fill не должен исчезнуть из receipt.
      const beforeAssertion = await readCf(session);
      (evidence.observations as unknown[]).push({ stage: "before-assert", index, value, expectedRgb: color, actual: beforeAssertion });
      await expect.poll(async () => (await readCf(session!)).values, { timeout: 20_000, message: "Chart получил numeric значение после native ввода" }).toEqual([[value, 7, 8]]);
      await expect.poll(async () => { const s = await readCf(session!); return { count: uniqueRules(s.rules).length, chart: rasterMatches(s.chartPixels[0], color), table: rasterMatches(s.tablePixel, color, 255) }; }, { timeout: 12_000, message: "Literal RGB±3: CF true→false→true, exact unique rule, table и actual chart" }).toEqual({ count: 1, chart: true, table: true });
      const actual = await readCf(session);
      (evidence.observations as unknown[]).push({ value, expectedRgb: color, actual });
      expect(actual.chartPixels.slice(1).map(pixel => rasterMatches(pixel, GREEN)), "Соседи вне CF sqref сохраняют base green RGB±3 и видимый alpha").toEqual([true, true]);
      expect(uniqueRules(actual.rules)).toEqual([{ type: "default", cellrange: [{ row: [1, 1], column: [1, 1] }], format: { textColor: null, cellColor: "#FF0000" }, conditionName: item.operator, conditionRange: [], conditionValue: item.operands, priority: 1 }]);
      expect(createHash("sha256").update(await readFile(source)).digest("hex"), "Native local editing не изменяет XLSX source").toBe(sourceHash);
    }
    evidence.status = "passed";
  } catch (error) {
    evidence.status = "failed"; evidence.error = String(error);
    if (session) { try { evidence.failureState = await readCf(session); } catch (probe) { evidence.failureProbe = String(probe); } }
    throw error;
  } finally {
    if (session && restoreSetting !== undefined) try {
      const slider = new SliderDiagramDriver(session.cdp); await slider.saveChart(); await slider.openCreateChart(); await setFileFill(session, restoreSetting); evidence.settingRestored = true;
    } catch (error) { evidence.restoreError = String(error); }
    await writeFile(stem + ".json", JSON.stringify(evidence, null, 2));
    await session?.close({ save: false });
    expect(evidence.restoreError, "Fixture global setting восстановлен").toBeUndefined();
  }
});
async function fixture(file: string, operator: "notEqual" | "notBetween" | "lessThan", operands: number[], initial: number) {
  const wb = new ExcelJS.Workbook(), ws = wb.addWorksheet("Источник");
  ws.addRow([null, "К1", "К2", "К3"]); ws.addRow(["QA", initial, 7, 8]);
  for (const address of ["B2", "C2", "D2"]) ws.getCell(address).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF00B050" } };
  await wb.xlsx.writeFile(file);
  const zip = (await unzipArchive(await readFile(file)));
  let sheet = strFromU8(zip["xl/worksheets/sheet1.xml"]!), styles = strFromU8(zip["xl/styles.xml"]!);
  // ExcelJS typings не перечисляют negative operators: записываем точный OOXML,
  // не выдаём неизвестную библиотечную интерпретацию за тестовый контракт.
  const dxf = '<dxf><fill><patternFill patternType="solid"><fgColor rgb="FFFF0000"/><bgColor indexed="64"/></patternFill></fill></dxf>';
  if (!/<dxfs count="0"\s*\/>/.test(styles)) throw new Error("FIXTURE_INVALID: ожидается пустой dxfs исходного собственного workbook");
  styles = styles.replace(/<dxfs count="0"\s*\/>/, '<dxfs count="1">' + dxf + '</dxfs>');
  const rule = `<conditionalFormatting sqref="B2"><cfRule type="cellIs" dxfId="0" priority="1" operator="${operator}">${operands.map(v => `<formula>${v}</formula>`).join("")}</cfRule></conditionalFormatting>`;
  sheet = sheet.replace('</sheetData>', '</sheetData>' + rule);
  zip["xl/worksheets/sheet1.xml"] = strToU8(sheet); zip["xl/styles.xml"] = strToU8(styles);
  await writeFile(file, (await zipArchive(zip)));
  expect(sheet).toContain('sqref="B2"'); expect(sheet).toContain(`operator="${operator}"`); expect(sheet).toContain('type="cellIs"');
  expect(sheet.match(/<conditionalFormatting\b/g)).toHaveLength(1);
  for (const operand of operands) expect(sheet).toContain(`<formula>${operand}</formula>`);
  expect(styles).toContain('rgb="FFFF0000"'); expect(styles).toContain('rgb="FF00B050"');
  expect(Number(sheet.match(/<c r="B2"[^>]*><v>([^<]+)<\/v>/)?.[1])).toBe(initial);
  return { operator, operands, initial, sqref: "B2", priority: 1, base: "00B050", rule: "FF0000", xmlHash: createHash("sha256").update(sheet).digest("hex") };
}
type CfState = { values: unknown[][]; rules: Array<Record<string, unknown>>; chartPixels: number[][]; tablePixel: number[] };
function uniqueRules(rules: Array<Record<string, unknown>>) {
  // Только exact structural duplicates; semantic/operator/range различия не скрываются.
  const canonical = (value: unknown): unknown => Array.isArray(value) ? value.map(canonical) : value !== null && typeof value === "object" ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => [key, canonical(child)])) : value;
  return [...new Map(rules.map(rule => [JSON.stringify(canonical(rule)), rule])).values()];
}
function rasterMatches(actual: number[] | undefined, expected: number[], alpha?: number): boolean {
  // Opacity не является behavior28904: chart должен быть видим, raw alpha сохраняется.
  return !!actual && actual.length === 4 && actual[3]! > 0 && (alpha === undefined || Math.abs(actual[3]! - alpha) <= 3) && expected.every((value, index) => Math.abs(actual[index]! - value) <= 3);
}
async function readCf(session: R7Session): Promise<CfState> {
  return session.cdp.evaluate(`(()=>{${ctx}const sheet=win.luckysheet.getSheet(),file=win.luckysheet.getLuckysheetfile().find(f=>f.index===sheet.index),main=doc.querySelector('#luckysheet-cell-main'),table=doc.querySelector('#luckysheetTableContent'),rows=file.visibledatarow,cols=file.visibledatacolumn;if(!main||!table||!rows||!cols)throw new Error('TESTABILITY_GAP: readonly table raster geometry');const m=main.getBoundingClientRect(),r=table.getBoundingClientRect(),sx=m.x+cols[0]+(cols[1]-cols[0])*.15-main.scrollLeft,sy=m.y+rows[0]+(rows[1]-rows[0])*.5-main.scrollTop,x=(sx-r.x)*table.width/r.width,y=(sy-r.y)*table.height/r.height;if(!r.width||!r.height||x<0||y<0||x>=table.width||y>=table.height)throw new Error('TESTABILITY_GAP: table pixel bounds/scaling');const tablePixel=[...table.getContext('2d').getImageData(Math.floor(x),Math.floor(y),1,1).data];const pixels=[0,1,2].map(i=>{const e=chart.getDatasetMeta(0)?.data[i];if(!e||e.skip)throw new Error('TESTABILITY_GAP: actual bar absent');return[...chart.ctx.getImageData(Math.floor(e.x*chart.canvas.width/chart.width),Math.floor((e.y+e.base)/2*chart.canvas.height/chart.height),1,1).data];});return{values:data.datasets.map(d=>d.values),rules:file.luckysheet_conditionformat_save??[],chartPixels:pixels,tablePixel};})()`);
}
