import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import * as scope from '../../src/config/scenario-scope.js';
import * as bulk from '../../src/scenarios/data-links/bulk-links.js';
import * as charts from '../../src/scenarios/charts/chart-persistence.js';
import * as windowsCharts from '../../src/adapters/chart-persistence-windows.js';
import * as formulas from '../../src/scenarios/data-links/linked-formulas.js';
import * as refresh from '../../src/scenarios/data-links/source-refresh.js';

test('Связанные формулы: после переноса обязательны все три выражения в исходном порядке', async () => {
  const moved = ['=10+5-7', '=СУММ(C4:D4)', '=C4+D4'];
  expect(formulas.matchesLinkedFormulas(2, moved)).toBe(true);
  for (const partial of [[], moved.slice(0, 2), [...moved].reverse(), [...moved, '=0']])
    expect(formulas.matchesLinkedFormulas(2, partial)).toBe(false);
});

test('P-28670-03: при правильной сумме нельзя сдвинуть диапазон или потерять соседнюю ячейку', async () => {
  const before = {
    source: '03_percent.xlsx', sheet: 'ValuesColumns', range: 'C4:I13',
    values: [[10,20,50,60],[.01,.02,.05,.06],[30,40,70,80],[.03,.04,.07,.08]]
  };
  const original = structuredClone(before);
  const after = structuredClone(before);
  after.values[0]![0] = 37;
  refresh.checkClosedPivot(before, after);
  expect(() => refresh.checkClosedPivot(before, {...after, range: 'D4:J13'})).toThrow();
  for (const series of after.values.keys()) {
    const damaged = structuredClone(after);
    damaged.values[series]!.pop();
    expect(() => refresh.checkClosedPivot(before, damaged)).toThrow();
  }
  expect(before).toEqual(original);
});

for (const reopened of ['bar', 'line', 'closed']) {
  test(`Сохранение bar: отдельная проверка редактора после перезапуска (${reopened})`, async () => {
    const steps: string[] = [];
    let restarted = false;
    const result = charts.saveAndReopenChart('bar', {
      editor: () => {
        const current = restarted;
        return {
          openCreateChart: async () => { steps.push('open'); },
          selectChartType: async type => { steps.push(type); },
          createChart: async () => { steps.push('create'); },
          readChartFingerprint: async () => 'a'.repeat(64),
          readEditorState: async () => {
            steps.push(current ? 'reopened' : 'created');
            return {chartType: current && reopened === 'line' ? 'line' : 'bar',
              editorOpen: !current || reopened !== 'closed'};
          }
        };
      },
      saveAndRestart: async () => { restarted = true; steps.push('restart'); },
      savedTypes: async () => { steps.push('file'); return ['bar']; }
    });
    if (reopened === 'bar') await result;
    else await expect(result).rejects.toThrow(/bar/);
    expect(steps).toEqual(['open','bar','create','created','restart','file','reopened']);
  });
}

async function bulkCase() {
  const input: bulk.BulkInput = JSON.parse(await readFile('data/regression/28670/bulk-links.json','utf8'));
  const sources = ['small.xlsx','large.xlsx'];
  const rows = Array.from({length:53}, (_,i) => ({
    slide: i+1, source: i < 52 ? 'small.xlsx' : 'large.xlsx', value:202, sheet:'Lines', range:'A1:J10'
  }));
  const steps: string[] = [];
  const adapter: bulk.LinksAdapter = {
    prepare: async () => ({sources, initial: rows.map(row => ({...row,value:777}))}),
    replace: async () => { steps.push('replace'); },
    updateAll: async () => { steps.push('update'); return 53; },
    saveAndRead: async () => { steps.push('save'); return [...rows].reverse(); },
    reopenAndRead: async () => { steps.push('reopen'); return structuredClone(rows); },
    close: async () => { steps.push('close'); }
  };
  return {input,sources,rows,adapter,steps};
}

test('FB-21196-04: порядок чтения произволен, каждый из 53 слайдов проверяется по номеру', async () => {
  const {input,sources,rows,adapter,steps} = await bulkCase();
  await bulk.runBulkLinks(adapter,input);
  expect(steps).toEqual(['replace','update','save','reopen','close']);
  for (const {slide} of rows) {
    const changed = rows.map(row => row.slide === slide ? {...row,value:777} : row);
    expect(bulk.linkErrors(input,sources,changed.reverse(),202)).toEqual([slide]);
  }
});

test('FB-21196-04: повторное открытие не скрывает ошибки сохранения на границах книг', async () => {
  const {input,rows,adapter,steps} = await bulkCase();
  adapter.saveAndRead = async () => rows.map(row => [1,52,53].includes(row.slide) ? {...row,value:777} : row);
  await expect(bulk.runBulkLinks(adapter,input)).rejects.toThrow(/после сохранения: 1,52,53;/);
  expect(steps.at(-1)).toBe('close');
});

test('FB-21196-04: при верных числах отдельно проверяется число актуальных связей', async () => {
  const {input,adapter} = await bulkCase();
  adapter.updateAll = async () => 52;
  await expect(bulk.runBulkLinks(adapter,input)).rejects.toThrow(/52\/53/);
});

for (const phase of ['prepare','replace','updateAll','saveAndRead','reopenAndRead'] as const) {
  test(`FB-21196-04: сбой ${phase} и ошибка закрытия сохраняются вместе`, async () => {
    const {input,adapter} = await bulkCase();
    const primary = new Error(phase), cleanup = new Error('cleanup');
    let closed = 0;
    adapter[phase] = async () => { throw primary; };
    adapter.close = async () => { closed++; throw cleanup; };
    const error = await bulk.runBulkLinks(adapter,input).catch(reason => reason);
    expect(error).toBeInstanceOf(AggregateError);
    expect(error.errors).toEqual([primary,cleanup]);
    expect(closed).toBe(1);
  });
}
test('Вычисление и строка формул проверяются раздельно, включая пробел после разделителя',async()=>{
  const {checkFormula,formulaInputs}=await import('../../src/scenarios/formulas/display.js');
  const [arithmetic,sum]=formulaInputs;
  checkFormula(arithmetic,8,'=10+5-7','B2');
  checkFormula(sum,20,'=СУММ(10,5;9,5)','B2');
  expect(()=>checkFormula(arithmetic,1,'=10+5-7','B2')).toThrow(/B2/);
  expect(()=>checkFormula(sum,20,'=СУММ(10,5; 9,5)','B2')).toThrow(/B2/);
  expect(()=>checkFormula(formulaInputs[2],null,'=5-5','B2')).toThrow(/B2/);
  expect(()=>checkFormula(sum,'20',sum.formula,'B2')).toThrow(/B2/);
});
test('Связь из открытой книги запускается один раз у получателя, с исходной матрицей форматов',()=>{
  const row={caseId:'x',variant:'default',nodeId:'x',title:'x',legacyIds:['x'],
    sources:['product-tests/e2e/windows/r7-desktop/bar-opened-excel-workbook-link.spec.ts'],
    dataIds:[],hosts:['r7-presentations','r7-spreadsheets'],platforms:['windows'],gaps:[]};
  const [target]=scope.planScope([row],PARITY_PROFILES[0]!);
  expect(target?.status).toBe('SELECTED');
  expect(target?.dataIds).toContain('common-xlsx-bar-number-format-matrix-xlsx');
  expect(scope.planScope([row],PARITY_PROFILES[1]!)[0]?.status).toBe('NOT_RUN');
  expect(scope.planScope([{...row,sources:['other']}],PARITY_PROFILES[1]!)[0]?.status).toBe('SELECTED');
  const flags={SLIDER_R7_CLICK_SLIDE_BEFORE_SAVE:'false',SLIDER_R7_SAVE_WITH_KEYBOARD:'false'};
  const implicit={...row,variant:'implicit',parameters:flags};
  const explicit={...row,variant:'explicit',parameters:{...flags,SLIDER_OPENED_WORKBOOK_CHART_TYPE:'bar'},chartVariant:{type:'bar',ids:['x']}};
  expect(scope.planScope([implicit,explicit],PARITY_PROFILES[0]!).map(r=>r.status)).toEqual(['NOT_RUN','SELECTED']);
  expect(scope.planScope([implicit],PARITY_PROFILES[0]!)[0]?.status).toBe('SELECTED');
});
test('Архив: разные 023, отозванные проверки и входы отдельных разделов не смешиваются',async()=>{
  const rows=await scope.archiveRows('.',[]);
  const duplicates=rows.filter(r=>r.caseId==='BUG-R7-BAR-023');
  expect(duplicates.map(r=>r.variant).sort()).toEqual(['enterprise-license-lost-after-restart','percent-label-half-rounding']);
  expect(rows.find(r=>r.caseId==='MR-BUG-020')?.gaps.join()).toMatch(/отозван/i);
  expect(rows.some(r=>r.caseId==='MR-CONTRACT-001')).toBe(true);
  expect(rows.every(r=>r.gaps.length>0 && !r.nodeId)).toBe(true);
  const catalog=[{id:'one',path:'data/a.xlsx'},{id:'two',path:'data/b.xlsx'}];
  const cases=scope.manualCases('## MR-BUG-001 — X\ndata/a.xlsx\n## Текст\ndata/b.xlsx\n## MR-BUG-002 — Y',catalog);
  expect(cases.map(r=>r.dataIds)).toEqual([['one'],[]]);
});
test('Параметры с постоянными ID можно собрать, смену состава нельзя выдавать за выбор прежнего ID',()=>{
  const check=(parameters:Record<string,string>)=>scope.planScope([{
    caseId:'x',variant:'v',nodeId:'x',title:'x',legacyIds:['x'],sources:['x'],dataIds:[],
    hosts:['r7-presentations'],platforms:['windows'],gaps:[],parameters
  }],PARITY_PROFILES[0]!)[0]!.status;
  expect(check({SLIDER_ROUNDING_SAVE:'keyboard'})).toBe('SELECTED');
  expect(check({SLIDER_R7_ROLE:'ENTERPRISE'})).toBe('SELECTED');
  expect(check({SLIDER_LINK_COUNT:'2',SLIDER_UNAVAILABLE_LINK_TASK:'false'})).toBe('SELECTED');
  expect(check({SLIDER_LINK_COUNT:'2',SLIDER_UNAVAILABLE_LINK_TASK:'29206'})).toBe('NOT_RUN');
  expect(check({SLIDER_TEXT_CASE:'29048'})).toBe('NOT_RUN');
  expect(check({CF_RELEASE_PROFILE_RECOVERY:'1'})).toBe('NOT_RUN');
});
test('Профиль Linux отклоняет другой дистрибутив, выпуск и неизвестную систему',()=>{
  scope.checkLinuxRelease('debian12','ID=debian\nVERSION_ID="12"');
  scope.checkLinuxRelease('redos8','ID="redos"\nVERSION_ID=8.0.3');
  scope.checkLinuxRelease('alt11-p11','ID=altlinux\nVERSION_ID=11.0');
  for(const text of ['ID=debian\nVERSION_ID=11','ID=altlinux\nVERSION_ID=12',''])
    expect(()=>scope.checkLinuxRelease('debian12',text)).toThrow(/LINUX_PROFILE/);
});
test('Опись отличает упоминание файла от совпадения действий и не объединяет одинаковый номер дефекта',()=>{
  const cases=[{caseId:'x',variant:'bar',sources:['tests/bar.spec.ts'],cli:[]},
    {caseId:'y',variant:'line',sources:['tests/other-bar.spec.ts'],cli:[]}];
  expect(scope.reportReferences('В `tests/bar.spec.ts` есть тест',cases)).toEqual(['x/bar']);
  expect(scope.reportReferences('Нет упоминаний',cases)).toEqual([]);
  expect(scope.reportReferences('См. other-bar.spec.ts',cases)).toEqual(['y/line']);
});
test('Общий план отклоняет повтор одной команды под двумя именами',()=>{
  const row={caseId:'a',variant:'default',title:'x',legacyIds:['a'],sources:['file'],gaps:[],
    platforms:['windows'],hosts:['powerpoint'],dataIds:[],nodeId:'same'};
  expect(()=>scope.planScope([row,{...row,caseId:'b',legacyIds:['b']}],PARITY_PROFILES[2]!)).toThrow(/Повтор запуска/);
});
test('29182/B8-2: перенос и очистка не возвращают исходные адреса при тех же числах',()=>{
  expect(formulas.matchesLinkedFormulas(1,['=10+5-7','=СУММ(B3:C3)','=B3+C3'])).toBe(true);
  expect(formulas.matchesLinkedFormulas(2,['=10+5-7','=SUM(B3:C3)','=B3+C3'])).toBe(false);
  expect(formulas.matchesLinkedFormulas(2,['=10+5-7','=SUM(C4:D4)','=C4+D4'])).toBe(true);
});
test('28670: проверяются дроби, суммы и изменение закрытой сводной',()=>{
  const values=[[10,20,50,60],[.01,.02,.05,.06],[30,40,70,80],[.03,.04,.07,.08]];
  refresh.checkPercent(values);
  expect(()=>refresh.checkPercent([values[0]!,[1,2,5,6],...values.slice(2)])).toThrow();
  expect(()=>refresh.checkPercent([values[0]!,values[3]!,values[2]!,values[1]!])).toThrow();
  refresh.checkPivot(values,[[37,20,50,60],...values.slice(1)],10,37);
  expect(()=>refresh.checkPivot(values,values,10,37)).toThrow();
  expect(()=>refresh.checkPivot(values,[[37,20,50,61],...values.slice(1)],10,37)).toThrow();
  const book={values,source:'book.xlsx',sheet:'ValuesColumns',range:'C4:I13'};
  const changed={...book,values:[[37,20,50,60],...values.slice(1)]};
  refresh.checkClosedPivot(book,changed);
  expect(()=>refresh.checkClosedPivot(book,{...changed,source:'other.xlsx'})).toThrow();
  expect(()=>refresh.checkClosedPivot(book,{...changed,sheet:'Raw'})).toThrow();
});
test('Mac: совпадение заголовка в другом файле или два совпадения не разрешают запуск',()=>{
  const target={file:'example.spec.ts',title:'B2: 1.5'};
  scope.assertCandidate(target,['example.spec.ts:34:B2: 1.5']);
  for(const keys of [[],['another.spec.ts:34:B2: 1.5'],['example.spec.ts:34:B2: 125'],
    ['example.spec.ts:34:B2: 1.5','example.spec.ts:35:B2: 1.5']])
    expect(()=>scope.assertCandidate(target,keys)).toThrow(/MAC_SCOPE/);
});

