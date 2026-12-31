import {createServer, type IncomingMessage, type ServerResponse} from 'node:http';
import {randomBytes} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {parseRegressionPlan, runRegressionPlan, type PlanEvent, type RegressionPlan} from './regression-plan.js';

type RegressionResult=Awaited<ReturnType<typeof runRegressionPlan>>;
type RunOptions=Parameters<typeof runRegressionPlan>[0];
export interface ProjectUiOptions {
 root:string;
 plan:RegressionPlan;
 artifactRoot?:string;
 execute?:(options:RunOptions)=>Promise<RegressionResult>;
}
interface UiState {
 phase:'IDLE'|'RUNNING'|'COMPLETED'|'ERROR';
 plan:{version:1;concurrency:number;jobs:Pick<RegressionPlan['jobs'][number],'id'|'dependsOn'|'resources'|'native'>[]};
 events:PlanEvent[];
 droppedEvents:number;
 result?:RegressionResult;
 error?:string;
}

function send(response:ServerResponse,status:number,value:unknown):void {
 response.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'});
 response.end(JSON.stringify(value));
}
async function readEmptyObject(request:IncomingMessage):Promise<void> {
 const chunks:Buffer[]=[];let bytes=0;
 for await (const chunk of request) {
  const data=Buffer.isBuffer(chunk)?chunk:Buffer.from(chunk as string);bytes+=data.length;
  if(bytes>2048)throw Error('BODY_TOO_LARGE');chunks.push(data);
 }
 const value:unknown=JSON.parse(Buffer.concat(chunks).toString('utf8'));
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length)throw Error('EMPTY_OBJECT_REQUIRED');
}
interface HttpContext {
 origin:string;html:string;nonce:string;snapshot:()=>UiState;
 isClosing:()=>boolean;isRunning:()=>boolean;start:()=>void;
}
function serveGet(request:IncomingMessage,response:ServerResponse,context:HttpContext):boolean {
 if(request.method!=='GET')return false;
 if(request.url==='/'){
  response.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff','content-security-policy':`default-src 'none'; script-src 'nonce-${context.nonce}'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'`});response.end(context.html);return true;
 }
 if(request.url==='/api/state'){send(response,200,context.snapshot());return true;}
 return false;
}
async function startRequest(request:IncomingMessage,response:ServerResponse,context:HttpContext):Promise<void> {
 if(request.headers.origin!==context.origin||request.headers['x-session-nonce']!==context.nonce){send(response,403,{error:'SESSION_REJECTED'});return;}
 if(!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(request.headers['content-type']??'')){send(response,415,{error:'JSON_REQUIRED'});return;}
 try{await readEmptyObject(request);}catch(error){const tooLarge=String(error).includes('BODY_TOO_LARGE');send(response,tooLarge?413:400,{error:tooLarge?'BODY_TOO_LARGE':'EMPTY_OBJECT_REQUIRED'});return;}
 if(context.isClosing()){send(response,503,{error:'CLOSING'});return;}
 if(context.isRunning()){send(response,409,{error:'RUN_ACTIVE'});return;}
 context.start();send(response,202,{phase:'RUNNING'});
}
async function handleRequest(request:IncomingMessage,response:ServerResponse,context:HttpContext):Promise<void> {
 if(request.headers.host!==new URL(context.origin).host){send(response,403,{error:'HOST_REJECTED'});return;}
 if(serveGet(request,response,context))return;
 if(request.method!=='POST'||request.url!=='/api/start'){send(response,404,{error:'NOT_FOUND'});return;}
 await startRequest(request,response,context);
}
async function waitForClose(stopped:Promise<void>,active:Promise<void>|undefined):Promise<void> {
 const results=await Promise.allSettled([stopped,active]);
 const errors=results.flatMap(result=>result.status==='rejected'?[result.reason as unknown]:[]);
 if(errors.length)throw new AggregateError(errors,'UI_CLOSE_FAILED');
}

/** Локальный GUI запускает только заранее проверенный план; HTTP не задаёт команды и пути. */
export async function startProjectUi(options:ProjectUiOptions) {
 const plan=structuredClone(parseRegressionPlan(options.plan));
 const preview:UiState['plan']={version:plan.version,concurrency:plan.concurrency,jobs:plan.jobs.map(({id,dependsOn,resources,native})=>({id,dependsOn,resources,native}))};
 const nonce=randomBytes(32).toString('hex');
 const html=(await readFile(new URL('../ui/index.html',import.meta.url),'utf8')).replaceAll('__SESSION_NONCE__',nonce);
 let state:UiState={phase:'IDLE',plan:preview,events:[],droppedEvents:0};
 let active:Promise<void>|undefined;let closing=false;let closingPromise:Promise<void>|undefined;let url='';
 const execute=options.execute??runRegressionPlan;
 const progress=(event:PlanEvent):void=>{
  state.events.push(event);if(state.events.length>500){state.events.shift();state.droppedEvents++;}
 };
 const start=():void=>{
  state={phase:'RUNNING',plan:preview,events:[],droppedEvents:0};
  active=Promise.resolve().then(()=>execute({root:options.root,plan:structuredClone(plan),...(options.artifactRoot?{artifactRoot:options.artifactRoot}:{}),onProgress:progress})).then(
   result=>{state.result=result;state.phase='COMPLETED';},
   error=>{state.error=String(error);state.phase='ERROR';}
  ).finally(()=>{active=undefined;});
 };
 const snapshot=():UiState=>structuredClone(state);
 const server=createServer((request,response)=>{
  handleRequest(request,response,{origin:url.slice(0,-1),html,nonce,snapshot,isClosing:()=>closing,isRunning:()=>Boolean(active),start}).catch(error=>{if(!response.headersSent)send(response,500,{error:String(error)});else response.destroy();});
 });
 await new Promise<void>((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',()=>{server.off('error',reject);resolve();});});
 const address=server.address();if(!address||typeof address==='string')throw Error('UI_ADDRESS_UNAVAILABLE');url=`http://127.0.0.1:${address.port}/`;
 return {
  url,snapshot,
  async waitForIdle():Promise<void>{await active;},
  close():Promise<void>{
   if(closingPromise)return closingPromise;closing=true;
   const stopped=new Promise<void>((resolve,reject)=>{server.close(error=>{if(error)reject(error);else resolve();});});
   closingPromise=waitForClose(stopped,active);return closingPromise;
  }
 };
}
