import {writeFile} from 'node:fs/promises';
import path from 'node:path';
import {sealMacArtifactIndex,verifyRecordedMacEvidence} from '../macos/evidence-verifier.js';
import {macGui} from '../macos/gui-resource.js';
import {currentMacWorkspace,withMacWorkspace} from '../macos/scenario-workspace.js';
import type {ChartFactories} from './chart-persistence.js';
import assert from 'node:assert/strict';
import {expect} from '@playwright/test';
import {savedObservation} from './chart-persistence-windows.js';
import {chartPlacement,PARITY_PROFILES,type ParityHost} from '../config/platform-parity.js';
import {loadR7Options} from '../config/r7-options.js';
import {inspectSliderShapes} from '../ooxml/pptx-inspector.js';
import {inspectXlsxSliderShapes,savedSheetObservation} from '../ooxml/xlsx-slider-inspector.js';
import {createBlankPresentation} from '../presentation/blank-presentation.js';
import {createBlankWorkbook} from '../presentation/blank-workbook.js';
import {verifyMacPayload} from '../r7/macos/payload-identity.js';
import {MacR7Application,macR7Executable,type MacR7Session} from '../r7/macos/r7-application.js';
import {SliderDiagramDriver} from '../r7/slider/slider-diagram-driver.js';
import {createAndCheckChart} from '../scenarios/charts/chart-persistence.js';

export interface MacPersistenceOptions {
  project?: string;
  host?: ParityHost;
  placement?: 'slide' | 'sheet';
  evidenceHost?: string;
}

export interface MacPersistenceIdentity {
  project: string;
  host: 'r7-presentations' | 'r7-spreadsheets';
  placement: 'slide' | 'sheet';
  evidenceHost: string;
}

const supportedHosts=['r7-presentations','r7-spreadsheets'] as const;

export function resolveMacPersistence(options:MacPersistenceOptions={}):MacPersistenceIdentity {
  const project=options.project ?? 'macos-r7-presentations';
  const profile=PARITY_PROFILES.find(p=>p.id===project && p.platform==='macos');
  if(!profile) throw Error(`MAC_PERSISTENCE_PROFILE_MISMATCH: неизвестный macOS профиль ${project}`);
  const host=options.host ?? 'r7-presentations';
  const placement=options.placement ?? chartPlacement(profile);
  if(!supportedHosts.includes(host as typeof supportedHosts[number]) ||
     profile.host!==host || chartPlacement(profile)!==placement)
    throw Error(`MAC_PERSISTENCE_PROFILE_MISMATCH: ${project} ожидает ${profile.host}/${chartPlacement(profile)}, получено ${host}/${placement}; остальные хосты — TESTABILITY_GAP`);
  return {project,host:host as MacPersistenceIdentity['host'],placement,evidenceHost:options.evidenceHost ?? 'R7'};
}

export function macPresentationSessions<T extends {close(options:{save:boolean}):Promise<void>}>(launch:()=>Promise<T>) {
  let current:T|undefined;
  async function open() {
    if(current) throw Error('Сессия Р-7 уже открыта');
    current=await launch();
    return current;
  }
  async function close() {
    const previous=current;
    current=undefined;
    await previous?.close({save:false});
  }
  return {open,close,async restart(){await close();return open();}};
}

async function checkPayload(file:string) {
  const reference=process.env.SLIDER_R7_MAC_PAYLOAD_MANIFEST ?? path.resolve('artifacts/r7-macos/mac-payload-reference.json');
  const payload=await verifyMacPayload(reference);
  await writeFile(`${file}.payload.json`,JSON.stringify(payload),{flag:'wx'});
  if(!payload.plugin.matches || !payload.service.matchesKnownPackage)
    throw Error('NOT_RUN: компоненты Р-7 не совпали с эталоном поставки');
}

function editorModel(session:MacR7Session) {
  return session.cdp.evaluate<Record<string,unknown>>(`(() => {
    const frame=document.querySelector('iframe[name="frameEditor"]')?.contentDocument?.querySelector('iframe[name="pluginFrameEditor"]');
    return JSON.parse(frame.contentWindow.SliderChartEditor.registry.getEditorController().getChartController().currentChartData.serialize());
  })()`);
}

async function waitForInsertion(session:MacR7Session,model:Record<string,unknown>) {
  const read=()=>session.cdp.evaluate<unknown[]>(`(() => {
    const win=document.querySelector('iframe[name="frameEditor"]')?.contentWindow;
    const api=win?.Asc?.editor??win?.editor,logic=api?.WordControl?.m_oLogicDocument;
    if(!Array.isArray(logic?.Slides))throw Error('TESTABILITY_GAP: нет модели слайдов Р-7');
    return logic.Slides.flatMap(slide=>slide.cSld.spTree.filter(shape=>shape.isOleObject?.()))
      .map(shape=>JSON.parse(shape.m_sData));
  })()`);
  await expect.poll(read,{timeout:30_000}).toMatchObject([model]);
}

interface PersistenceState {
  session:MacR7Session;
  slider:SliderDiagramDriver;
  saved:Awaited<ReturnType<typeof inspectSliderShapes>>|Awaited<ReturnType<typeof inspectXlsxSliderShapes>>;
  before:Record<string,unknown>;
  values:Awaited<ReturnType<SliderDiagramDriver['readDataState']>>['values'];
}