test('Office Mac: выбор сценария сохраняет оба разрешения и проверяет хост',()=>{
  const args=['Excel','42','/tmp/test.xlsx','126','/tmp/run','--allow-native','--allow-global-input'];
  expect(scope.officeArgs('excel',args)).toEqual(args);
  expect(()=>scope.officeArgs('powerpoint',args)).toThrow();
  expect(()=>scope.officeArgs('excel',args.slice(0,-1))).toThrow();
});

test('Опись 8da988a защищает диалог языка и обе разные карточки BUG-R7-BAR-023',async()=>{
  const baseline = JSON.parse(await readFile('configs/scenario-baseline.json','utf8'));
  for (const id of ['80c4621ed02bc7f7cef1-06c77837cf8c7babfe63:default',
    'report:BUG-R7-BAR-023:enterprise-license-lost-after-restart',
    'report:BUG-R7-BAR-023:percent-label-half-rounding']) {
    const legacy = baseline.legacy.filter((item:string)=>item!==id);
    expect(()=>scope.checkCoverage(baseline,{...baseline,legacy})).toThrow(id);
  }
});
test('Сверка с исходной описью замечает замену варианта и потерю команды при том же числе строк',()=>{
  const reference={legacy:['a','b'],cli:['one','two']};
  scope.checkCoverage(reference,{legacy:['b','a'],cli:['two','one']});
  expect(()=>scope.checkCoverage(reference,{...reference,legacy:['a','c']})).toThrow(/b/);
  expect(()=>scope.checkCoverage(reference,{...reference,cli:['two','three']})).toThrow(/one/);
});
test('Применимость хоста проверяется до выбора адаптера',()=>{
  const row={caseId:'x',variant:'default',title:'x',legacyIds:['x'],sources:['x'],gaps:[],
    platforms:['windows'],hosts:['powerpoint'],dataIds:[]};
  expect(scope.planScope([row],PARITY_PROFILES[8]!)[0]?.status).toBe('NOT_RUN');
  expect(scope.planScope([row],PARITY_PROFILES[2]!)[0]?.status).toBe('TESTABILITY_GAP');
});

test('Одна проверка типа обнаруживает неверную модель, закрытый редактор и замену OLE', async () => {
  expect(()=>charts.assertOpenChart('bar',{chartType:'line',editorOpen:true})).toThrow(/bar/);
  expect(()=>charts.assertOpenChart('bar',{chartType:'bar',editorOpen:false})).toThrow(/bar/);
  expect(()=>charts.assertSavedCharts(['bar','line'],['bar','bar'])).toThrow(/line/);
  charts.assertSavedCharts(['line','bar'],['bar','line']);
});

test('Один тип диаграммы связывает два прежних ID и отдельный пакетный запуск', () => {
  const base = {variant:'default',sources:['test'],dataIds:[],gaps:[],hosts:['r7-presentations']};
  const rows = scope.mergeChartCases([
    {...base,caseId:'win',legacyIds:['a'],nodeId:'a',platforms:['windows'],
      sources:['tests/r7-desktop/chart-family-runtime-smoke.spec.ts'],title:'circular: сохраняет и гидратирует pie'},
    {...base,caseId:'mac',legacyIds:['b'],nodeId:'b',platforms:['macos'],
      sources:['tests/r7-macos/chart-types.spec.ts'],title:'Mac-type-pie-save-reopen'}
  ]);
  const pie = rows.filter(row=>row.caseId==='chart-save-reopen' && row.variant==='pie');
  expect(pie).toHaveLength(1);
  expect(pie[0]!.legacyIds).toEqual(['a','b']);
  expect(scope.planScope(pie,PARITY_PROFILES[0]!)[0]?.nodeId).toBe('a');
  expect(scope.planScope(pie,PARITY_PROFILES[4]!)[0]?.nodeId).toBe('b');
  expect(scope.planScope(pie,PARITY_PROFILES[8]!)[0]?.status).toBe('SELECTED');
});

test('FB-21196-04: актуальность всех строк не скрывает старое значение на слайде 12', async () => {
  const {input,sources,rows,adapter,steps} = await bulkCase();
  const check = (items: typeof rows) => bulk.linkErrors(input, sources, items, 202);
  expect(check(rows)).toEqual([]);
  for (const delta of [{value:777},{source:'large.xlsx'},{sheet:'Raw'},{range:'A1:J11'}])
    expect(check(rows.map(r=>r.slide===12?{...r,...delta}:r))).toEqual([12]);
  expect(check(rows.slice(0,52))).toEqual([53]);
  expect(check([...rows,rows[0]!])).toEqual([1]);
  adapter.reopenAndRead = async () => rows.map(r=>r.slide===12?{...r,value:777}:r);
  await expect(bulk.runBulkLinks(adapter,input)).rejects.toThrow(/12/);
  expect(steps.at(-1)).toBe('close');
});

test('Р‑7 Windows: B2 читается из первого ряда единственной OLE-диаграммы на первом слайде',()=>{
  const shape={storage:'ole' as const,slideNumber:1,chartType:'bar',shapeName:'chart',schemaVersion:1,
    editorVersion:'1',model:{datasets:[{values:[123,8]},{values:[8,8]}]}};
  expect(windowsCharts.savedObservation([shape])).toEqual({type:'bar',value:123,placement:'slide'});
  for(const shapes of [[],[shape,shape],[{...shape,slideNumber:2}],[{...shape,model:{}}]])
    expect(()=>windowsCharts.savedObservation(shapes)).toThrow();
});
test('CHART-PERSISTENCE/bar: сохранённый документ и открытая модель проверяются отдельно',async()=>{
  const calls:string[]=[];
  const model={type:'bar',value:8,placement:'sheet' as const};
  const adapter:charts.ChartPersistenceAdapter={
    placement:'sheet',
    async create(type){calls.push(type);},
    async edit(cell,value){calls.push(`${cell}:${value}`);},
    async save(){calls.push('save');},
    async readSaved(){calls.push('saved');return model;},
    async reopen(){calls.push('open');},
    async readReopened(){calls.push('reopened');return model;},
    async close(){calls.push('close');}
  };
  await charts.runChartPersistence(adapter,'bar');
  expect(calls).toEqual(['bar','B2:1','B2:8','save','saved','open','reopened','close']);
  for(const phase of ['readSaved','readReopened'] as const) {
    for(const change of [{type:'line'},{value:1},{placement:'slide'}]) {
      calls.length=0;
      await expect(charts.runChartPersistence({...adapter,[phase]:async()=>({...model,...change})},'bar'))
        .rejects.toThrow(/bar/);
      expect(calls.filter(x=>x==='close')).toHaveLength(1);
    }
  }
  const missing=Error('Нет файла'),cleanup=Error('Не закрыт');
  await expect(charts.runChartPersistence({...adapter,async readSaved(){throw missing;},
    async close(){throw cleanup;}},'bar')).rejects.toMatchObject({errors:[missing,cleanup]});
});

test('Паритет: происхождение Excel не ограничивает обязательные профили',()=>{
  const row:scope.ScopeRow={caseId:'example',variant:'bar',title:'Пример',legacyIds:['old'],
    sources:['excel'],hosts:['excel'],platforms:['windows'],gaps:[],dataIds:[],shared:true};
  const results=PARITY_PROFILES.map((profile,i)=>scope.compareRoutes([row],profile,i?[row]:[]));
  expect(results.flatMap(r=>r.required)).toHaveLength(14);
  expect(results[0]?.missing).toEqual([['example','bar']]);
  expect(results[0]?.status).toBe('TESTABILITY_GAP');
  expect(results.slice(1).every(r=>r.status==='NOT_RUN')).toBe(true);
  const profile=PARITY_PROFILES[0]!;
  expect(scope.compareRoutes([row],profile,[{...row,caseId:'other'}])).toMatchObject({
    missing:[['example','bar']],extra:[['other','bar']]});
  expect(()=>scope.compareRoutes([row],profile,[row,row])).toThrow(/Повтор/);
  expect(scope.applicability({...row,shared:false},profile)).toBe('UNKNOWN');
  expect(scope.applicability({...row,gaps:['нет входа']},profile)).toBe('REQUIRED');
  const exclusion={owner:'QA',source:'requirement',reason:'Только таблицы'};
  const except=(reason:string)=>({...row,exclusions:{[profile.id]:{...exclusion,reason}}});
  expect(()=>scope.applicability(except(' '),profile)).toThrow(/исключение/);
  expect(scope.applicability(except(exclusion.reason),profile)).toBe('NOT_APPLICABLE');
  expect(scope.applicability(except(exclusion.reason),PARITY_PROFILES[1]!)).toBe('REQUIRED');
});
test('Все профили получают одни ID; неподключённый адаптер сохраняет пробел', () => {
  const row = {caseId:'links',variant:'53',title:'Обновить',legacyIds:['x'],sources:['design'],
    gaps:[],platforms:['windows'],hosts:['r7-presentations'],dataIds:[]};
  expect(PARITY_PROFILES).toHaveLength(14);
  for(const profile of PARITY_PROFILES) {
    const plan=scope.planScope([row,{...row,variant:'15'}],profile);
    expect(plan.map(item=>[item.caseId,item.variant])).toEqual([['links','53'],['links','15']]);
    if(profile.platform==='linux') expect(plan[0]!.status).toBe(
      profile.host==='r7-presentations'?'TESTABILITY_GAP':'NOT_RUN');
  }
});
test('Выбор варианта изолирует оси окружения и запрещает посторонние переменные',()=>{
  const original={SLIDER_CLOSE_CHART_TYPE:'bar',OTHER:'keep'};
  const keys=['SLIDER_CLOSE_CHART_TYPE'];
  expect(scope.variantEnvironment(original,keys,{})).toEqual({OTHER:'keep'});
  expect(scope.variantEnvironment(original,keys,{SLIDER_CLOSE_CHART_TYPE:'100percent'}))
    .toEqual({OTHER:'keep',SLIDER_CLOSE_CHART_TYPE:'100percent'});
  expect(()=>scope.variantEnvironment(original,keys,{PATH:'bad'})).toThrow();
  expect(original.SLIDER_CLOSE_CHART_TYPE).toBe('bar');
});

test('Общая опись сохраняет варианты, идентичные заголовки и связи с входами', () => {
  const rows = ['open','closed'].map(variant => ({
    caseId: 'pivot', variant, legacyIds: [variant], dataIds: ['book'], sources: ['design.md'],
    gaps: [], title: 'Обновить', hosts: ['excel'], platforms: ['windows']
  }));
  const check = (items: typeof rows) => scope.validateScope(items, ['open','closed'], ['book']);
  expect(check(rows)).toEqual([]);
  expect(check(rows.slice(1))).toContain('Нет варианта: open');
  expect(check([...rows,rows[0]!])).toContain('Повтор: pivot/open');
  expect(check([rows[0]!,{...rows[1]!,legacyIds:['open']}])).toContain('Повтор источника: open');
  expect(check([{...rows[0]!,dataIds:['other']},rows[1]!])).toContain('Нет входа: other');
});
import path from 'node:path';
import {
  PARITY_PROFILES, evaluateParity, expandVariants, matchOracleObservation, matchOracleSequence,
  decideApplicability, evaluateScenarios, manifestContentKey, parseCliInvocation, parseParityManifest, parseParityReceipt,
  parseVariantAxes, reconcileBaselineIds, reconcileReferenceScenarioVariants, reconcileVariantReference,
  REFERENCE_VALUE_POLICIES, variantKeyOf,
  type DeclaredVariant, type EvidenceClass, type MatchOptions, type ParityManifest, type ParityReceipt,
  type PortabilityAssessment,
  type ParityScenario, type ScenarioVariant
} from '../../src/config/platform-parity.js';
import { assessPortability, parseCapabilityRegistry } from '../../src/config/platform-portability.js';
import {
  NUMBER_FORMAT_CASE_OBLIGATIONS,
  buildNumberFormatEvidenceBinding,
  verifyNumberFormatCohortEvidence,
  type NumberFormatCohortArtifact
} from '../../src/scenarios/bar/number-format-traceability.js';
import { SCALE_BREAK_VARIANT_CONTRACTS } from '../../src/scenarios/bar/scale-break-contract.js';
import type { BarXlsxActualCell } from '../../src/scenarios/bar/bar-xlsx-cell-oracle.js';
import {
  semanticNumberFormatArtifact,
  semanticNumberFormatBinding as numberFormatBinding
} from '../fixtures/number-format-cohort-semantic.js';

