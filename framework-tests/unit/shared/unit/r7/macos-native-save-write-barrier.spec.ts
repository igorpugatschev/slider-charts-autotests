import {test,expect} from "@playwright/test";
import path from "node:path";
import {runNativeSaveWriteBarrier,type NativeSaveWriteDependencies,type NativeSaveFileMetadata} from "../../../../../src/r7/macos/native-save-write-barrier.js";
function setup(){
 const root=path.resolve('artifacts/owned'),file=path.join(root,'own.pptx');
 const state={time:0,modified: true as unknown,actionCalls:0,reads:0,guards:0,sleeps:[] as number[],writeAt:20500,metadata:{canonicalPath:file,isFile:true,isSymlink:false,mtimeNs:100n,size:1000n} satisfies NativeSaveFileMetadata};
 const deps:NativeSaveWriteDependencies={async assertOwner(){state.guards++;},async readModified(){return state.modified;},async readMetadata(){state.reads++;return{...state.metadata,mtimeNs:state.time>=state.writeAt?101n:state.metadata.mtimeNs};},async action(){state.actionCalls++;},now(){return state.time;},async sleep(ms){state.sleeps.push(ms);state.time+=ms;}};
 return{state,deps,options:{documentPath:file,artifactRoot:root}};
}
test('Mac Save delayed20.5s observe write без semantic PASS и повторного Save',async()=>{
 const {state,deps,options}=setup();const receipt=await runNativeSaveWriteBarrier(options,deps);expect(receipt).toMatchObject({status:'WRITE_OBSERVED',elapsedMs:20500,modifiedBefore:true,eligibilityReason:'MODIFIED_TRUE',baseline:{mtimeNs:'100',size:'1000'},observed:{mtimeNs:'101',size:'1000'}});expect(state.actionCalls).toBe(1);expect(receipt.ownerChecks).toBe(state.guards);expect(receipt.ownerChecks).toBeGreaterThanOrEqual(receipt.probeCount*2);expect(JSON.stringify(receipt)).not.toContain('PASS');
});
for(const modified of [false,null,undefined,'true',1])test('Mac Save false/unknown не включает polling: '+String(modified),async()=>{
 const {state,deps,options}=setup();state.modified=modified;const result=await runNativeSaveWriteBarrier(options,deps);expect(result.status).toBe(modified===false?'NOT_APPLICABLE':'UNKNOWN');expect(result.probeCount).toBe(0);expect(state.reads).toBe(1);expect(state.sleeps).toEqual([]);expect(state.actionCalls).toBe(1);
});
test('Mac Save throwing modified getter unknown, owner/native action ошибки не подавляются',async()=>{
 const first=setup();first.deps.readModified=async()=>{throw new Error('getter-error');};expect(await runNativeSaveWriteBarrier(first.options,first.deps)).toMatchObject({status:'UNKNOWN',eligibilityReason:'GETTER_FAILED',probeCount:0});
 for(const stage of ['owner','action']){const {state,deps,options}=setup(),failure=new Error(stage);if(stage==='owner')deps.assertOwner=async()=>{throw failure;};else deps.action=async()=>{throw failure;};await expect(runNativeSaveWriteBarrier(options,deps)).rejects.toBe(failure);expect(state.sleeps).toEqual([]);}
});
test('Mac Save граница60s включена, overflow не наблюдается',async()=>{
 for(const time of [60000,60001,Infinity]){const {state,deps,options}=setup();state.writeAt=time;const receipt=await runNativeSaveWriteBarrier(options,deps);expect(receipt.status).toBe(time===60000?'WRITE_OBSERVED':'TIMED_OUT');expect(receipt.elapsedMs).toBe(60000);expect(state.time).toBe(60000);expect(state.actionCalls).toBe(1);}
});
test('Mac Save action time входит в60s budget',async()=>{
 const {state,deps,options}=setup();state.writeAt=Infinity;deps.action=async()=>{state.actionCalls++;state.time=10550;};const receipt=await runNativeSaveWriteBarrier(options,deps);expect(receipt).toMatchObject({status:'TIMED_OUT',elapsedMs:60000,actionElapsedMs:10550});expect(state.sleeps.at(-1)).toBe(200);
});
test('Mac Save baseline должен существовать до action, original ENOENT сохранён',async()=>{
 const {state,deps,options}=setup(),failure=Object.assign(new Error('missing'),{code:'ENOENT'});deps.readMetadata=async()=>{throw failure;};await expect(runNativeSaveWriteBarrier(options,deps)).rejects.toBe(failure);expect(state.actionCalls).toBe(0);
});
test('Mac Save atomic rename ENOENT retriable только после action',async()=>{
 const {state,deps,options}=setup(),read=deps.readMetadata;deps.readMetadata=async file=>{if(state.actionCalls&&state.time<500)throw Object.assign(new Error('rename'),{code:'ENOENT'});return read(file);};state.writeAt=500;expect(await runNativeSaveWriteBarrier(options,deps)).toMatchObject({status:'WRITE_OBSERVED',elapsedMs:500,missingProbes:2});
});
test('Mac Save persistent ENOENT timeout bounded и guard ENOENT не retriable',async()=>{
 const first=setup(),read=first.deps.readMetadata;first.deps.readMetadata=async file=>{if(first.state.actionCalls)throw Object.assign(new Error('rename'),{code:'ENOENT'});return read(file);};expect(await runNativeSaveWriteBarrier(first.options,first.deps)).toMatchObject({status:'TIMED_OUT',elapsedMs:60000});
 const second=setup(),failure=Object.assign(new Error('owner-missing'),{code:'ENOENT'});second.deps.assertOwner=async()=>{if(second.state.actionCalls)throw failure;};await expect(runNativeSaveWriteBarrier(second.options,second.deps)).rejects.toBe(failure);expect(second.state.sleeps).toEqual([]);
});
test('Mac Save symlink/canonical mismatch/nonfile/zero-size отклоняются до action',async()=>{
 for(const change of [{isSymlink:true},{canonicalPath:path.resolve('outside.pptx')},{isFile:false},{size:0n}]){const {state,deps,options}=setup();Object.assign(state.metadata,change);await expect(runNativeSaveWriteBarrier(options,deps)).rejects.toThrow('METADATA_UNSAFE');expect(state.actionCalls).toBe(0);}
});
test('Mac Save owner/path/symlink change во время polling не принимается за write',async()=>{
 for(const stage of ['owner','path','symlink']){const {state,deps,options}=setup();state.writeAt=Infinity;const failure=new Error('OWNER_REUSED');if(stage==='owner')deps.assertOwner=async()=>{if(state.time>=250)throw failure;};else{const read=deps.readMetadata;deps.readMetadata=async file=>{const value=await read(file);if(state.time>=250){if(stage==='path')value.canonicalPath+='changed';else value.isSymlink=true;}return value;};}await expect(runNativeSaveWriteBarrier(options,deps)).rejects.toThrow(stage==='owner'?'OWNER_REUSED':'METADATA_UNSAFE');expect(state.time).toBe(250);}
});
test('Mac Save size change observable, unchanged/timestamp regression не write',async()=>{
 const first=setup();first.state.writeAt=Infinity;first.deps.action=async()=>{first.state.metadata.size=1001n;};expect((await runNativeSaveWriteBarrier(first.options,first.deps)).status).toBe('WRITE_OBSERVED');
 const second=setup();second.state.writeAt=Infinity;second.deps.action=async()=>{second.state.metadata.mtimeNs=99n;};expect((await runNativeSaveWriteBarrier(second.options,second.deps)).status).toBe('TIMED_OUT');
});
test('Mac Save file outside root/relative path запрещены',async()=>{
 for(const documentPath of ['relative.pptx',path.resolve('outside.pptx')]){const {state,deps,options}=setup();options.documentPath=documentPath;await expect(runNativeSaveWriteBarrier(options,deps)).rejects.toThrow('PATH_NOT_OWNED');expect(state.actionCalls).toBe(0);}
});

