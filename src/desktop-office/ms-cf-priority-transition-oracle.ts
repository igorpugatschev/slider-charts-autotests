/** Локальная перестановка правил; не oracle корректности импорта Excel CF. */
export type PriorityStage='baseline'|'cancel'|'confirm'|'restarted';
export type PriorityProvenance={chartId:string;sourceSha256:string;values:(number|null)[][];fromTable:unknown;links:{type:string;path:string;sheet:string;range:string}[]};
export type PriorityVerdict={controlsRaster:'NOT_ATTESTED';status:'PASS'|'FAIL'|'TEST_PRECONDITION';issues:string[]};
const stages:PriorityStage[]=['baseline','cancel','confirm','restarted'];
const targets=[12,13,14];
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- Динамический capture JSON; обязательные поля квалифицируются ниже.
type Obj=Record<string,any>; // Проверяется на границе unknown; product API не вызывается.
function object(x:unknown):Obj{if(!x||typeof x!=='object'||Array.isArray(x))throw Error('object');return x as Obj;}
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
const hex=(x:unknown)=>typeof x==='string'&&/^#[0-9A-F]{6}$/i.test(x);
const linkIdentity=(links:Obj[])=>links.map(x=>({type:x.type,path:x.path,sheet:x.sheet,range:x.range}));
const flags=(datasets:Obj[])=>datasets.map(d=>d.colors.map((c:Obj)=>c.colors.map((p:Obj)=>p.fromTable??null)));
function qualify(value:unknown,p:PriorityProvenance):Obj{
 const r=object(value),m=object(r.model),o=object(r.origin),canvas=object(r.canvas);
 if(r.directUnchanged!==true||m.id!==p.chartId||r.sourceSha256!==p.sourceSha256||o.datasetIndex!==0||o.isSystem!==false||o.visible!==true||o.unique!==true)throw Error('identity/source/primary');
 if(!Array.isArray(m.datasets)||!same(m.datasets.map((d:Obj)=>d.values),p.values)||!same(flags(m.datasets),p.fromTable)||!Array.isArray(m.dataLinks)||!same(linkIdentity(m.dataLinks),p.links))throw Error('values/fromTable/link provenance');
 if(!['width','height','chartWidth','chartHeight'].every(k=>Number.isFinite(canvas[k])&&canvas[k]>0))throw Error('canvas');
 const colors=m.contexts?.colorCells?.colors;if(!Array.isArray(colors)||colors.length!==p.values.length||!colors.every((row:unknown[],i:number)=>Array.isArray(row)&&row.length===p.values[i]!.length&&row.every(c=>c===null||hex(c)))||!same(r.stored,colors[0]))throw Error('stored colors/mirror');
 if(!Array.isArray(r.samples)||r.samples.length!==p.values[0]!.length)throw Error('sample count');
 for(const i of [13]){const hits=r.samples.filter((s:Obj)=>s.i===i);if(hits.length!==1)throw Error('target sample identity');const s=hits[0],g=object(s.geometry),sx=canvas.width/canvas.chartWidth,sy=canvas.height/canvas.chartHeight;
 if(!['left','right','top','bottom'].every(k=>Number.isFinite(g[k]))||!(0<=g.left&&g.left<g.right&&g.right<=canvas.chartWidth&&0<=g.top&&g.top<g.bottom&&g.bottom<=canvas.chartHeight)||!Array.isArray(s.pixels)||s.pixels.length!==3)throw Error('target geometry');
 const coords=new Set<string>();for(const pixel of s.pixels){if(!Number.isInteger(pixel.x)||!Number.isInteger(pixel.y)||!(g.left*sx<pixel.x+.5&&pixel.x+.5<g.right*sx&&g.top*sy<pixel.y+.5&&pixel.y+.5<g.bottom*sy)||!Array.isArray(pixel.rgba)||pixel.rgba.length!==4||!pixel.rgba.every((v:unknown)=>Number.isInteger(v)&&Number(v)>=0&&Number(v)<=255)||pixel.rgba[3]!==255)throw Error('target opaque interior pixel');coords.add(pixel.x+','+pixel.y);}if(coords.size!==3)throw Error('target duplicate probes');
 }
 return r;
}
/** Отсутствующий этап — TEST_PRECONDITION; disk Save проверяется отдельно. */
export function verifyPriorityTransitions(p:PriorityProvenance,snapshots:Partial<Record<PriorityStage,unknown>>):Record<PriorityStage,PriorityVerdict>{
 const result={} as Record<PriorityStage,PriorityVerdict>;let baseline:Obj|undefined;
 try{if(!p.chartId||!/^[a-f0-9]{64}$/i.test(p.sourceSha256)||!p.values.length||!same(targets.map(i=>p.values[0]?.[i]),[2,5,6])||p.fromTable===undefined||!p.links.length)throw Error('expected provenance');baseline=qualify(snapshots.baseline,p);}catch(error){for(const stage of stages)result[stage]={controlsRaster:'NOT_ATTESTED',status:'TEST_PRECONDITION',issues:['baseline/provenance: '+String(error)]};return result;}
 for(const stage of stages){try{const r=qualify(snapshots[stage],p),issues:string[]=[],expected=stage==='baseline'||stage==='cancel'?['#0000FF','#FF0000','#FF0000']:['#0000FF','#0000FF','#FF0000'];
 for(const [n,i] of targets.entries()){if(r.stored[i].toUpperCase()!==expected[n])issues.push('target stored '+i);if(i===13)for(const pixel of r.samples.find((s:Obj)=>s.i===i).pixels){const actual='#'+pixel.rgba.slice(0,3).map((v:number)=>v.toString(16).padStart(2,'0')).join('').toUpperCase();if(actual!==expected[n])issues.push('target raster '+i);}}
 const before=baseline.model.contexts.colorCells.colors,after=r.model.contexts.colorCells.colors;for(let row=0;row<before.length;row++)for(let i=0;i<before[row].length;i++)if(!(row===0&&targets.includes(i))&&!same(before[row][i],after[row][i]))issues.push('unrelated stored '+row+':'+i);
 result[stage]={controlsRaster:'NOT_ATTESTED',status:issues.length?'FAIL':'PASS',issues};}catch(error){result[stage]={controlsRaster:'NOT_ATTESTED',status:'TEST_PRECONDITION',issues:[String(error)]};}}
 return result;
}