/**
 * Контроль контракта паритета. Каждый отрицательный контроль строится из
 * валидного manifest v2: иначе проверка падала бы на версии, а не на
 * проверяемой ветке. Ожидаемая причина отказа проверяется явно.
 */

const profiles = PARITY_PROFILES.map(item => item.id);
const applicability = () => Object.fromEntries(PARITY_PROFILES.map(profile => [profile.id, { status: 'UNKNOWN' as const, reason: 'Целевая применимость ещё не оценена' }]));
const sourceDerived = (dimensions: Record<string, string>): ScenarioVariant[] => [{ id: variantKeyOf(dimensions), dimensions, attestation: 'SOURCE_DERIVED' }];

function scenario(extra: Partial<ParityScenario> = {}): ParityScenario {
  return {
    scenarioId: 'r7-desktop:stable-1', legacyId: 'stable-1',
    aliases: { titles: ['проверка'], legacyFile: 'tests/r7-desktop/a.spec.ts', physicalFile: 'product-tests/e2e/windows/r7-desktop/a.spec.ts' },
    component: 'annotations', primaryLayer: 'e2e', evidence: 'native', hosts: ['r7-presentations'],
    entrypoints: ['scripts/run-r7-crash-recovery.ts'],
    variants: sourceDerived({}), axes: [], criteria: ['scenario-assertions'],
    criterionTraceability: [], cohortObligations: [], variantContracts: [],
    caseIdentity: {}, migrationWave: 1,
    applicability: applicability(), oracle: { status: 'ORACLE_REVIEW_REQUIRED', basis: 'Независимый oracle ещё не подтверждён' },
    migration: 'NOT_STARTED', ...extra
  };
}

/** Валидный manifest v2: базовая точка для положительных и отрицательных контролей. */
function manifest(extra: Partial<ParityManifest> = {}): ParityManifest {
  return {
    version: 2, revision: 'rev-1', frameworkSha: 'a'.repeat(40), baselineSha256: 'b'.repeat(64),
    contentDigest: 'c'.repeat(64), contentInputs: [{ path: 'baseline', files: 1, sha256: 'd'.repeat(64) }],
    profiles: PARITY_PROFILES.map(item => ({ ...item })), scenarios: [scenario()], prerequisites: [],
    cliEntries: [{
      file: 'scripts/run-r7-crash-recovery.ts', sha256: 'e'.repeat(64), projects: ['r7-desktop'],
      selectors: ['tests/r7-desktop/a.spec.ts'], envNames: ['SLIDER_R7_RUNNER_ENABLED'], argvModes: [],
      scenarioIds: ['r7-desktop:stable-1'], variants: [], dynamicSelectors: [], openAxes: [], unresolved: [],
      profiles: [{ id: 'SLIDER_R7_RUNNER_ENABLED=true', env: { SLIDER_R7_RUNNER_ENABLED: 'true' }, argv: [], basis: 'literal' }]
    }],
    gaps: [], ...extra
  };
}

/** Manifest, в котором единственный сценарий применим ко всем 14 профилям. */
function applicableManifest(): ParityManifest {
  const value = manifest();
  for (const profile of PARITY_PROFILES) {
    const decision = value.scenarios[0]!.applicability[profile.id]!;
    const evidence = 'source:product-tests/e2e/windows/r7-desktop/a.spec.ts; assertion-portability=PASS; adapter-capability=PASS; payload-source-binding=PASS';
    const classes: EvidenceClass[] = ['assertion-portability', 'adapter-capability', 'payload-source-binding'];
    decision.status = 'APPLICABLE';
    decision.reason = 'Целевой host поддерживает сценарий; переносимость подтверждена тремя классами';
    decision.evidence = evidence;
    decision.classes = classes;
    if (profile.platform === 'macos') {
      // Окончательный статус по macOS выдаёт Mac-писатель; автор — mac-confirmed.
      decision.author = 'mac-confirmed';
      decision.confirmation = { by: 'mac-writer', reference: 'test-fixture/mac-confirmation' };
      decision.proposed = { status: 'APPLICABLE', reason: 'предложение Windows-писателя подтверждено Mac-писателем', author: 'windows-proposed' };
    } else {
      decision.author = 'windows-proposed';
    }
  }
  value.scenarios[0]!.oracle = { status: 'INDEPENDENT_CONFIRMED', basis: 'Контракт подтверждён независимым наблюдением' };
  value.scenarios[0]!.migration = 'PORTED';
  return value;
}

const payload = { packageId: 'slider-r7-linux-deb', packageSha256: 'd'.repeat(64), payloadKind: 'r7-linux-deb' as const, hostVersion: '2026.3.1', sourceRef: 'src/product-tests' };
function cell(extra: Record<string, unknown> = {}) {
  return {
    scenarioId: 'r7-desktop:stable-1', variantId: 'default', profileId: 'linux-debian12-r7-presentations', criterion: 'scenario-assertions',
    payload, status: 'PASS' as const, cleanup: { status: 'PASS' as const }, evidenceSha256: 'f'.repeat(64),
    attempts: [{ status: 'PASS' as const, at: '2026-10-29T10:00:00.000Z' }], ...extra
  };
}
const receipt = (extra: Partial<ParityReceipt> = {}): ParityReceipt => ({
  version: 2, frameworkSha: 'a'.repeat(40), manifestRevision: 'rev-1', cells: [cell() as ParityReceipt['cells'][number]], ...extra
});

/** Ожидаемая причина отказа проверяется по коду, а не «хоть что-то бросило». */
function expectManifestRejection(value: unknown, code: string): void {
  let thrown: unknown;
  try { parseParityManifest(value); } catch (error) { thrown = error; }
  expect(thrown, `ожидалась причина ${code}`).toBeInstanceOf(Error);
  expect((thrown as Error).message).toContain(code);
}

function expectReceiptRejection(value: unknown, parsed: ParityManifest, code: string): void {
  let thrown: unknown;
  try { parseParityReceipt(value, parsed); } catch (error) { thrown = error; }
  expect(thrown, `ожидалась причина ${code}`).toBeInstanceOf(Error);
  expect((thrown as Error).message).toContain(code);
}

test('каталог профилей содержит 14 целей и разделяет Linux по дистрибутивам', () => {
  expect(PARITY_PROFILES).toHaveLength(14);
  expect(new Set(profiles).size).toBe(14);
  expect(PARITY_PROFILES.filter(item => item.platform === 'linux').map(item => item.distro)).toEqual(['debian12', 'debian12', 'alt11-p11', 'alt11-p11', 'redos8', 'redos8']);
  expect(PARITY_PROFILES.every(item => item.owner === (item.platform === 'macos' ? 'macos' : 'windows-linux'))).toBe(true);
  expect(PARITY_PROFILES.filter(item => item.platform !== 'windows' && item.host === 'r7-spreadsheets').every(item => item.scopeStatus === 'DISCOVERY_REQUIRED')).toBe(true);
});

test('CLI entry разбирается на project, selectors, env и argv modes', async () => {
  const source = await readFile(path.resolve('scripts/run-r7-regression.ts'), 'utf8');
  const parsed = parseCliInvocation(source);
  expect(parsed.projects).toEqual(['r7-desktop']);
  expect(parsed.selectors).toEqual(['tests/r7-desktop/bar-regression-smoke.spec.ts']);
  expect(parsed.envNames).toContain('SLIDER_R7_ROLE');
  expect(parsed.variants).toContainEqual({ name: 'SLIDER_R7_ROLE', values: ['ENTERPRISE', 'FREE'] });
  expect(parsed.argvModes).toContain('argv-positional');
});

test('идентификатор варианта инъективен и не сворачивает измерения', () => {
  expect(variantKeyOf({})).toBe('default');
  expect(variantKeyOf({ B: '2', A: '1' })).toBe('A=1|B=2');
  expect(variantKeyOf({ A: '1', B: '2' })).toBe('A=1|B=2');
  expect(variantKeyOf({ A: '1' })).not.toBe(variantKeyOf({ A: '1', B: '2' }));
});

test('вариант-оси берутся из spec-исходника, а не только из CLI', () => {
  const axes = parseVariantAxes('const roles=(process.env.SLIDER_R7_ROLE??"FREE").split(",");\nconst types=(process.env.SLIDER_TYPES??"bar,groupedBar").split(",");\nconst save=process.env.SLIDER_SAVE==="keyboard"?"keyboard":"api";');
  expect(axes).toContainEqual({ name: 'SLIDER_R7_ROLE', kind: 'role', values: ['FREE'], baseline: ['FREE'], branch: false, evidence: 'spec-default' });
  expect(axes).toContainEqual({ name: 'SLIDER_TYPES', kind: 'chart-type', values: ['bar', 'groupedBar'], baseline: ['bar', 'groupedBar'], branch: false, evidence: 'spec-default' });
  expect(axes.find(item => item.name === 'SLIDER_SAVE')).toEqual({ name: 'SLIDER_SAVE', kind: 'entry-mode', values: ['keyboard', 'false'], baseline: ['false'], branch: true, evidence: 'spec-default' });
  expect(expandVariants([
    { name: 'SLIDER_R7_ROLE', kind: 'role', values: ['FREE', 'ENTERPRISE'], baseline: ['FREE'], branch: false, evidence: 'cli-literal' },
    { name: 'SLIDER_TYPES', kind: 'chart-type', values: ['bar', 'line'], baseline: ['bar'], branch: false, evidence: 'spec-default' }
  ])).toEqual([
    { id: 'SLIDER_R7_ROLE=FREE|SLIDER_TYPES=bar', dimensions: { SLIDER_R7_ROLE: 'FREE', SLIDER_TYPES: 'bar' }, attestation: 'SOURCE_DERIVED' },
    { id: 'SLIDER_R7_ROLE=FREE|SLIDER_TYPES=line', dimensions: { SLIDER_R7_ROLE: 'FREE', SLIDER_TYPES: 'line' }, attestation: 'SOURCE_DERIVED' },
    { id: 'SLIDER_R7_ROLE=ENTERPRISE|SLIDER_TYPES=bar', dimensions: { SLIDER_R7_ROLE: 'ENTERPRISE', SLIDER_TYPES: 'bar' }, attestation: 'SOURCE_DERIVED' },
    { id: 'SLIDER_R7_ROLE=ENTERPRISE|SLIDER_TYPES=line', dimensions: { SLIDER_R7_ROLE: 'ENTERPRISE', SLIDER_TYPES: 'line' }, attestation: 'SOURCE_DERIVED' }
  ]);
});

test('валидный manifest v2 принимается и содержит ожидаемые инварианты', () => {
  const parsed = parseParityManifest(manifest());
  expect(parsed.version).toBe(2);
  expect(parsed.scenarios).toHaveLength(1);
  expect(parsed.scenarios[0]!.variants[0]!.attestation).toBe('SOURCE_DERIVED');
  expect(parsed.cliEntries[0]!.profiles[0]!.basis).toBe('literal');
});

for (const [name, mutate, code] of [
  ['duplicate scenario', (value: ParityManifest) => { value.scenarios.push(scenario()); }, 'PARITY_DUPLICATE_SCENARIO'],
  ['missing variants', (value: ParityManifest) => { value.scenarios[0]!.variants = []; }, 'PARITY_VARIANTS_MISSING'],
  ['duplicate variant', (value: ParityManifest) => { value.scenarios[0]!.variants.push({ id: 'default', dimensions: {}, attestation: 'SOURCE_DERIVED' }); }, 'PARITY_DUPLICATE_VARIANT'],
  ['variant without attestation', (value: ParityManifest) => { value.scenarios[0]!.variants = [{ id: 'default', dimensions: {} } as unknown as ScenarioVariant]; }, 'PARITY_VARIANT_ATTESTATION'],
  ['unknown attestation', (value: ParityManifest) => { value.scenarios[0]!.variants = [{ id: 'default', dimensions: {}, attestation: 'GUESSED' } as unknown as ScenarioVariant]; }, 'PARITY_VARIANT_ATTESTATION'],
  ['applicability incomplete', (value: ParityManifest) => { delete value.scenarios[0]!.applicability['linux-redos8-r7-presentations']; }, 'PARITY_APPLICABILITY_INCOMPLETE'],
  ['applicability unknown profile', (value: ParityManifest) => { value.scenarios[0]!.applicability['windows-linux-mystery'] = { status: 'UNKNOWN', reason: 'нет такого профиля' }; }, 'PARITY_APPLICABILITY_UNKNOWN_PROFILE'],
  ['product without component', (value: ParityManifest) => { value.scenarios[0]!.component = ''; }, 'PARITY_SCENARIO_COMPONENT'],
  ['scenario without entrypoint', (value: ParityManifest) => { value.scenarios[0]!.entrypoints = []; }, 'PARITY_ENTRYPOINTS'],
  ['cli without scenarios and without reason', (value: ParityManifest) => { value.cliEntries[0]!.scenarioIds = []; }, 'PARITY_CLI_UNEXPLAINED'],
  ['cli with unknown scenario', (value: ParityManifest) => { value.cliEntries[0]!.scenarioIds = ['r7-desktop:missing']; }, 'PARITY_CLI_UNKNOWN_SCENARIO'],
  ['unknown manifest field', (value: ParityManifest) => { (value as unknown as Record<string, unknown>).extra = true; }, 'PARITY_MANIFEST_UNKNOWN_FIELD'],
  ['unsupported version', (value: ParityManifest) => { value.version = 1 as unknown as 2; }, 'PARITY_MANIFEST_VERSION'],
  ['missing content digest', (value: ParityManifest) => { value.contentDigest = ''; }, 'PARITY_MANIFEST_DIGEST'],
  ['empty content inputs', (value: ParityManifest) => { value.contentInputs = []; }, 'PARITY_MANIFEST_INPUTS'],
  ['profile catalog drift', (value: ParityManifest) => { value.profiles = [...value.profiles].reverse(); }, 'PARITY_PROFILE_CATALOG_DRIFT'],
  ['duplicate cli profile', (value: ParityManifest) => { value.cliEntries[0]!.profiles.push({ ...value.cliEntries[0]!.profiles[0]! }); }, 'PARITY_CLI_PROFILE_DUPLICATE']
] as Array<[string, (value: ParityManifest) => void, string]>) {
  test(`manifest отклоняет ${name}`, () => {
    const value = manifest();
    mutate(value);
    expectManifestRejection(value, code);
  });
}

