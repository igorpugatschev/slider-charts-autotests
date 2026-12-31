import type {ChartFactories} from './chart-persistence.js';
import path from 'node:path';
import {loadR7Options} from '../config/r7-options.js';
import type {SliderShape} from '../ooxml/slider-shape.js';
import type {R7Session} from '../r7/windows/r7-application.js';
import {createAndCheckChart} from '../scenarios/charts/chart-persistence.js';

export function savedObservation(shapes:SliderShape[]) {
  const [shape]=shapes;
  if(shapes.length!==1 || !shape || shape.storage!=='ole' || shape.slideNumber!==1)
    throw Error('Ожидалась одна OLE-диаграмма на первом слайде');
  const datasets=shape.model.datasets as {values?:unknown[]}[]|undefined;
  const value=datasets?.[0]?.values?.[0];
  if(typeof value!=='number') throw Error('В модели нет числового значения B2');
  return {type:shape.chartType,value,placement:'slide' as const};
}

async function readPresentation(file:string) {
  const {inspectSliderShapes}=await import('../ooxml/pptx-inspector.js');
  const deadline=Date.now()+30_000;
  for(;;) {
    let shapes:SliderShape[]=[];
    try {
      shapes=await inspectSliderShapes(file);
    } catch(error) {
      if(Date.now()>=deadline) throw error;
    }
    if(shapes.length) return savedObservation(shapes);
    if(Date.now()>=deadline) throw Error('После сохранения в PPTX нет диаграммы');
    await new Promise(resolve=>setTimeout(resolve,250));
  }
}

export const factories:ChartFactories={
  'r7-presentations':async (_profile,runRoot)=>{
    const options=loadR7Options();
    if(!options.enabled) throw Error('NOT_RUN: запуск Р‑7 отключён');
    const {R7Application}=await import('../r7/windows/r7-application.js');
    const {SliderDiagramDriver}=await import('../r7/slider/slider-diagram-driver.js');
    const {createBlankPresentation}=await import('../presentation/blank-presentation.js');
    const file=path.join(runRoot,'chart-persistence.pptx');
    let session:R7Session|undefined;
    let slider:InstanceType<typeof SliderDiagramDriver>;
    async function open() {
      session=await new R7Application({...options,artifactRoot:runRoot}).openPresentation(file);
      slider=new SliderDiagramDriver(session.cdp);
      await slider.openSliderTab();
    }
    async function close() {
      const current=session;
      session=undefined;
      await current?.close({save:false});
    }
    return {
      placement:'slide',
      async create(type) {
        await createBlankPresentation(file);
        await open();
        await createAndCheckChart(slider,type);
      },
      async edit(_cell,value) {
        await slider.editDataCellThroughUi(1,1,value);
        if((await slider.readDataState()).values[1]?.[1]!==value) throw Error(`B2 не приняла ${value}`);
      },
      async save() {
        await slider.saveChart();
        await slider.savePresentation();
      },
      readSaved:()=>readPresentation(file),
      async reopen() {
        await close();
        await open();
        await slider.openExistingChart();
      },
      async readReopened() {
        const state=await slider.readEditorState();
        const value=(await slider.readDataState()).values[1]?.[1];
        if(!state.editorOpen || !state.chartType || typeof value!=='number') throw Error('Не восстановлены редактор и B2');
        return {type:state.chartType,value,placement:'slide'};
      },
      close
    };
  }
};
