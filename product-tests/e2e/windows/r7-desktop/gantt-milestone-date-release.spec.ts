import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { loadR7Options } from "../../../../src/config/r7-options.js";
import { CdpClient } from "../../../../src/r7/cdp/cdp-client.js";
import { inspectSliderShapes } from "../../../../src/ooxml/pptx-inspector.js";
import { createBlankPresentation } from "../../../../src/presentation/blank-presentation.js";
import { SliderDiagramDriver } from "../../../../src/r7/slider/slider-diagram-driver.js";
import { R7Application, type R7Session } from "../../../../src/r7/windows/r7-application.js";
const context=`const outer=document.querySelector('iframe[name="frameEditor"]');
const frame=outer.contentDocument.querySelector('iframe[name="pluginFrameEditor"]');
const doc=frame.contentDocument,win=frame.contentWindow;
const controller=win.SliderChartEditor.registry.getEditorController().getChartController();
const data=controller.currentChartData;`;
type Milestone={id:string;date:number;visible:boolean;dateText:string|null};
for (const route of ["marker","date"]) for (const count of [1,2]) {
test(`28304: ${route}, ${count} вехи — hide/show, defaults, restart`,async()=>{
  test.setTimeout(240_000); const options=loadR7Options();
  test.skip(!options.enabled,"desktop Р‑7 выключен");
  await mkdir(options.artifactRoot,{recursive:true});
  const file=path.join(options.artifactRoot,`milestone-${route}-${count}-${Date.now()}.pptx`);
  await createBlankPresentation(file);
  let session:R7Session|undefined;
  const evidence:Record<string,unknown>={taskId:28304,route,count};
  try {
    session=await new R7Application(options).openPresentation(file);
    let driver=new SliderDiagramDriver(session.cdp);
    await driver.openSliderTab();await driver.openCreateChart();
    await driver.selectChartType("gantt");await driver.createChart();
    await session.cdp.evaluate(`(() => { ${context}
      const date=data.milestones[0]?.date ?? (controller.ganttController.getDateRange().from+7*86400000);
      const row=data.rows[0]?.id;
      for (const milestone of [...data.milestones]) controller.removeMilestone(milestone.id);
      controller.setDefaults('milestone',{dateVisible:true});
      for(let i=0;i<${count};i++) controller.addMilestone({id:'qa-milestone-'+i,date:date+i*7*86400000,rowId:row,label:'QA '+i,dateVisible:true,showLine:false});
      return true;
    })()`);
    await expect.poll(()=>readState(session!)).toHaveLength(count);
    const initial=await readState(session);evidence.initial=initial;
    expect(initial.every(m=>m.visible && !!m.dateText)).toBe(true);
    const target=initial[0]!;
    await clickSelector(session,`[data-milestone-id="${target.id}"] ${route === 'date'?'.sg-milestone-date':'svg'}`);
    if (!(session.cdp instanceof CdpClient)) throw new Error('CDP keyboard отсутствует');
    await session.cdp.call('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
    await session.cdp.call('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
    expect(await readState(session),'ESC без выбора не меняет даты').toEqual(initial);
    await clickSelector(session,`[data-milestone-id="${target.id}"] ${route === 'date'?'.sg-milestone-date':'svg'}`);
    await clickMenu(session,route === 'date'?'Скрыть':'Скрыть дату');
    await expect.poll(async()=> (await readState(session!))[0]?.dateText).toBeNull();
    const hidden=await readState(session);evidence.hidden=hidden;
    expect(hidden[0]!.date).toBe(target.date);expect(hidden[0]!.visible).toBe(false);
    if(count===2) expect(hidden[1]).toEqual(initial[1]);
    await session.cdp.evaluate(`(() => { ${context}
      controller.addMilestone({id:'qa-inherited',date:data.milestones[0].date+14*86400000,rowId:data.rows[0]?.id,label:'Inherited',showLine:false});
    })()`);
    await expect.poll(async()=> (await readState(session!)).find(m=>m.id==='qa-inherited')?.visible).toBe(false);
    await clickSelector(session,`[data-milestone-id="${target.id}"] svg`);
    await clickMenu(session,'Добавить дату');
    await expect.poll(async()=> (await readState(session!))[0]?.dateText).not.toBeNull();
    const final=await readState(session);evidence.final=final;
    expect(final[0]!.date).toBe(target.date);expect(final[0]!.visible).toBe(true);
    expect(final.find(m=>m.id==='qa-inherited')!.visible).toBe(false);
    await driver.saveChart();await driver.savePresentation();
    await expect.poll(async()=> (await inspectSliderShapes(file)).filter(s=>s.storage==='ole'&&s.chartType==='gantt').length).toBe(1);
    await session.close({save:false});session=undefined;
    session=await new R7Application(options).openPresentation(file);
    driver=new SliderDiagramDriver(session.cdp);await driver.openSliderTab();
    await driver.openExistingChart({allowModelMigration:true});
    await expect.poll(()=>readState(session!)).toEqual(final);
    evidence.passed=true;
  }catch(error){evidence.error=String(error);throw error;}
  finally {await writeFile(file.replace(/\.pptx$/,'.json'),JSON.stringify(evidence,null,2));await session?.close({save:false});}
});
}
async function readState(session:R7Session):Promise<Milestone[]> {
  return session.cdp.evaluate(`(() => { ${context}
    return data.milestones.map(m=>({id:m.id,date:m.date,visible:m.dateVisible!==false,
      dateText:doc.querySelector('[data-milestone-id="'+m.id+'"] .sg-milestone-date')?.textContent?.trim() ?? null}));
  })()`);
}
async function clickSelector(session:R7Session,selector:string):Promise<void>{
  const p=await session.cdp.evaluate<{x:number;y:number}>(`(() => { ${context}
    const el=doc.querySelector(${JSON.stringify(selector)});const r=el?.getBoundingClientRect();
    if(!r?.width||!r.height)throw new Error('GUI target не виден: '+${JSON.stringify(selector)});
    const a=outer.getBoundingClientRect(),b=frame.getBoundingClientRect();
    return {x:a.x+b.x+r.x+r.width/2,y:a.y+b.y+r.y+r.height/2};
  })()`);await session.cdp.dispatchMouseClick(p.x,p.y);
}
async function clickMenu(session:R7Session,label:string):Promise<void>{
  let point:{x:number;y:number}|null=null;
  await expect.poll(async()=>{
    point=await session.cdp.evaluate<{x:number;y:number}|null>(`(() => { ${context}
      const el=[...doc.querySelectorAll('.contextMenu-item')].find(e=>e.textContent.trim()===${JSON.stringify(label)} && e.getBoundingClientRect().width>0);
      if(!el)return null;const r=el.getBoundingClientRect(),a=outer.getBoundingClientRect(),b=frame.getBoundingClientRect();
      return{x:a.x+b.x+r.x+r.width/2,y:a.y+b.y+r.y+r.height/2};
    })()`);return !!point;
  }).toBe(true);
  const p=point! as {x:number;y:number};await session.cdp.dispatchMouseClick(p.x,p.y);
}