test('NOT_APPLICABLE без основания не принимается, UNKNOWN остаётся видимым', () => {
  const unevidenced = manifest();
  unevidenced.scenarios[0]!.applicability['windows-r7-presentations'] = { status: 'NOT_APPLICABLE', reason: '' };
  expectManifestRejection(unevidenced, 'PARITY_NA_UNEVIDENCED');
  const evidenced = manifest();
  evidenced.scenarios[0]!.applicability['windows-r7-presentations'] = { status: 'NOT_APPLICABLE', reason: 'MS Office для Linux не существует', evidence: 'source:docs/platform-parity-plan.md' };
  expect(parseParityManifest(evidenced).scenarios[0]!.applicability['windows-r7-presentations']!.status).toBe('NOT_APPLICABLE');
  expect(parseParityManifest(manifest()).scenarios[0]!.applicability['macos-excel']!.status).toBe('UNKNOWN');
});

for (const [name, mutate, code] of [
  ['stale revision', (value: ParityReceipt) => { value.manifestRevision = 'rev-0'; }, 'PARITY_RECEIPT_STALE'],
  ['unsupported version', (value: ParityReceipt) => { value.version = 1 as unknown as 2; }, 'PARITY_RECEIPT_VERSION'],
  ['unknown scenario', (value: ParityReceipt) => { value.cells[0]!.scenarioId = 'r7-desktop:missing'; }, 'PARITY_UNKNOWN_CELL'],
  ['unknown variant', (value: ParityReceipt) => { value.cells[0]!.variantId = 'SLIDER_R7_ROLE=FREE'; }, 'PARITY_UNKNOWN_CELL'],
  ['unknown profile', (value: ParityReceipt) => { value.cells[0]!.profileId = 'linux-mystery-r7-presentations'; }, 'PARITY_UNKNOWN_CELL'],
  ['unknown criterion', (value: ParityReceipt) => { value.cells[0]!.criterion = 'invented-criterion'; }, 'PARITY_UNKNOWN_CRITERION'],
  ['payload without identity', (value: ParityReceipt) => { value.cells[0]!.payload = { packageId: '', packageSha256: '', payloadKind: 'r7-linux-deb', hostVersion: '', sourceRef: '' }; }, 'PARITY_PAYLOAD_UNBOUND'],
  ['payload of another target', (value: ParityReceipt) => { value.cells[0]!.payload = { ...payload, payloadKind: 'r7-windows-installer' }; }, 'PARITY_PAYLOAD_TARGET_MISMATCH'],
  ['pass without evidence', (value: ParityReceipt) => { delete value.cells[0]!.evidenceSha256; }, 'PARITY_EVIDENCE_HASH'],
  ['cleanup unknown', (value: ParityReceipt) => { value.cells[0]!.cleanup = { status: 'UNKNOWN' as unknown as 'PASS' }; }, 'PARITY_CLEANUP_STATUS'],
  ['no attempts', (value: ParityReceipt) => { value.cells[0]!.attempts = []; }, 'PARITY_ATTEMPTS_MISSING'],
  ['duplicate cell', (value: ParityReceipt) => { value.cells.push({ ...value.cells[0]! }); }, 'PARITY_DUPLICATE_CELL']
] as Array<[string, (value: ParityReceipt) => void, string]>) {
  test(`receipt отклоняет ${name}`, () => {
    const value = receipt();
    mutate(value);
    expectReceiptRejection(value, parseParityManifest(manifest()), code);
  });
}

test('смена базового коммита исходников не делает receipt устаревшим (D5)', () => {
  const parsed = parseParityManifest(manifest());
  const value = receipt();
  value.frameworkSha = 'e'.repeat(40);
  expect(() => parseParityReceipt(value, parsed)).not.toThrow();
  const stale = receipt();
  stale.manifestRevision = 'rev-0';
  expect(() => parseParityReceipt(stale, parsed)).toThrow('PARITY_RECEIPT_STALE');
});

test('непривязанный payload принимается формально, но блокирует готовность', () => {
  const parsed = parseParityManifest(applicableManifest());
  const value = receipt();
  value.cells[0]!.payload = { ...payload, sourceRef: 'PAYLOAD_UNBOUND' };
  expect(() => parseParityReceipt(value, parsed)).not.toThrow();
  const coverage = evaluateParity(parsed, [parseParityReceipt(value, parsed)]);
  expect(coverage.unboundPayloads).toBe(1);
  expect(coverage.blockers).toContain('PAYLOAD_UNBOUND');
  expect(coverage.ready).toBe(false);
  expect(coverage.productVerdict).toBe('UNDETERMINED');
});

test('retries не стирают первый сбой и не превращаются в PASS', () => {
  const parsed = parseParityManifest(applicableManifest());
  const first = receipt();
  first.cells[0]!.status = 'PASS';
  first.cells[0]!.attempts = [{ status: 'FAIL', at: '2026-10-29T10:00:00.000Z' }, { status: 'PASS', at: '2026-10-29T10:05:00.000Z' }];
  const coverage = evaluateParity(parsed, [parseParityReceipt(first, parsed)]);
  expect(coverage.firstAttemptFailures).toBe(1);
  expect(coverage.failed).toBe(0);
  expect(coverage.passed).toBe(1);
  expect(coverage.history[0]!.attempts.map(item => item.status)).toEqual(['FAIL', 'PASS']);
  const unresolved = receipt();
  unresolved.cells[0]!.status = 'FAIL';
  unresolved.cells[0]!.attempts = [{ status: 'FAIL', at: '2026-10-29T10:00:00.000Z' }];
  const failed = evaluateParity(parsed, [parseParityReceipt(unresolved, parsed)]);
  expect(failed.failed).toBe(1);
  expect(failed.blockers).toContain('FAILED');
  expect(failed.productVerdict).toBe('FAIL');
});

test('skip, not-run, testability gap и cleanup FAIL блокируют полноту', () => {
  const cases: Array<[string, Record<string, unknown>, string]> = [
    ['skip', { status: 'SKIP' }, 'skipped'],
    ['not-run', { status: 'NOT_RUN' }, 'notRun'],
    ['gap', { status: 'TESTABILITY_GAP' }, 'testabilityGap'],
    ['cleanup', { cleanup: { status: 'FAIL' } }, 'failed']
  ];
  const parsed = parseParityManifest(applicableManifest());
  for (const [name, patch, counter] of cases) {
    const value = receipt();
    Object.assign(value.cells[0]!, patch);
    const coverage = evaluateParity(parsed, [parseParityReceipt(value, parsed)]);
    expect(coverage.ready, name).toBe(false);
    expect((coverage as unknown as Record<string, number>)[counter], name).toBeGreaterThan(0);
    expect(coverage.blockers.length, name).toBeGreaterThan(0);
  }
});

test('дубликаты ячеек из разных receipts не завышают покрытие', () => {
  const parsed = parseParityManifest(applicableManifest());
  const first = parseParityReceipt(receipt(), parsed);
  const second = parseParityReceipt(receipt(), parsed);
  const coverage = evaluateParity(parsed, [first, second]);
  expect(coverage.duplicatesIgnored).toBe(1);
  expect(coverage.passed).toBe(1);
  expect(coverage.expected).toBe(14);
  expect(coverage.coverage).toBeCloseTo(1 / 14, 5);
});

test('UNKNOWN не попадает в знаменатель, но блокирует готовность', () => {
  const parsed = parseParityManifest(manifest());
  const coverage = evaluateParity(parsed, [parseParityReceipt(receipt(), parsed)]);
  expect(coverage.expected).toBe(0);
  expect(coverage.unknownApplicability).toBe(14);
  expect(coverage.outOfScope).toBe(1);
  expect(coverage.ready).toBe(false);
  expect(coverage.blockers).toContain('UNKNOWN_APPLICABILITY');
});

test('N/A не входит в знаменатель, Applicability-решение задаёт ожидаемые ячейки', () => {
  const decided = applicableManifest();
  for (const [id, decision] of Object.entries(decided.scenarios[0]!.applicability)) {
    if (id === 'linux-debian12-r7-presentations') continue;
    decision.status = 'NOT_APPLICABLE';
    decision.reason = 'host вне матрицы переноса';
    decision.evidence = 'source:docs/platform-parity-plan.md';
  }
  const parsed = parseParityManifest(decided);
  const coverage = evaluateParity(parsed, [parseParityReceipt(receipt(), parsed)]);
  expect(coverage.expected).toBe(1);
  expect(coverage.notApplicable).toBe(13);
  expect(coverage.unknownApplicability).toBe(0);
  expect(coverage.notRun).toBe(0);
  expect(coverage.passed).toBe(1);
  expect(coverage.ready).toBe(true);
  expect(coverage.readiness).toBe('READY');
  expect(coverage.productVerdict).toBe('PASS');
});

test('готовность требует закрытых oracle, migration и всех применимых ячеек', () => {
  const parsed = parseParityManifest(applicableManifest());
  const cells = PARITY_PROFILES.map(profile => cell({ profileId: profile.id, payload: { ...payload, payloadKind: profile.payloadKind } }));
  const full = evaluateParity(parsed, [parseParityReceipt(receipt({ cells: cells as ParityReceipt['cells'] }), parsed)]);
  expect(full.expected).toBe(14);
  expect(full.attempted).toBe(14);
  expect(full.passed).toBe(14);
  expect(full.ready).toBe(true);
  expect(full.coverage).toBe(1);
  expect(full.blockers).toEqual([]);

  const unported = applicableManifest();
  unported.scenarios[0]!.migration = 'IN_PROGRESS';
  const unportedParsed = parseParityManifest(unported);
  const blocked = evaluateParity(unportedParsed, [parseParityReceipt(receipt({ cells: cells as ParityReceipt['cells'] }), unportedParsed)]);
  expect(blocked.ready).toBe(false);
  expect(blocked.blockers).toContain('MIGRATION_INCOMPLETE');
  expect(blocked.productVerdict).toBe('UNDETERMINED');
});

test('ключ содержимого манифеста не зависит от SHA сборки, но зависит от содержимого', () => {
  const first = manifest();
  const rebuilt = manifest({ frameworkSha: 'f'.repeat(40) });
  expect(manifestContentKey(first)).toBe(manifestContentKey(rebuilt));
  expect(manifestContentKey(first)).not.toBe(manifestContentKey(manifest({ revision: 'rev-2' })));
  expect(manifestContentKey(first)).not.toBe(manifestContentKey(manifest({ contentDigest: '9'.repeat(64) })));
});

/** Готовый сценарий: применим, oracle подтверждён, миграция завершена. */
function readyManifest(): ParityManifest {
  const value = manifest();
  const scenario = value.scenarios[0]!;
  scenario.applicability['linux-debian12-r7-presentations'] = { status: 'APPLICABLE', reason: 'целевой host поддерживает сценарий' };
  scenario.oracle = { status: 'INDEPENDENT_CONFIRMED', basis: 'подтверждено независимым наблюдением' };
  scenario.migration = 'PORTED';
  scenario.variants = [{ id: 'default', dimensions: {}, attestation: 'INDEPENDENT_CONFIRMED' }];
  return value;
}

function readyReceipt(value: ParityManifest, patch: Record<string, unknown> = {}): ParityReceipt {
  return {
    version: 2, frameworkSha: value.frameworkSha, manifestRevision: value.revision,
    cells: [{
      scenarioId: 'r7-desktop:stable-1', variantId: 'default', profileId: 'linux-debian12-r7-presentations',
      criterion: 'scenario-assertions', payload: { ...payload, payloadKind: 'r7-linux-deb' },
      status: 'PASS', cleanup: { status: 'PASS' }, evidenceSha256: 'f'.repeat(64),
      attempts: [{ status: 'PASS', at: '2026-10-29T10:00:00.000Z' }], ...patch
    }]
  };
}