test('Mac Save baseline snapshot не меняется вместе с injected metadata object',async()=>{
 const {state,deps,options}=setup();state.writeAt=Infinity;deps.readMetadata=async()=>state.metadata;deps.action=async()=>{state.metadata.size=1001n;};expect(await runNativeSaveWriteBarrier(options,deps)).toMatchObject({status:'WRITE_OBSERVED',baseline:{size:'1000'},observed:{size:'1001'}});
});
test('Mac Save unknown symlink status failclosed и unhandled FS error оригинален',async()=>{
 const first=setup();first.deps.readMetadata=async()=>({...first.state.metadata,isSymlink:undefined} as unknown as NativeSaveFileMetadata);await expect(runNativeSaveWriteBarrier(first.options,first.deps)).rejects.toThrow('METADATA_UNSAFE');expect(first.state.actionCalls).toBe(0);
 const second=setup(),read=second.deps.readMetadata,failure=Object.assign(new Error('permission denied'),{code:'EACCES'});second.deps.readMetadata=async file=>{if(second.state.actionCalls)throw failure;return read(file);};await expect(runNativeSaveWriteBarrier(second.options,second.deps)).rejects.toBe(failure);
});
test('Mac Save invalid/backwards/nonadvancing clock не создаёт бесконечный polling',async()=>{
 const first=setup();first.deps.now=()=>NaN;await expect(runNativeSaveWriteBarrier(first.options,first.deps)).rejects.toThrow('CLOCK_INVALID');expect(first.state.actionCalls).toBe(0);
 const second=setup();second.deps.action=async()=>{second.state.time=-1;};await expect(runNativeSaveWriteBarrier(second.options,second.deps)).rejects.toThrow('CLOCK_INVALID');
 const third=setup();third.deps.sleep=async()=>{};await expect(runNativeSaveWriteBarrier(third.options,third.deps)).rejects.toThrow('CLOCK_NOT_ADVANCING');
});

test('Mac Save post-metadata owner ENOENT не становится atomic rename retry',async()=>{
 const {state,deps,options}=setup(),failure=Object.assign(new Error('owner-gone-after-metadata'),{code:'ENOENT'});
 state.writeAt=0;let changedAfterProbe=false;const read=deps.readMetadata;
 deps.readMetadata=async file=>{const value=await read(file);if(state.actionCalls)changedAfterProbe=true;return value;};
 deps.assertOwner=async()=>{if(changedAfterProbe)throw failure;};
 await expect(runNativeSaveWriteBarrier(options,deps)).rejects.toBe(failure);
 expect(state.actionCalls).toBe(1);expect(state.sleeps).toEqual([]);
});
