import { mkdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { loadR7Options } from "../../../../src/config/r7-options.js";
import { CdpClient } from "../../../../src/r7/cdp/cdp-client.js";
import { inspectSliderShapes } from "../../../../src/ooxml/pptx-inspector.js";
import { createBlankPresentation } from "../../../../src/presentation/blank-presentation.js";
import { SliderDiagramDriver } from "../../../../src/r7/slider/slider-diagram-driver.js";
import { R7Application, type R7Session } from "../../../../src/r7/windows/r7-application.js";
const context = `const outer=document.querySelector('iframe[name="frameEditor"]');
const frame=outer.contentDocument.querySelector('iframe[name="pluginFrameEditor"]');
const doc=frame.contentDocument,win=frame.contentWindow;
const controller=win.SliderChartEditor.registry.getEditorController().getChartController();
const data=controller.currentChartData;`;
interface State { id: string; date: number; resourceId: string; color: unknown; markerRgb: string | null; x: number | null }

// 1013958: новая веха наследует все настройки последней изменённой вехи.
// 1013960: элемент создаётся под курсором. Сопоставление с уже отрисованной
// reference вехой той же даты исключает копирование getDateByPosition/snap в oracle.
test("28304: native создание вех под курсором, ESC и наследование цвета", async () => {
  test.setTimeout(300_000);
  const options = loadR7Options(); test.skip(!options.enabled, "Р-7 выключен");
  await mkdir(options.artifactRoot, { recursive: true });
  const file = path.join(options.artifactRoot, `milestone-creation-${Date.now()}.pptx`);
  const evidence: Record<string, unknown> = { status: "running", scope: "Создание native, API только подготовка; task color rules ORACLE_REQUIRED" };
  let session: R7Session | undefined;
  try {
    await createBlankPresentation(file);
    session = await new R7Application(options).openPresentation(file);
    let driver = new SliderDiagramDriver(session.cdp);
    await driver.openSliderTab(); await driver.openCreateChart(); await driver.selectChartType("gantt"); await driver.createChart();
    const seed = await session.cdp.evaluate<{ targetRow: string; dates: number[]; range: { from: number; to: number }; rangeTypes: { from: string; to: string }; existingDate: unknown }>(`(() => { ${context}
      if(data.rows.length<2)throw new Error('Нужны две строки Ганта');
      // Date range читается до удаления элементов; другие задачи сохраняют
      // исходный viewport, а только целевая строка очищается для native RMB.
      const rawRange=controller.ganttController.getDateRange(),range={from:Number(rawRange.from),to:Number(rawRange.to)};
      const existingDate=data.milestones[0]?.date,targetRow=data.rows[1].id;
      if(!Number.isFinite(range.from)||!Number.isFinite(range.to)||range.to<=range.from)
        throw new Error('Некорректный исходный fixture range: '+JSON.stringify({range,fromType:typeof rawRange.from,toType:typeof rawRange.to,existingDate}));
      const dates=[range.from+(range.to-range.from)*.25,range.from+(range.to-range.from)*.75];
      for(const t of [...data.tasks])if(t.resourceId===targetRow)controller.removeTask(t.id);
      for(const m of [...data.milestones])controller.removeMilestone(m.id);
      for(let i=0;i<2;i++)controller.addMilestone({id:'qa-reference-'+i,date:dates[i],rowId:data.rows[0].id,showLine:false,label:'Reference '+i});
      return{targetRow,dates,range,rangeTypes:{from:typeof rawRange.from,to:typeof rawRange.to},existingDate};
    })()`);
    evidence.seed=seed; const targetRow=seed.targetRow;
    await expect.poll(async () => (await readState(session!)).filter(value => value.x !== null).length,
      {timeout:15000,message:'Две fixture reference вехи отрисованы до native проверки'}).toBe(2);
    const initial = await readState(session); evidence.initial = initial;
    // Изменение пользовательской настройки выполняется настоящими mouse events.
    await clickSelector(session, '[data-milestone-id="qa-reference-0"] svg');
    await clickMenu(session, "Цвет");
    await clickSelector(session, ".contextMenu .select_readonly_input:has(.color)");
    let colorPoint: { x: number; y: number } | null = null;
    await expect.poll(async () => {
      colorPoint = await session!.cdp.evaluate<{ x: number; y: number } | null>(`(() => { ${context}
        const current=doc.querySelector('.sg-milestone-mark[data-milestone-id="qa-reference-0"] > div');
        const old=current?win.getComputedStyle(current).borderBottomColor:'';
        const option=[...doc.querySelectorAll('.select-dropdown_options .contextMenu-item')].find(e=>{
          const color=e.querySelector('.color')?.style.backgroundColor;
          return e.getBoundingClientRect().width>0&&color&&color!==old&&color!=='transparent'&&color!=='rgb(0, 0, 0)'&&color!=='rgb(255, 255, 255)';});
        if(!option)return null;const r=option.getBoundingClientRect(),a=outer.getBoundingClientRect(),b=frame.getBoundingClientRect();
        return{x:a.x+b.x+r.x+r.width/2,y:a.y+b.y+r.y+r.height/2};
      })()`); return !!colorPoint;
    }).toBe(true);
    await nativeClient(session).dispatchMouseClick(colorPoint!.x, colorPoint!.y);
    await expect.poll(async () => JSON.stringify((await readState(session!))[0]!.color)).not.toBe(JSON.stringify(initial[0]!.color));
    await expect.poll(async () => (await readState(session!))[0]!.markerRgb).not.toBe(initial[0]!.markerRgb);
    const changed = (await readState(session))[0]!; evidence.changed = changed;
    expect(changed.markerRgb).not.toBe(initial[0]!.markerRgb);
    await escape(session);
    const point = await creationPoint(session, targetRow, "qa-reference-0");
    await rightClick(session, point); await escape(session);
    expect(await readState(session), "Отмена native меню не создаёт и не меняет вехи").toEqual(initial.map(value => value.id === changed.id ? changed : value));
    const created: State[] = [];
    for (let index = 0; index < 2; index++) {
      const before = await readState(session);
      const reference = before.find(value => value.id === `qa-reference-${index}`)!;
      const cursor = await creationPoint(session, targetRow, reference.id);
      await rightClick(session, cursor); await clickMenu(session, "Добавить веху");
      await expect.poll(async () => (await readState(session!)).length).toBe(before.length + 1);
      await expect.poll(async () => (await readState(session!)).find(value => !before.some(old => old.id === value.id))?.x ?? null).not.toBeNull();
      const after = await readState(session);
      const added = after.find(value => !before.some(old => old.id === value.id))!;
      expect(added.resourceId).toBe(targetRow);
      expect.soft(added.date, "Та же видимая x-позиция соответствует дате reference").toBe(reference.date);
      expect.soft(added.x, "Созданный маркер отрисован").not.toBeNull();
      expect.soft(Math.abs(added.x! - reference.x!), "Маркер под курсором, независимый DOM reference").toBeLessThanOrEqual(2);
      expect.soft(added.color, "Все настройки новой вехи включают выбранный цвет").toEqual(changed.color);
      expect.soft(added.markerRgb, "Отрисованный цвет новой вехи").toBe(changed.markerRgb);
      for (const old of before) expect(after.find(value => value.id === old.id), "Соседние вехи не меняются").toEqual(old);
      created.push(added); evidence[`creation${index}`] = { cursor, reference, added };
      await escape(session);
    }
    const final = await readState(session); evidence.final = final; evidence.created = created;
    await driver.saveChart(); const beforeWrite = (await stat(file)).mtimeMs; await nativeSave(session);
    await expect.poll(async () => { try { return (await stat(file)).mtimeMs > beforeWrite &&
      (await inspectSliderShapes(file)).filter(value => value.storage === "ole").length === 1; } catch { return false; } }, { timeout: 30_000 }).toBe(true);
    await session.close({ save: false }); session = undefined;
    session = await new R7Application(options).openPresentation(file); driver = new SliderDiagramDriver(session.cdp);
    await driver.openSliderTab(); await driver.openExistingChart({ allowModelMigration: true });
    await expect.poll(async () => (await readState(session!)).map(persistentState))
      .toEqual(final.map(persistentState));
    evidence.restart = await readState(session);
    evidence.status = test.info().errors.length ? "failed" : "passed";
  } catch (error) {
    evidence.status = "failed"; evidence.error = String(error);
    if(session){
      try{evidence.fixtureDiagnostics=await session.cdp.evaluate(`(() => { ${context}
        const raw=controller.ganttController.getDateRange();
        return{range:{from:Number(raw.from),to:Number(raw.to)},rangeTypes:{from:typeof raw.from,to:typeof raw.to},
          milestones:data.milestones.map(m=>({id:m.id,date:m.date,dateType:typeof m.date,resourceId:m.resourceId})),
          tasks:data.tasks.map(t=>({id:t.id,from:t.from,to:t.to,resourceId:t.resourceId})),
          rowIds:data.rows.map(r=>r.id),domMilestoneCount:doc.querySelectorAll('[data-milestone-id]').length,
          domSvgCount:doc.querySelectorAll('[data-milestone-id] svg').length,
          domRows:doc.querySelectorAll('[data-row-id]').length};})()`);}catch(diagnostic){evidence.diagnosticError=String(diagnostic);}
      if(session.cdp instanceof CdpClient)try{const png=await session.cdp.call<{data:string}>('Page.captureScreenshot',{format:'png'});
        await writeFile(file.replace(/\.pptx$/, '-failure.png'),Buffer.from(png.data,'base64'));}catch(screenshot){evidence.screenshotError=String(screenshot);}
    }
    throw error;
  }
  finally { evidence.errors = test.info().errors.map(error => error.message);
    try { await writeFile(file.replace(/\.pptx$/, ".json"), JSON.stringify(evidence, null, 2)); }
    finally { await session?.close({ save: false }); }
  }
});
function persistentState(value: State) { return { id: value.id, date: value.date, resourceId: value.resourceId, color: value.color, markerRgb: value.markerRgb }; }
async function readState(session: R7Session): Promise<State[]> {
  return session.cdp.evaluate(`(() => { ${context}
    return data.milestones.map(m=>{const el=doc.querySelector('.sg-milestone-mark[data-milestone-id="'+m.id+'"]'),r=el?.querySelector('svg')?.getBoundingClientRect(),mark=el?.querySelector(':scope > div');
      return{id:m.id,date:m.date,resourceId:m.resourceId,color:m.marker.color,markerRgb:mark?win.getComputedStyle(mark).borderBottomColor:null,x:r?.width?r.x+r.width/2:null};});
  })()`);
}
async function creationPoint(session: R7Session, row: string, reference: string): Promise<{ x: number; y: number }> {
  return session.cdp.evaluate(`(() => { ${context}
    const marker=doc.querySelector('.sg-milestone-mark[data-milestone-id="'+${JSON.stringify(reference)}+'"] svg'),m=marker?.getBoundingClientRect();
    const rows=[...doc.querySelectorAll('[data-row-id="'+${JSON.stringify(row)}+'"]')];
    const r=rows.map(el=>el.getBoundingClientRect()).find(r=>r.width>100&&m&&m.x+m.width/2>=r.left&&m.x+m.width/2<=r.right);
    if(!m?.width||!r?.height)throw new Error('Reference или свободная строка не видны');
    const x=m.x+m.width/2,y=r.y+r.height*.65,hit=doc.elementFromPoint(x,y);
    if(hit?.closest('[data-row-id]')?.getAttribute('data-row-id')!==${JSON.stringify(row)})throw new Error('Cursor target не принадлежит ожидаемой строке');
    const a=outer.getBoundingClientRect(),b=frame.getBoundingClientRect();return{x:a.x+b.x+x,y:a.y+b.y+y};
  })()`);
}
function nativeClient(session: R7Session): CdpClient { if (!(session.cdp instanceof CdpClient)) throw new Error("Native CDP отсутствует"); return session.cdp; }
async function rightClick(session: R7Session, point: { x: number; y: number }): Promise<void> { const client = nativeClient(session);
  for (const type of ["mousePressed", "mouseReleased"]) await client.call("Input.dispatchMouseEvent", { type, ...point, button: "right", buttons: type === "mousePressed" ? 2 : 0, clickCount: 1 }); }
async function escape(session: R7Session): Promise<void> { for (const type of ["keyDown", "keyUp"]) await nativeClient(session).call("Input.dispatchKeyEvent", { type, key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 }); }
async function clickSelector(session: R7Session, selector: string): Promise<void> { const point = await session.cdp.evaluate<{ x: number; y: number }>(`(() => { ${context}
  const el=[...doc.querySelectorAll(${JSON.stringify(selector)})].find(el=>el.getBoundingClientRect().width>0),r=el?.getBoundingClientRect();
  if(!r?.width||!r.height)throw new Error('Native target не виден: '+${JSON.stringify(selector)});
  const a=outer.getBoundingClientRect(),b=frame.getBoundingClientRect();return{x:a.x+b.x+r.x+r.width/2,y:a.y+b.y+r.y+r.height/2};})()`);
  await nativeClient(session).dispatchMouseClick(point.x, point.y); }
async function clickMenu(session:R7Session,text:string){
 if(!(session.cdp instanceof CdpClient))throw new Error("Native CDP отсутствует");
 const direct=await session.cdp.evaluate<{x:number;y:number}|null>("(()=>{"+context+"const a=outer.getBoundingClientRect(),b=frame.getBoundingClientRect();const e=[...doc.querySelectorAll('.contextMenu .menu-option_name')].find(e=>e.textContent?.trim()==="+JSON.stringify(text)+"&&e.getBoundingClientRect().width>0&&!e.closest('.menu-option_content__disabled'));if(!e)return null;const r=e.getBoundingClientRect();return{x:a.x+b.x+r.x+r.width/2,y:a.y+b.y+r.y+r.height/2};})()");
 if(direct){await session.cdp.dispatchMouseClick(direct.x,direct.y);return;}
 const options=await session.cdp.evaluate<Array<{x:number;y:number}>>("(()=>{"+context+"const a=outer.getBoundingClientRect(),b=frame.getBoundingClientRect();return [...doc.querySelectorAll('.radial-menu .menu-option_content')].filter(e=>!e.classList.contains('menu-option_content__invisible')&&!e.classList.contains('menu-option_content__disabled')).map(e=>{const r=e.getBoundingClientRect();return{x:a.x+b.x+r.x+r.width/2,y:a.y+b.y+r.y+r.height/2};});})()");
 expect(options.length,"Видимые native radial действия").toBeGreaterThan(0);
 let chosen:{x:number;y:number}|undefined;
 for(const candidate of options){
  await session.cdp.call("Input.dispatchMouseEvent",{type:"mouseMoved",x:candidate.x,y:candidate.y,button:"none",buttons:0});
  let tooltip:string[]=[];
  await expect.poll(async()=>{tooltip=await session.cdp.evaluate<string[]>("(()=>{"+context+"return [...doc.querySelectorAll('.tippy-box:not([hidden]) .tippy-content')].filter(e=>e.getBoundingClientRect().width>0).map(e=>e.textContent.trim());})()");return tooltip.length;},{timeout:3000,message:"Native hover должен показать название radial действия"}).toBeGreaterThan(0);
  if(tooltip.includes(text)){chosen=candidate;break;}
 }
 if(!chosen)throw new Error("TESTABILITY_GAP: native tooltip не найден: "+text);
 await session.cdp.dispatchMouseClick(chosen.x,chosen.y);
}
async function nativeSave(session: R7Session): Promise<void> { const client = nativeClient(session);
  const point = await client.evaluate<{ x: number; y: number }>("(()=>{const o=document.querySelector('iframe[name=\"frameEditor\"]'),a=o.getBoundingClientRect(),r=o.contentDocument.querySelector('#id_main').getBoundingClientRect();return{x:a.x+r.x+r.width/2,y:a.y+r.y+r.height/2};})()");
  await client.dispatchMouseClick(point.x, point.y); for (const type of ["keyDown", "keyUp"]) await client.call("Input.dispatchKeyEvent", { type, key: "s", code: "KeyS", windowsVirtualKeyCode: 83, modifiers: 2 }); }