test('negative control: потерянный baseline ID блокирует полноту с указанием сценария', () => {
  const value = readyManifest();
  const reconciliation = reconcileBaselineIds(value, ['stable-1', 'stable-2']);
  expect(reconciliation.missing).toEqual(['stable-2']);
  expect(reconciliation.duplicated).toEqual([]);
  expect(reconciliation.missing[0]).toContain('stable-2');
});

test('negative control: сверка reference различает identity, source-rejected selector и реальную потерю', () => {
  const value = scenario({
    caseIdentity: { SLIDER_CASE_TYPE: 'table' },
    axes: [{
      name: 'SLIDER_MODE', kind: 'entry-mode', values: ['base', 'extra'],
      baseline: ['base'], branch: false, evidence: 'spec-default'
    }],
    variants: sourceDerived({ SLIDER_MODE: 'base' })
  });
  const reconciliation = reconcileReferenceScenarioVariants({
    'SLIDER_CASE_TYPE=table|SLIDER_MODE=base': {
      SLIDER_CASE_TYPE: 'table', SLIDER_MODE: 'base'
    },
    'SLIDER_CASE_TYPE=bar|SLIDER_MODE=base': {
      SLIDER_CASE_TYPE: 'bar', SLIDER_MODE: 'base'
    },
    'SLIDER_MODE=base|SLIDER_SELECTOR_CASES=unit sentinel': {
      SLIDER_MODE: 'base', SLIDER_SELECTOR_CASES: 'unit sentinel'
    },
    'SLIDER_MODE=extra': { SLIDER_MODE: 'extra' }
  }, value, [{
    scenarioId: value.scenarioId,
    axis: 'SLIDER_SELECTOR_CASES',
    grammar: 'comma-separated-selection',
    allowedValues: ['known case'],
    evidenceFile: 'tests/fixtures/selector-contract.ts'
  }]);

  expect(reconciliation.rows.map(row => ({ sourceId: row.sourceId, status: row.status, projectedId: row.projectedId }))).toEqual([
    {
      sourceId: 'SLIDER_CASE_TYPE=table|SLIDER_MODE=base',
      status: 'IDENTITY_REDUNDANT', projectedId: 'SLIDER_MODE=base'
    },
    {
      sourceId: 'SLIDER_CASE_TYPE=bar|SLIDER_MODE=base',
      status: 'IDENTITY_CONFLICT', projectedId: undefined
    },
    {
      sourceId: 'SLIDER_MODE=base|SLIDER_SELECTOR_CASES=unit sentinel',
      status: 'SOURCE_REJECTED', projectedId: undefined
    },
    {
      sourceId: 'SLIDER_MODE=extra', status: 'MISSING', projectedId: 'SLIDER_MODE=extra'
    }
  ]);
  expect(reconciliation.expectedIds).toEqual(['SLIDER_MODE=base', 'SLIDER_MODE=extra']);
  expect(reconciliation.missingIds).toEqual(['SLIDER_MODE=extra']);
  expect(reconciliation.extraIds).toEqual([]);
});

test('D17: audit-boundary не проецирует product openAxis в default', async () => {
  const value = JSON.parse(await readFile(path.join(process.cwd(), 'configs/platform-parity-manifest.json'), 'utf8')) as ParityManifest;
  const scenarioId = 'r7-desktop:0b9b65c5f06305cb7345-85fd02b82010637df280';
  const current = value.scenarios.find(item => item.scenarioId === scenarioId)!;
  const mutated = structuredClone(current);
  mutated.axes = [];
  mutated.variants = [{ id: 'default', dimensions: {}, attestation: 'INDEPENDENT_CONFIRMED' }];
  value.scenarios = value.scenarios.map(item => item.scenarioId === scenarioId ? mutated : item);

  const result = reconcileVariantReference({
    revision: 'd17-fixture', variants: 2, scenarios: {
      [scenarioId]: {
        'SLIDER_SCALE_BREAK_CHART_TYPE=bar': { SLIDER_SCALE_BREAK_CHART_TYPE: 'bar' },
        'SLIDER_SCALE_BREAK_CHART_TYPE=groupedBar': { SLIDER_SCALE_BREAK_CHART_TYPE: 'groupedBar' }
      }
    }
  }, value, REFERENCE_VALUE_POLICIES);

  expect(result.normalizedMissing).toBe(2);
  expect(result.scenarios.find(item => item.scenarioId === scenarioId)?.missingIds).toEqual([
    'SLIDER_SCALE_BREAK_CHART_TYPE=bar',
    'SLIDER_SCALE_BREAK_CHART_TYPE=groupedBar'
  ]);
});

test('D17: finite number-format selector сохраняет 12 source cases и отклоняет только чужой sentinel', async () => {
  const policy = REFERENCE_VALUE_POLICIES.find(item => item.axis === 'SLIDER_R7_FORMAT_MATRIX_CASES')!;
  expect(policy.allowedValues).toHaveLength(12);
  expect(policy.allowedValues).toEqual([
    'general', 'integer', 'decimal-2', 'percent-2', 'currency', 'negative',
    'date', 'time', 'scientific', 'custom-unit', 'zero-hidden', 'blank-cell'
  ]);
  expect(policy.allowedValues).not.toContain('literal ; value,case B');

  expect(policy.evidenceFile).toBe('src/scenarios/bar/number-format-traceability.ts');
  expect(NUMBER_FORMAT_CASE_OBLIGATIONS.map(item => item.caseId)).toEqual(policy.allowedValues);
});

test('D18: matrix selector policy принимает source grammar и отклоняет unknown token', async () => {
  const value = JSON.parse(await readFile(path.join(process.cwd(), 'configs/platform-parity-manifest.json'), 'utf8')) as ParityManifest;
  const policy = REFERENCE_VALUE_POLICIES.find(item => item.axis === 'SLIDER_R7_FORMAT_MATRIX_CASES')!;
  const matrix = value.scenarios.find(item => item.scenarioId === policy.scenarioId)!;
  const accepted = ['general', 'general,integer', ' general , integer ', 'general,general', 'general,,integer', '', ', ,'];

  for (const selection of accepted) {
    const dimensions = { SLIDER_R7_FORMAT_MATRIX_CASES: selection, SLIDER_XLSX_CHART_TYPE: 'bar' };
    const result = reconcileVariantReference({
      revision: 'd18-fixture', variants: 1,
      scenarios: { [matrix.scenarioId]: { [variantKeyOf(dimensions)]: dimensions } }
    }, { ...value, scenarios: [matrix] }, REFERENCE_VALUE_POLICIES);
    expect(result.scenarios[0]?.rows[0]?.status, selection).toBe('MISSING');
    expect(result.normalizedMissing, selection).toBe(1);
  }

  const invalid = { SLIDER_R7_FORMAT_MATRIX_CASES: 'general,unknown', SLIDER_XLSX_CHART_TYPE: 'bar' };
  const rejected = reconcileVariantReference({
    revision: 'd18-fixture', variants: 1,
    scenarios: { [matrix.scenarioId]: { [variantKeyOf(invalid)]: invalid } }
  }, { ...value, scenarios: [matrix] }, REFERENCE_VALUE_POLICIES);
  expect(rejected.scenarios[0]?.rows[0]?.status).toBe('SOURCE_REJECTED');
  expect(rejected.normalizedMissing).toBe(0);
});

test('number-format: 12 именованных criteria связаны с полным evidence contract', () => {
  expect(NUMBER_FORMAT_CASE_OBLIGATIONS.map(item => item.caseId)).toEqual([
    'general', 'integer', 'decimal-2', 'percent-2', 'currency', 'negative',
    'date', 'time', 'scientific', 'custom-unit', 'zero-hidden', 'blank-cell'
  ]);
  expect(NUMBER_FORMAT_CASE_OBLIGATIONS.map(item => item.criterionId)).toEqual([
    'number-format:general', 'number-format:integer', 'number-format:decimal-2',
    'number-format:percent-2', 'number-format:currency', 'number-format:negative',
    'number-format:date', 'number-format:time', 'number-format:scientific',
    'number-format:custom-unit', 'number-format:zero-hidden', 'number-format:blank-cell'
  ]);
  expect(new Set(NUMBER_FORMAT_CASE_OBLIGATIONS.map(item => item.criterionId)).size).toBe(12);

  const result = verifyNumberFormatCohortEvidence(numberFormatArtifact(), numberFormatBinding);
  expect(result.status).toBe('SUPPORTED_CONTRACT');
  expect(result.issues).toEqual([]);
  expect(result.cases).toHaveLength(12);
  expect(result.cases.every(item => item.status === 'SUPPORTED_CONTRACT')).toBe(true);
  expect(result.runtimeCompleteness).toBe('NOT_ESTABLISHED_BY_FIXTURE');
});

test('number-format: case identity и три обязательные phases fail closed', () => {
  const controls: Array<{ name: string; mutate: (value: NumberFormatCohortArtifact) => void; issue: string }> = [
    {
      name: 'missing case and criterion evidence',
      mutate: value => {
        value.selectedCases = value.selectedCases.filter(id => id !== 'currency');
        value.evidence = value.evidence.filter(item => item.scenarioId !== 'bar.xlsx.number-format.currency');
      },
      issue: 'NUMBER_FORMAT_CASE_MISSING:currency'
    },
    {
      name: 'duplicate does not replace a missing case',
      mutate: value => {
        value.selectedCases = value.selectedCases.filter(id => id !== 'date');
        value.selectedCases.push('general');
        value.evidence = value.evidence.filter(item => item.scenarioId !== 'bar.xlsx.number-format.date');
        value.evidence.push(structuredClone(value.evidence[0]!));
      },
      issue: 'NUMBER_FORMAT_CASE_DUPLICATE:general'
    },
    {
      name: 'relabelled evidence',
      mutate: value => {
        const item = value.evidence.find(candidate => candidate.scenarioId.endsWith('.time'))!;
        item.expectedFormat = 'yyyy-mm-dd';
      },
      issue: 'NUMBER_FORMAT_EXPECTED_MISMATCH:time'
    },
    {
      name: 'unknown selected case',
      mutate: value => { value.selectedCases[0] = 'unknown-case'; },
      issue: 'NUMBER_FORMAT_CASE_UNKNOWN:unknown-case'
    },
    {
      name: 'unsupported required phase',
      mutate: value => { value.evidence[0]!.editorAfterImport = { supported: false }; },
      issue: 'NUMBER_FORMAT_PHASE_UNSUPPORTED:general:editorAfterImport'
    },
    {
      name: 'derived supported without raw readback',
      mutate: value => { value.evidence[0]!.editorAfterImport = { supported: true }; },
      issue: 'NUMBER_FORMAT_PHASE_READBACK_MISSING:general:editorAfterImport'
    },
    {
      name: 'missing import phase',
      mutate: value => { delete value.evidence[0]!.editorAfterImport; },
      issue: 'NUMBER_FORMAT_PHASE_MISSING:general:editorAfterImport'
    },
    {
      name: 'missing OLE reopen phase',
      mutate: value => { delete value.evidence[0]!.editorAfterOleReopen; },
      issue: 'NUMBER_FORMAT_PHASE_MISSING:general:editorAfterOleReopen'
    },
    {
      name: 'missing process restart phase',
      mutate: value => { delete value.evidence[0]!.reopenedAfterProcessRestart; },
      issue: 'NUMBER_FORMAT_PHASE_MISSING:general:reopenedAfterProcessRestart'
    }
  ];

  for (const control of controls) {
    const artifact = numberFormatArtifact();
    control.mutate(artifact);
    const result = verifyNumberFormatCohortEvidence(artifact, numberFormatBinding);
    expect(result.status, control.name).toBe('INCOMPLETE');
    expect(result.issues, control.name).toContain(control.issue);
  }
});

test('number-format D20: missing expected и WRONG raw cells не дают semantic contract', () => {
  const missingExpected = numberFormatArtifact();
  for (const item of missingExpected.evidence) delete item.expectedFormat;
  const missingResult = verifyNumberFormatCohortEvidence(missingExpected, numberFormatBinding);
  expect(missingResult.status).toBe('INCOMPLETE');
  expect(missingResult.issues).toContain('NUMBER_FORMAT_EXPECTED_MISSING:general');

  const wrongReadback = numberFormatArtifact() as NumberFormatCohortArtifact & {
    evidence: Array<{ editorAfterImport: { cells: Array<Record<string, unknown>> } }>;
  };
  for (const item of wrongReadback.evidence) {
    item.editorAfterImport.cells = [{
      row: 2, column: 2, value: 'WRONG', display: 'WRONG', format: 'WRONG', type: 's'
    }];
  }
  const wrongResult = verifyNumberFormatCohortEvidence(wrongReadback, numberFormatBinding);
  expect(wrongResult.status).toBe('INCOMPLETE');
  expect(wrongResult.issues).toContain('NUMBER_FORMAT_PHASE_READBACK_MISMATCH:general:editorAfterImport');
});

