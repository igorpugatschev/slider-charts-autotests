interface ChartObservation { type:string; value:number; placement:'slide'|'sheet' }

export interface ChartPersistenceAdapter {
  readonly placement: ChartObservation['placement'];
  create(type:string):Promise<void>;
  edit(cell:'B2',value:number):Promise<void>;
  save():Promise<void>;
  readSaved():Promise<ChartObservation>;
  reopen():Promise<void>;
  readReopened():Promise<ChartObservation>;
  close():Promise<void>;
}

export async function runChartPersistence(adapter:ChartPersistenceAdapter,type:string):Promise<void> {
  const placement=adapter.placement;
  const value=8;
  function check(phase:string,actual:ChartObservation) {
    if (actual.type!==type || actual.value!==value || actual.placement!==placement)
      throw Error(`${phase}: ожидалось ${type}, B2=${value}, ${placement}; получено ${JSON.stringify(actual)}`);
  }
  const errors:unknown[]=[];
  try {
    await adapter.create(type);
    await adapter.edit('B2',1);
    await adapter.edit('B2',value);
    await adapter.save();
    check('После сохранения',await adapter.readSaved());
    await adapter.reopen();
    check('После открытия',await adapter.readReopened());
  } catch (error) {
    errors.push(error);
  } finally {
    try { await adapter.close(); }
    catch (error) { errors.push(error); }
  }
  if (errors.length===2) throw new AggregateError(errors,'Ошибка сценария и очистки');
  if (errors.length) throw errors[0];
}

interface EditorState { chartType?: string; editorOpen: boolean }
interface ChartEditor {
  openCreateChart(): Promise<void>;
  selectChartType(type:string): Promise<void>;
  createChart(): Promise<void>;
  readEditorState(): Promise<EditorState>;
}

export function assertOpenChart(type:string, state:EditorState) {
  if (state.chartType !== type || !state.editorOpen)
    throw Error(`Ожидался открытый редактор ${type}, получено ${JSON.stringify(state)}`);
}

export async function createAndCheckChart(editor:ChartEditor, type:string) {
  await editor.openCreateChart();
  await editor.selectChartType(type);
  await editor.createChart();
  assertOpenChart(type,await editor.readEditorState());
}

export function assertSavedCharts(expected:string[], actual:unknown[]) {
  const types = [...actual].sort();
  if (!expected.length || types.length !== expected.length || [...expected].sort().some((type,i)=>type!==types[i]))
    throw Error(`Ожидались модели ${expected.join(', ')}, получены ${types.join(', ')}`);
}

export async function saveAndReopenChart(type:string, adapter:{
  editor(): ChartEditor & {readChartFingerprint():Promise<string>};
  saveAndRestart():Promise<void>;
  savedTypes():Promise<string[]>;
}) {
  const editor = adapter.editor();
  await createAndCheckChart(editor,type);
  if (type !== 'gantt' && !/^[a-f0-9]{64}$/.test(await editor.readChartFingerprint()))
    throw Error(`Нет отпечатка ${type}`);
  await adapter.saveAndRestart();
  assertSavedCharts([type],await adapter.savedTypes());
  assertOpenChart(type,await adapter.editor().readEditorState());
}