function macPersistenceFactory(identity:MacPersistenceIdentity) {
  return async () => {
    if(process.platform!=='darwin' || process.env.SLIDER_R7_MAC_ENABLED!=='true')
      throw Error('NOT_RUN: запуск Р-7 macOS отключён');
    const {artifactRoot}=currentMacWorkspace();
    const extension=identity.placement==='slide'?'pptx':'xlsx';
    const file=path.join(artifactRoot,`chart-persistence.${extension}`);
    const options={...loadR7Options(),artifactRoot,startupTimeoutMs:45_000,
      executablePath:process.env.SLIDER_R7_MAC_EXECUTABLE ?? macR7Executable};
    const sessions=macPresentationSessions(()=>new MacR7Application(options).openPresentation(file));
    const state={} as PersistenceState;
    const readShapes=()=>identity.placement==='slide' ? inspectSliderShapes(file) : inspectXlsxSliderShapes(file);
    const observation=(shapes:Awaited<ReturnType<typeof readShapes>>)=>identity.placement==='slide'
      ? savedObservation(shapes as Awaited<ReturnType<typeof inspectSliderShapes>>)
      : savedSheetObservation(shapes as Awaited<ReturnType<typeof inspectXlsxSliderShapes>>);
    async function attach(next:MacR7Session) {
      state.session=next;
      state.slider=new SliderDiagramDriver(next.cdp);
      await state.slider.openSliderTab();
    }
    return {
      placement:identity.placement,
      async create(type:string) {
        await checkPayload(file);
        if(identity.placement==='slide') await createBlankPresentation(file);
        else await createBlankWorkbook(file);
        await attach(await sessions.open());
        await createAndCheckChart(state.slider,type);
      },
      async edit(_cell:'B2',value:number) {
        await state.slider.editDataCellThroughUi(1,1,value);
        state.values=(await state.slider.readDataState()).values;
        assert.equal(state.values[1]?.[1],value);
      },
      async save() {
        state.before=await editorModel(state.session);
        await state.slider.saveChart();
        if(identity.placement==='slide') await waitForInsertion(state.session,state.before);
        await state.session.savePresentationThroughMenu();
      },
      async readSaved() {
        await expect.poll(async()=>{
          try { return (await readShapes()).length; }
          catch { return -1; }
        },{timeout:20_000}).toBe(1);
        state.saved=await readShapes();
        expect(state.saved[0]?.model).toMatchObject(state.before);
        return observation(state.saved);
      },
      async reopen() {
        const previous=state.session.pid;
        await attach(await sessions.restart());
        assert.notEqual(state.session.pid,previous,'После перезапуска нужен новый процесс Р-7');
        await state.slider.openExistingChart();
      },
      async readReopened() {
        return readReopened(state,identity,file,readShapes,observation);
      },
      close:sessions.close
    };
  };
}

async function readReopened(
  state:PersistenceState,
  identity:MacPersistenceIdentity,
  file:string,
  readShapes:()=>Promise<Awaited<ReturnType<typeof inspectSliderShapes>>|Awaited<ReturnType<typeof inspectXlsxSliderShapes>>>,
  observation:(shapes:Awaited<ReturnType<typeof readShapes>>)=>ReturnType<typeof savedObservation>|ReturnType<typeof savedSheetObservation>
) {
  const editor=await state.slider.readEditorState();
  const actual=(await state.slider.readDataState()).values;
  const value=actual[1]?.[1];
  if(!editor.editorOpen || !editor.chartType || typeof value!=='number')
    throw Error('Не восстановлены редактор и B2');
  assert.deepEqual(actual,state.values);
  const reopened=await readShapes();
  observation(reopened);
  assert.deepEqual(reopened[0]?.model,state.saved[0]?.model);
  assert.deepEqual(await editorModel(state.session),state.saved[0]?.model);
  await writeFile(`${file}.after-restart.png`,Buffer.from((await state.slider.captureChartPng()).base64,'base64'));
  return {type:editor.chartType,value,placement:identity.placement};
}

export const factories:ChartFactories={
  'r7-presentations':macPersistenceFactory(resolveMacPersistence()),
  'r7-spreadsheets':macPersistenceFactory(resolveMacPersistence({
    project:'macos-r7-spreadsheets',host:'r7-spreadsheets',placement:'sheet'
  }))
};

export async function withMacPersistence(runRoot:string,run:()=>Promise<void>,options:MacPersistenceOptions={}):Promise<void> {
  const identity=resolveMacPersistence(options);
  if(identity.evidenceHost!=='R7')
    throw new Error(`TESTABILITY_GAP: неподдерживаемый host материалов ${identity.evidenceHost}`);
  if(process.platform!=='darwin'||process.env.SLIDER_R7_MAC_ENABLED!=='true') {
    throw new Error('NOT_RUN: требуется macOS и SLIDER_R7_MAC_ENABLED=true');
  }
  await withMacWorkspace(runRoot,{
    scenarioId:'CHART-PERSISTENCE/bar',project:identity.project,retry:0,repeatEachIndex:0
  },async workspace=>{
    const errors:unknown[]=[];
    try { await macGui.fixture(workspace.runId,run); }
    catch(error) { errors.push(error); }

    let result:unknown;
    try {
      const native=await verifyRecordedMacEvidence(workspace);
      if(native.status!=='VERIFIED') throw new Error('MAC_EVIDENCE_REQUIRED');
      result={...native,artifactIndex:await sealMacArtifactIndex(workspace)};
    } catch(error) {
      errors.push(error);
      result={status:'REJECTED',reason:'MAC_EVIDENCE_VERIFICATION_FAILED'};
    }
    try {
      await writeFile(path.join(workspace.artifactRoot,'evidence-verification.json'),JSON.stringify(result,null,2),{flag:'wx'});
    } catch(error) { errors.push(error); }
    if(errors.length>1) throw new AggregateError(errors,'Ошибки сценария Р-7 и проверки материалов запуска');
    if(errors.length) throw errors[0];
  });
}