test('number-format D24: duplicate coordinates и non-finite raw cells отклоняются до oracle', () => {
  const controls: Array<{
    name: string;
    cell: BarXlsxActualCell;
    issue: string;
  }> = [
    {
      name: 'conflicting empty duplicate B2',
      cell: { row: 2, column: 2, value: null, display: 'contradiction', format: 'WRONG', type: 's' },
      issue: 'NUMBER_FORMAT_PHASE_CELL_DUPLICATE:general:editorAfterImport:2:2'
    },
    {
      name: 'populated duplicate B2',
      cell: { row: 2, column: 2, value: 1234.567, display: '1234.567', format: 'General', type: 'n' },
      issue: 'NUMBER_FORMAT_PHASE_CELL_DUPLICATE:general:editorAfterImport:2:2'
    },
    {
      name: 'non-finite value',
      cell: { row: 2, column: 2, value: Number.NaN, display: 'NaN', format: 'General', type: 'n' },
      issue: 'NUMBER_FORMAT_PHASE_READBACK_INVALID:general:editorAfterImport'
    },
    {
      name: 'non-finite coordinate',
      cell: { row: Number.POSITIVE_INFINITY, column: 2, value: 1234.567, display: '1234.567', format: 'General', type: 'n' },
      issue: 'NUMBER_FORMAT_PHASE_READBACK_INVALID:general:editorAfterImport'
    }
  ];

  for (const control of controls) {
    const artifact = semanticNumberFormatArtifact();
    artifact.evidence[0]!.editorAfterImport!.cells!.push(control.cell);
    const result = verifyNumberFormatCohortEvidence(artifact, numberFormatBinding);
    expect(result.status, control.name).toBe('INCOMPLETE');
    expect(result.issues, control.name).toContain(control.issue);
  }

  const positive = verifyNumberFormatCohortEvidence(
    semanticNumberFormatArtifact(), numberFormatBinding
  );
  expect(positive.status).toBe('SUPPORTED_CONTRACT');
  const blank = semanticNumberFormatArtifact().evidence.find(item => item.caseId === 'blank-cell')!;
  expect(blank.editorAfterImport!.cells).toHaveLength(9);
  expect(blank.editorAfterImport!.cells!.filter(cell => cell.value !== null)).toHaveLength(8);
});

test('number-format D21: case и phase обязаны принадлежать одному fresh run/document/payload', () => {
  const foreign = numberFormatArtifact() as NumberFormatCohortArtifact & {
    evidence: Array<Record<string, unknown> & {
      editorAfterImport: Record<string, unknown>;
      editorAfterOleReopen: Record<string, unknown>;
      reopenedAfterProcessRestart: Record<string, unknown>;
    }>;
  };
  Object.assign(foreign.evidence[0]!, {
    runId: 'foreign-run',
    documentId: 'foreign.pptx',
    payloadSha256: 'b'.repeat(64),
    observedAt: '2000-01-01T00:00:00.000Z'
  });
  Object.assign(foreign.evidence[0]!.editorAfterImport, {
    runId: 'foreign-run',
    documentId: 'foreign.pptx',
    payloadSha256: 'b'.repeat(64),
    observedAt: '2000-01-01T00:00:00.000Z'
  });
  const result = verifyNumberFormatCohortEvidence(foreign, numberFormatBinding);
  expect(result.status).toBe('INCOMPLETE');
  expect(result.issues).toEqual(expect.arrayContaining([
    'NUMBER_FORMAT_CASE_RUN_MISMATCH:general',
    'NUMBER_FORMAT_CASE_DOCUMENT_MISMATCH:general',
    'NUMBER_FORMAT_CASE_PAYLOAD_MISMATCH:general',
    'NUMBER_FORMAT_CASE_OBSERVED_OUTSIDE_RUN:general',
    'NUMBER_FORMAT_PHASE_RUN_MISMATCH:general:editorAfterImport',
    'NUMBER_FORMAT_PHASE_DOCUMENT_MISMATCH:general:editorAfterImport',
    'NUMBER_FORMAT_PHASE_PAYLOAD_MISMATCH:general:editorAfterImport',
    'NUMBER_FORMAT_PHASE_OBSERVED_OUTSIDE_RUN:general:editorAfterImport'
  ]));
});

test('number-format producer binding использует только явно переданную target identity', () => {
  const observed = {
    runId: numberFormatBinding.runId,
    documentId: numberFormatBinding.documentId,
    startedAt: numberFormatBinding.startedAt,
    completedAt: numberFormatBinding.completedAt
  };
  expect(buildNumberFormatEvidenceBinding({
    scenarioId: numberFormatBinding.scenarioId,
    variantId: numberFormatBinding.variantId,
    profileId: numberFormatBinding.profileId,
    manifestRevision: numberFormatBinding.manifestRevision
  }, observed)).toBeUndefined();
  expect(buildNumberFormatEvidenceBinding({
    scenarioId: numberFormatBinding.scenarioId,
    variantId: numberFormatBinding.variantId,
    profileId: numberFormatBinding.profileId,
    manifestRevision: numberFormatBinding.manifestRevision,
    payloadSha256: numberFormatBinding.payloadSha256
  }, observed)).toEqual(numberFormatBinding);
});

test('number-format: filtered, stale и wrong-bound evidence не закрывает full-12 cohort', () => {
  const controls: Array<{ name: string; mutate: (value: NumberFormatCohortArtifact) => void; issue: string }> = [
    {
      name: 'subset with passed top-level status',
      mutate: value => {
        value.selectedCases = ['general'];
        value.evidence = [value.evidence[0]!];
        value.status = 'passed';
      },
      issue: 'NUMBER_FORMAT_FULL_COHORT_REQUIRED'
    },
    {
      name: 'stale manifest revision',
      mutate: value => { value.binding!.manifestRevision = 'parity-stale'; },
      issue: 'NUMBER_FORMAT_BINDING_MANIFEST_REVISION'
    },
    {
      name: 'wrong scenario target',
      mutate: value => { value.binding!.scenarioId = 'r7-desktop:wrong'; },
      issue: 'NUMBER_FORMAT_BINDING_SCENARIO'
    },
    {
      name: 'wrong variant target',
      mutate: value => { value.binding!.variantId = 'SLIDER_XLSX_CHART_TYPE=line'; },
      issue: 'NUMBER_FORMAT_BINDING_VARIANT'
    },
    {
      name: 'chart type contradicts variant target',
      mutate: value => {
        value.chartType = 'groupedBar';
        for (const item of value.evidence) item.scenarioId = item.scenarioId.replace(/^bar\./, 'groupedBar.');
      },
      issue: 'NUMBER_FORMAT_BINDING_CHART_TYPE'
    },
    {
      name: 'wrong profile target',
      mutate: value => { value.binding!.profileId = 'windows-r7-spreadsheets'; },
      issue: 'NUMBER_FORMAT_BINDING_PROFILE'
    },
    {
      name: 'wrong payload',
      mutate: value => { value.binding!.payloadSha256 = 'b'.repeat(64); },
      issue: 'NUMBER_FORMAT_BINDING_PAYLOAD'
    },
    {
      name: 'wrong document',
      mutate: value => { value.binding!.documentId = 'other.pptx'; },
      issue: 'NUMBER_FORMAT_BINDING_DOCUMENT'
    }
  ];

  for (const control of controls) {
    const artifact = numberFormatArtifact();
    control.mutate(artifact);
    const result = verifyNumberFormatCohortEvidence(artifact, numberFormatBinding);
    expect(result.status, control.name).toBe('INCOMPLETE');
    expect(result.issues, control.name).toContain(control.issue);
  }
});

test('scale-break: line остаётся видимым ORACLE_REQUIRED и не наследует bar confirmation', () => {
  expect(SCALE_BREAK_VARIANT_CONTRACTS.map(item => item.variantId)).toEqual([
    'SLIDER_SCALE_BREAK_CHART_TYPE=bar',
    'default',
    'SLIDER_SCALE_BREAK_CHART_TYPE=groupedBar',
    'SLIDER_SCALE_BREAK_CHART_TYPE=line'
  ]);
  expect(SCALE_BREAK_VARIANT_CONTRACTS.find(item => item.variantId.endsWith('=line'))).toEqual({
    variantId: 'SLIDER_SCALE_BREAK_CHART_TYPE=line',
    contract: 'bar-scale-break-decision-and-menu',
    status: 'ORACLE_REQUIRED',
    basis: 'общий model storage не доказывает line decision/controller или UI-menu contract'
  });
  expect(SCALE_BREAK_VARIANT_CONTRACTS.filter(item => item.status === 'SOURCE_SUPPORTED').map(item => item.variantId)).toEqual([
    'SLIDER_SCALE_BREAK_CHART_TYPE=bar',
    'default',
    'SLIDER_SCALE_BREAK_CHART_TYPE=groupedBar'
  ]);
});

test('manifest: number-format traceability и full-12 obligation остаются отдельными от variants', async () => {
  const raw = JSON.parse(await readFile(path.join(process.cwd(), 'configs/platform-parity-manifest.json'), 'utf8'));
  const manifest = parseParityManifest(raw);
  const scenario = manifest.scenarios.find(item => item.scenarioId === numberFormatBinding.scenarioId)!;
  const extended = scenario as ParityScenario & {
    criterionTraceability: Array<{ criterionId: string; caseId: string; expectedFormat: string; evidenceScenarioId: string; requiredPhases: string[]; diagnosticFields: string[] }>;
    cohortObligations: Array<{ id: string; criterionIds: string[]; selectedCases: string[]; cardinality: string; documentScope: string; requiredBinding: string[]; status: string }>;
  };

  expect(scenario.criteria).toEqual([
    'scenario-assertions',
    ...NUMBER_FORMAT_CASE_OBLIGATIONS.map(item => item.criterionId)
  ]);
  expect(extended.criterionTraceability.map(item => item.criterionId)).toEqual(NUMBER_FORMAT_CASE_OBLIGATIONS.map(item => item.criterionId));
  expect(extended.criterionTraceability.map(item => item.expectedFormat)).toEqual(NUMBER_FORMAT_CASE_OBLIGATIONS.map(item => item.format));
  expect(extended.criterionTraceability.map(item => item.evidenceScenarioId)).toEqual(NUMBER_FORMAT_CASE_OBLIGATIONS.map(item => `{chartType}.xlsx.number-format.${item.caseId}`));
  expect(extended.criterionTraceability.every(item => item.requiredPhases.join('|') === 'editorAfterImport|editorAfterOleReopen|reopenedAfterProcessRestart')).toBe(true);
  expect(extended.criterionTraceability.every(item => item.diagnosticFields.join('|') === 'importedModelFormat|ooxmlModelFormat')).toBe(true);
  expect(extended.cohortObligations).toEqual([{
    id: 'number-format:full-12-one-document',
    criterionIds: NUMBER_FORMAT_CASE_OBLIGATIONS.map(item => item.criterionId),
    selectedCases: NUMBER_FORMAT_CASE_OBLIGATIONS.map(item => item.caseId),
    cardinality: 'EXACTLY_ONCE',
    documentScope: 'SINGLE_DOCUMENT_SINGLE_RUN',
    requiredBinding: ['scenarioId', 'variantId', 'profileId', 'manifestRevision', 'payloadSha256', 'documentId'],
    status: 'NOT_RUN'
  }]);
  expect(scenario.variants.map(item => item.id)).toEqual([
    'SLIDER_XLSX_CHART_TYPE=bar', 'default',
    'SLIDER_XLSX_CHART_TYPE=groupedBar', 'SLIDER_XLSX_CHART_TYPE=100percent'
  ]);
  const evaluation = evaluateScenarios({ ...manifest, scenarios: [scenario] }, []);
  expect(evaluation.issues).toContainEqual(expect.objectContaining({
    code: 'COHORT_NOT_RUN',
    scenarioId: numberFormatBinding.scenarioId,
    detail: 'number-format:full-12-one-document'
  }));
});

test('manifest: traceability/cohort/variant contracts отклоняют broken references', () => {
  const controls: Array<{ name: string; mutate: (scenario: Record<string, unknown>) => void; code: string }> = [
    {
      name: 'criterion traceability references unknown criterion',
      mutate: scenario => { scenario.criterionTraceability = [{ criterionId: 'missing', caseId: 'general', evidenceScenarioId: 'bar.xlsx.number-format.general', requiredPhases: ['editorAfterImport', 'editorAfterOleReopen', 'reopenedAfterProcessRestart'] }]; },
      code: 'PARITY_CRITERION_TRACEABILITY_REFERENCE'
    },
    {
      name: 'cohort repeats criterion instead of exact set',
      mutate: scenario => { scenario.cohortObligations = [{ id: 'full', criterionIds: ['scenario-assertions', 'scenario-assertions'], selectedCases: ['general'], cardinality: 'EXACTLY_ONCE', documentScope: 'SINGLE_DOCUMENT_SINGLE_RUN', status: 'NOT_RUN' }]; },
      code: 'PARITY_COHORT_CRITERIA'
    },
    {
      name: 'variant contract references missing variant',
      mutate: scenario => { scenario.variantContracts = [{ variantId: 'missing', contract: 'bar-scale-break-decision-and-menu', status: 'ORACLE_REQUIRED', basis: 'нет oracle' }]; },
      code: 'PARITY_VARIANT_CONTRACT_REFERENCE'
    }
  ];

  for (const control of controls) {
    const raw = applicableManifest() as unknown as { scenarios: Array<Record<string, unknown>> };
    control.mutate(raw.scenarios[0]!);
    expect(() => parseParityManifest(raw), control.name).toThrow(control.code);
  }
});

test('manifest: scale-break line source-derived и ORACLE_REQUIRED блокирует readiness', async () => {
  const raw = JSON.parse(await readFile(path.join(process.cwd(), 'configs/platform-parity-manifest.json'), 'utf8'));
  const manifest = parseParityManifest(raw);
  const scenarioId = 'r7-desktop:0b9b65c5f06305cb7345-85fd02b82010637df280';
  const scenario = manifest.scenarios.find(item => item.scenarioId === scenarioId)!;
  const extended = scenario as ParityScenario & { variantContracts: typeof SCALE_BREAK_VARIANT_CONTRACTS };
  expect(scenario.variants.find(item => item.id.endsWith('=line'))?.attestation).toBe('SOURCE_DERIVED');
  expect(extended.variantContracts).toEqual(SCALE_BREAK_VARIANT_CONTRACTS);
  const evaluation = evaluateScenarios({ ...manifest, scenarios: [scenario] }, []);
  expect(evaluation.issues).toContainEqual(expect.objectContaining({
    code: 'VARIANT_CONTRACT_UNRESOLVED',
    scenarioId,
    variantId: 'SLIDER_SCALE_BREAK_CHART_TYPE=line'
  }));
});

test('D19: старый сценарий без переключателя недоступных связей требует исходный режим', () => {
  const axis = 'SLIDER_UNAVAILABLE_LINK_TASK';
  const value = scenario({
    axes: [{ name: axis, kind: 'entry-mode', values: ['false', '29206'], baseline: ['false'], branch: true, evidence: 'spec-default' }],
    variants: sourceDerived({ [axis]: '29206' })
  });
  const compare = () => reconcileReferenceScenarioVariants({ default: {} }, value);
  expect(compare().missingIds).toEqual([`${axis}=false`]);
  value.variants.push(...sourceDerived({ [axis]: 'false' }));
  expect(compare().missingIds).toEqual([]);
  expect(compare().extraIds).toEqual([`${axis}=29206`]);
});

test('D19: reference-only scenario сохраняет все missing variants в boundary', async () => {
  const value = JSON.parse(await readFile(path.join(process.cwd(), 'configs/platform-parity-manifest.json'), 'utf8')) as ParityManifest;
  const scenarioId = 'reference-only:scenario';
  const reference = {
    revision: 'd19-fixture', variants: 2, scenarios: {
      [scenarioId]: {
        'SLIDER_MODE=one': { SLIDER_MODE: 'one' },
        'SLIDER_MODE=two': { SLIDER_MODE: 'two' }
      }
    }
  };

  const result = reconcileVariantReference(reference, { ...value, scenarios: [] }, REFERENCE_VALUE_POLICIES);

  expect(result.normalizedExpected).toBe(2);
  expect(result.normalizedMissing).toBe(2);
  expect(result.normalizedExtra).toBe(0);
  expect(result.scenarios).toEqual([{
    scenarioId,
    rows: [
      { sourceId: 'SLIDER_MODE=one', status: 'MISSING', projectedId: 'SLIDER_MODE=one', conflictingIdentityAxes: [], rejectedPolicyAxes: [] },
      { sourceId: 'SLIDER_MODE=two', status: 'MISSING', projectedId: 'SLIDER_MODE=two', conflictingIdentityAxes: [], rejectedPolicyAxes: [] }
    ],
    expectedIds: ['SLIDER_MODE=one', 'SLIDER_MODE=two'],
    missingIds: ['SLIDER_MODE=one', 'SLIDER_MODE=two'],
    extraIds: []
  }]);
});

test('negative control: потерянный вариант блокирует полноту с указанием сценария и варианта', () => {
  const value = readyManifest();
  value.scenarios[0]!.variants = [
    { id: 'default', dimensions: {}, attestation: 'INDEPENDENT_CONFIRMED' },
    { id: 'SLIDER_R7_ROLE=FREE', dimensions: { SLIDER_R7_ROLE: 'FREE' }, attestation: 'INDEPENDENT_CONFIRMED' }
  ];
  const evaluation = evaluateScenarios(value, [readyReceipt(value)]);
  expect(evaluation.status).toBe('INCOMPLETE');
  const issue = evaluation.issues.find(item => item.code === 'VARIANT_LOST');
  expect(issue?.scenarioId).toBe('r7-desktop:stable-1');
  expect(issue?.variantId).toBe('SLIDER_R7_ROLE=FREE');
  expect(issue?.profileId).toBe('linux-debian12-r7-presentations');
});

test('negative control: NOT_APPLICABLE без source/contract evidence отклоняется с указанием сценария', () => {
  const value = readyManifest();
  value.scenarios[0]!.applicability['linux-debian12-r7-presentations'] = { status: 'NOT_APPLICABLE', reason: 'хоста нет' };
  let thrown: unknown;
  try { parseParityManifest(value); } catch (error) { thrown = error; }
  expect(thrown).toBeInstanceOf(Error);
  expect((thrown as Error).message).toContain('PARITY_NA_UNEVIDENCED');
  expect((thrown as Error).message).toContain('r7-desktop:stable-1');
});

test('negative control: skip/xfail в прогоне блокирует полноту с указанием сценария', () => {
  const value = readyManifest();
  const receipt = readyReceipt(value, { status: 'SKIP' });
  const evaluation = evaluateScenarios(value, [receipt]);
  expect(evaluation.status).toBe('INCOMPLETE');
  const issue = evaluation.issues.find(item => item.code === 'SKIP');
  expect(issue?.scenarioId).toBe('r7-desktop:stable-1');
  expect(issue?.detail).toContain('skip');
});

test('negative control: неверный payload отклоняется, неподтверждённый — блокирует полноту', () => {
  const value = readyManifest();
  const wrong = readyReceipt(value, { payload: { ...payload, payloadKind: 'r7-windows-installer' } });
  let thrown: unknown;
  try { parseParityReceipt(wrong, value); } catch (error) { thrown = error; }
  expect(thrown).toBeInstanceOf(Error);
  expect((thrown as Error).message).toContain('PARITY_PAYLOAD_TARGET_MISMATCH');
  expect((thrown as Error).message).toContain('r7-desktop:stable-1');
  const unbound = readyReceipt(value, { payload: { ...payload, payloadKind: 'r7-linux-deb', sourceRef: 'PAYLOAD_UNBOUND' } });
  const evaluation = evaluateScenarios(value, [unbound]);
  const issue = evaluation.issues.find(item => item.code === 'PAYLOAD_UNBOUND');
  expect(issue?.scenarioId).toBe('r7-desktop:stable-1');
  expect(evaluation.status).toBe('INCOMPLETE');
});

test('negative control: stale receipt блокирует полноту с указанием сценария', () => {
  const value = readyManifest();
  const stale = { ...readyReceipt(value), manifestRevision: 'rev-0' };
  const evaluation = evaluateScenarios(value, [stale]);
  expect(evaluation.status).toBe('INCOMPLETE');
  const issue = evaluation.issues.find(item => item.code === 'STALE_RECEIPT');
  expect(issue?.scenarioId).toBe('r7-desktop:stable-1');
  expect(issue?.detail).toContain('устарел');
});

test('negative control: cleanup FAIL блокирует полноту с указанием сценария', () => {
  const value = readyManifest();
  const receipt = readyReceipt(value, { cleanup: { status: 'FAIL' } });
  const evaluation = evaluateScenarios(value, [receipt]);
  expect(evaluation.status).toBe('INCOMPLETE');
  const issue = evaluation.issues.find(item => item.code === 'CLEANUP_FAILED');
  expect(issue?.scenarioId).toBe('r7-desktop:stable-1');
  expect(issue?.variantId).toBe('default');
});

test('positive control: полный receipt по готовому сценарию даёт COMPLETE', () => {
  const value = readyManifest();
  for (const profile of PARITY_PROFILES) {
    value.scenarios[0]!.applicability[profile.id] = { status: 'APPLICABLE', reason: 'целевой host поддерживает сценарий' };
  }
  const cells = PARITY_PROFILES.map(profile => ({
    scenarioId: 'r7-desktop:stable-1', variantId: 'default', profileId: profile.id, criterion: 'scenario-assertions',
    payload: { ...payload, payloadKind: profile.payloadKind }, status: 'PASS' as const, cleanup: { status: 'PASS' as const },
    evidenceSha256: 'f'.repeat(64), attempts: [{ status: 'PASS' as const, at: '2026-10-29T10:00:00.000Z' }]
  }));
  const evaluation = evaluateScenarios(value, [{ version: 2, frameworkSha: value.frameworkSha, manifestRevision: value.revision, cells }]);
  expect(evaluation.status).toBe('COMPLETE');
  expect(evaluation.issues).toEqual([]);
  expect(evaluation.scenarios[0]!.expected).toBe(PARITY_PROFILES.length);
  expect(evaluation.scenarios[0]!.passed).toBe(PARITY_PROFILES.length);
});

test('применимость выводится из источников: N/A всегда с evidence, неизвестность не становится N/A', () => {
  const scenario = { legacyId: 'stable-1', hosts: ['r7-presentations' as const], physicalFile: 'product-tests/e2e/windows/r7-desktop/a.spec.ts' };
  const office = PARITY_PROFILES.find(profile => profile.id === 'windows-powerpoint')!;
  const excluded = decideApplicability(scenario, office);
  expect(excluded.status).toBe('NOT_APPLICABLE');
  expect(excluded.evidence).toBeTruthy();
  const discovery = PARITY_PROFILES.find(profile => profile.id === 'macos-r7-spreadsheets')!;
  const unresolved = decideApplicability({ ...scenario, hosts: ['r7-spreadsheets'] }, discovery);
  expect(unresolved.status).toBe('DISCOVERY_REQUIRED');
  expect(unresolved.evidence).toBeTruthy();
});

/** Оценка переносимости: три класса доказательств, каждый проверяется отдельно. */
function assessmentOf(verdicts: Record<string, 'PASS' | 'FAIL'>, blockers: string[] = []): PortabilityAssessment {
  const classes = (['assertion-portability', 'adapter-capability', 'payload-source-binding'] as const).map(item => ({
    class: item, verdict: verdicts[item] ?? 'PASS', detail: 'контроль', blockers: verdicts[item] === 'FAIL' ? blockers : [], evidence: []
  }));
  return { target: 'windows', classes, applicable: classes.every(item => item.verdict === 'PASS') };
}

test('без оценки переносимости APPLICABLE не выдаётся', () => {
  const presentations = PARITY_PROFILES.find(profile => profile.id === 'windows-r7-presentations')!;
  const decision = decideApplicability(
    { legacyId: 'stable-1', hosts: ['r7-presentations'], physicalFile: 'product-tests/e2e/windows/r7-desktop/a.spec.ts' },
    presentations
  );
  expect(decision.status).toBe('DISCOVERY_REQUIRED');
  expect(decision.reason).toContain('переносимость не оценена');
});

test('единый критерий: APPLICABLE только при трёх подтверждённых классах', () => {
  const presentations = PARITY_PROFILES.find(profile => profile.id === 'windows-r7-presentations')!;
  const input = { legacyId: 'stable-1', hosts: ['r7-presentations' as const], physicalFile: 'product-tests/e2e/windows/r7-desktop/a.spec.ts' };
  const proven = decideApplicability({ ...input, assessment: assessmentOf({}) }, presentations);
  expect(proven.status).toBe('APPLICABLE');
  expect(proven.classes).toEqual(['assertion-portability', 'adapter-capability', 'payload-source-binding']);
  expect(proven.author).toBe('windows-proposed');
  for (const item of ['assertion-portability', 'adapter-capability', 'payload-source-binding'] as const) {
    const failed = decideApplicability({ ...input, assessment: assessmentOf({ [item]: 'FAIL' }, [`${item}: зависимость названа`]) }, presentations);
    expect(failed.status).toBe('DISCOVERY_REQUIRED');
    expect(failed.reason).toContain(`${item}: зависимость названа`);
  }
});

test('решение по macOS остаётся предложением: статус подтверждает Mac-писатель', () => {
  const mac = PARITY_PROFILES.find(profile => profile.id === 'macos-r7-presentations')!;
  const input = { legacyId: 'stable-1', hosts: ['r7-presentations' as const], physicalFile: 'product-tests/e2e/windows/r7-desktop/a.spec.ts' };
  const proposed = decideApplicability({ ...input, assessment: assessmentOf({}) }, mac);
  expect(proposed.status).toBe('DISCOVERY_REQUIRED');
  expect(proposed.author).toBe('windows-proposed');
  expect(proposed.proposed?.status).toBe('APPLICABLE');
  expect(proposed.proposed?.author).toBe('windows-proposed');
  const unresolved = decideApplicability({ ...input, assessment: assessmentOf({ 'adapter-capability': 'FAIL' }, ['adapter-capability: capability не объявлена']) }, mac);
  expect(unresolved.status).toBe('DISCOVERY_REQUIRED');
  expect(unresolved.proposed?.status).toBe('DISCOVERY_REQUIRED');
  expect(unresolved.proposed?.reason).toContain('capability не объявлена');
});

test('macOS host-mismatch остаётся предложением N/A, а не финальным Windows-вердиктом', () => {
  const mac = PARITY_PROFILES.find(profile => profile.id === 'macos-powerpoint')!;
  const decision = decideApplicability(
    { legacyId: 'stable-1', hosts: ['r7-presentations'], physicalFile: 'product-tests/e2e/windows/r7-desktop/a.spec.ts' },
    mac
  );
  expect(decision.status).toBe('DISCOVERY_REQUIRED');
  expect(decision.author).toBe('windows-proposed');
  expect(decision.proposed?.status).toBe('NOT_APPLICABLE');
  expect(decision.proposed?.author).toBe('windows-proposed');
});

test('наличие capability-файла и экспорта без runtime qualification не даёт PASS', async () => {
  const root = path.resolve('.');
  const registry = parseCapabilityRegistry(JSON.parse(await readFile(path.join(root, 'configs/platform-parity-capabilities.json'), 'utf8')));
  const assessment = await assessPortability(
    root,
    'product-tests/e2e/windows/r7-desktop/a.spec.ts',
    { id: 'windows-r7-presentations', platform: 'windows', host: 'r7-presentations', payloadKind: 'r7-windows-installer' },
    registry,
    { file: 'a.spec.ts', closure: [], boundModules: [], windowsApiMarkers: [], capabilities: ['r7-native-application'] },
    { kind: 'NATIVE', applied: true, closure: [], markers: [], evidence: ['binding:windows=NATIVE'] }
  );
  const finding = assessment.classes.find(item => item.class === 'adapter-capability')!;
  expect(finding.verdict).toBe('FAIL');
  expect(finding.blockers.join('; ')).toContain('runtime');
});

test('декларация payload→host без подтверждённой source binding не даёт PASS', async () => {
  const root = path.resolve('.');
  const registry = parseCapabilityRegistry(JSON.parse(await readFile(path.join(root, 'configs/platform-parity-capabilities.json'), 'utf8')));
  const assessment = await assessPortability(
    root,
    'product-tests/e2e/windows/r7-desktop/a.spec.ts',
    { id: 'windows-r7-presentations', platform: 'windows', host: 'r7-presentations', payloadKind: 'r7-windows-installer' },
    registry,
    { file: 'a.spec.ts', closure: [], boundModules: [], windowsApiMarkers: [], capabilities: [] },
    { kind: 'NATIVE', applied: true, closure: [], markers: [], evidence: ['binding:windows=NATIVE'] }
  );
  const finding = assessment.classes.find(item => item.class === 'payload-source-binding')!;
  expect(finding.verdict).toBe('FAIL');
  expect(finding.blockers.join('; ')).toContain('PAYLOAD_UNBOUND');
});

test('в манифесте нет UNKNOWN-применимости и N/A без доказательства', async () => {
  const manifest = parseParityManifest(JSON.parse(await readFile(path.resolve('configs/platform-parity-manifest.json'), 'utf8')));
  expect(manifest.scenarios.length).toBe(340);
  for (const scenario of manifest.scenarios) {
    for (const decision of Object.values(scenario.applicability)) {
      expect(decision.status).not.toBe('UNKNOWN');
      if (decision.status === 'NOT_APPLICABLE') expect(decision.evidence).toBeTruthy();
      expect(decision.reason).toBeTruthy();
    }
    expect(scenario.migrationWave).toBeGreaterThanOrEqual(1);
    expect(scenario.migrationWave).toBeLessThanOrEqual(7);
  }
});

test('APPLICABLE подтверждён тремя классами, macOS-профили имеют предложение и автора', async () => {
  const manifest = parseParityManifest(JSON.parse(await readFile(path.resolve('configs/platform-parity-manifest.json'), 'utf8')));
  const macProfiles = manifest.profiles.filter(profile => profile.platform === 'macos').map(profile => profile.id);
  for (const scenario of manifest.scenarios) {
    for (const profile of manifest.profiles) {
      const decision = scenario.applicability[profile.id]!;
      expect(decision.author).toBe('windows-proposed');
      if (decision.status === 'APPLICABLE') {
        expect(decision.classes).toEqual(['assertion-portability', 'adapter-capability', 'payload-source-binding']);
        expect(decision.evidence).toContain('payload-source-binding=PASS');
      }
      if (macProfiles.includes(profile.id)) {
        expect(decision.status).not.toBe('APPLICABLE');
        expect(decision.proposed).toBeTruthy();
        expect(decision.proposed?.author).toBe('windows-proposed');
      }
    }
  }
});

test('matcher принимает корректное наблюдение и отклоняет изменённое окружение', () => {
  const declared: DeclaredVariant[] = [
    { id: 'SLIDER_R7_ROLE=FREE', env: { SLIDER_R7_ROLE: 'FREE', SLIDER_R7_RUNNER_ENABLED: 'true' }, dimensions: { SLIDER_R7_ROLE: 'FREE' } }
  ];
  const options: MatchOptions = { envNames: ['SLIDER_R7_ROLE', 'SLIDER_R7_RUNNER_ENABLED'], openAxes: [], selectors: ['tests/r7-desktop/a.spec.ts'] };
  const accepted = matchOracleObservation(declared, { args: ['test', 'tests/r7-desktop/a.spec.ts'], env: { SLIDER_R7_ROLE: 'FREE', SLIDER_R7_RUNNER_ENABLED: 'true' } }, options);
  expect(accepted.verdict).toBe('CONFIRMED');
  expect(accepted.coveringId).toBe('SLIDER_R7_ROLE=FREE');
  const changed = matchOracleObservation(declared, { args: ['test', 'tests/r7-desktop/a.spec.ts'], env: { SLIDER_R7_ROLE: 'ENTERPRISE', SLIDER_R7_RUNNER_ENABLED: 'true' } }, options);
  expect(changed.verdict).toBe('REJECTED');
  expect(changed.reason).toContain('SLIDER_R7_ROLE');
  const broken = matchOracleObservation(declared, { args: ['test', 'tests/r7-desktop/a.spec.ts'], env: { SLIDER_R7_ROLE: 'FREE', SLIDER_R7_RUNNER_ENABLED: 'false' } }, options);
  expect(broken.verdict).toBe('REJECTED');
  expect(broken.reason).toContain('SLIDER_R7_RUNNER_ENABLED');
});

test('matcher отклоняет неизвестный селектор', () => {
  const declared: DeclaredVariant[] = [
    { id: 'SLIDER_R7_ROLE=FREE', env: { SLIDER_R7_ROLE: 'FREE' }, dimensions: { SLIDER_R7_ROLE: 'FREE' } }
  ];
  const options: MatchOptions = { envNames: ['SLIDER_R7_ROLE'], openAxes: [], selectors: ['tests/r7-desktop/a.spec.ts'] };
  const accepted = matchOracleObservation(declared, { args: ['test', 'tests/r7-desktop/a.spec.ts'], env: { SLIDER_R7_ROLE: 'FREE' } }, options);
  expect(accepted.verdict).toBe('CONFIRMED');
  const foreign = matchOracleObservation(declared, { args: ['test', 'tests/r7-desktop/other.spec.ts'], env: { SLIDER_R7_ROLE: 'FREE' } }, options);
  expect(foreign.verdict).toBe('REJECTED');
  expect(foreign.reason).toContain('selector tests/r7-desktop/other.spec.ts');
});

test('matcher отклоняет переставленный порядок наблюдений', () => {
  const declared: DeclaredVariant[] = [
    { id: 'SLIDER_R7_ROLE=FREE', env: { SLIDER_R7_ROLE: 'FREE' }, dimensions: { SLIDER_R7_ROLE: 'FREE' } },
    { id: 'SLIDER_R7_ROLE=ENTERPRISE', env: { SLIDER_R7_ROLE: 'ENTERPRISE' }, dimensions: { SLIDER_R7_ROLE: 'ENTERPRISE' } }
  ];
  const options: MatchOptions = { envNames: ['SLIDER_R7_ROLE'], openAxes: [], selectors: ['tests/r7-desktop/a.spec.ts'] };
  const free = { args: ['test', 'tests/r7-desktop/a.spec.ts'], env: { SLIDER_R7_ROLE: 'FREE' } };
  const enterprise = { args: ['test', 'tests/r7-desktop/a.spec.ts'], env: { SLIDER_R7_ROLE: 'ENTERPRISE' } };
  const ordered = matchOracleSequence(declared, [free, enterprise], options);
  expect(ordered.order).toBe('OK');
  expect(ordered.results.map(result => result.coveringId)).toEqual(['SLIDER_R7_ROLE=FREE', 'SLIDER_R7_ROLE=ENTERPRISE']);
  const reversed = matchOracleSequence(declared, [enterprise, free], options);
  expect(reversed.order).toBe('VIOLATION');
  expect(reversed.reason).toContain('порядок запусков нарушен');
});

test('default не покрывает наблюдение с измерениями и не подменяет coveringId', () => {
  const declared: DeclaredVariant[] = [
    { id: 'default', env: {}, dimensions: {} },
    { id: 'A=one', env: { A: 'one' }, dimensions: { A: 'one' } },
    { id: 'A=two', env: { A: 'two' }, dimensions: { A: 'two' } }
  ];
  const options: MatchOptions = { envNames: ['A'], openAxes: [], selectors: [] };
  const observed = matchOracleObservation(declared, { args: [], env: { A: 'one' } }, options);
  expect(observed.verdict).toBe('CONFIRMED');
  expect(observed.coveringId).toBe('A=one');
  expect(observed.coveringId).not.toBe('default');
  const empty = matchOracleObservation(declared, { args: [], env: {} }, options);
  expect(empty.verdict).toBe('CONFIRMED');
  expect(empty.coveringId).toBe('default');
});

test('проекция при наличии default даёт EXPLAINED, а не CONFIRMED', () => {
  const declared: DeclaredVariant[] = [
    { id: 'default', env: {}, dimensions: {} },
    { id: 'A=one|B=two', env: { A: 'one', B: 'two' }, dimensions: { A: 'one', B: 'two' } }
  ];
  const options: MatchOptions = { envNames: ['A', 'B'], openAxes: [], selectors: [] };
  const projection = matchOracleObservation(declared, { args: [], env: { A: 'one' } }, options);
  expect(projection.verdict).toBe('EXPLAINED');
  expect(projection.coveringId).toBe('A=one|B=two');
  expect(projection.ordinal).toBeUndefined();
});

test('default в наборе не отключает проверку порядка', () => {
  const declared: DeclaredVariant[] = [
    { id: 'default', env: {}, dimensions: {} },
    { id: 'A=one', env: { A: 'one' }, dimensions: { A: 'one' } },
    { id: 'A=two', env: { A: 'two' }, dimensions: { A: 'two' } }
  ];
  const options: MatchOptions = { envNames: ['A'], openAxes: [], selectors: [] };
  const one = { args: [], env: { A: 'one' } };
  const two = { args: [], env: { A: 'two' } };
  const ordered = matchOracleSequence(declared, [one, two], options);
  expect(ordered.order).toBe('OK');
  expect(ordered.results.map(result => result.ordinal)).toEqual([1, 2]);
  const reversed = matchOracleSequence(declared, [two, one], options);
  expect(reversed.order).toBe('VIOLATION');
  expect(reversed.reason).toContain('порядок запусков нарушен');
});

test('matcher отклоняет наблюдение без объяснения и различает проекцию', () => {
  const declared: DeclaredVariant[] = [
    { id: 'SLIDER_R7_LICENSE_EXPIRY_PHASE=arm|SLIDER_R7_ROLE=ENTERPRISE', env: { SLIDER_R7_LICENSE_EXPIRY_PHASE: 'arm', SLIDER_R7_ROLE: 'ENTERPRISE' }, dimensions: { SLIDER_R7_LICENSE_EXPIRY_PHASE: 'arm', SLIDER_R7_ROLE: 'ENTERPRISE' } }
  ];
  const options: MatchOptions = { envNames: ['SLIDER_R7_LICENSE_EXPIRY_PHASE', 'SLIDER_R7_ROLE'], openAxes: [], selectors: [] };
  const narrower = matchOracleObservation(declared, { args: [], env: { SLIDER_R7_ROLE: 'ENTERPRISE' } }, options);
  expect(narrower.verdict).toBe('EXPLAINED');
  expect(narrower.coveringId).toBe('SLIDER_R7_LICENSE_EXPIRY_PHASE=arm|SLIDER_R7_ROLE=ENTERPRISE');
  const foreign = matchOracleObservation(declared, { args: [], env: { SLIDER_R7_ROLE: 'FREE' } }, options);
  expect(foreign.verdict).toBe('REJECTED');
  expect(foreign.reason).toContain('не объясняется');
});

test('незакрытый oracle и gaps манифеста блокируют готовность', () => {
  const parsed = parseParityManifest(applicableManifest());
  const withGaps = applicableManifest();
  withGaps.gaps = [{ code: 'CLI_ORACLE_ABSENT', detail: 'scripts/run-r7-x.ts: нет контракта' }];
  const gapped = parseParityManifest(withGaps);
  const coverage = evaluateParity(gapped, [parseParityReceipt(receipt(), gapped)]);
  expect(coverage.blockers).toContain('MANIFEST_GAPS');
  expect(coverage.ready).toBe(false);
  expect(parsed.scenarios[0]!.oracle.status).toBe('INDEPENDENT_CONFIRMED');
});

function numberFormatArtifact(): NumberFormatCohortArtifact {
  return semanticNumberFormatArtifact();
}
