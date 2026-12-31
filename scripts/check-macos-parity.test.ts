import assert from 'node:assert/strict';
import {test} from 'node:test';
import {indexCandidates, inputs, matchSelection} from './check-macos-parity.js';

const spec={file:'a.spec.ts',title:'A ',tests:[{}]};
const report={errors:[],suites:[{specs:[],suites:[{specs:[spec]}]}]};
test('При равной длине замена варианта дубликатом теряет покрытие',()=>{
  const first={caseId:'chart',variant:'A'};
  const other={...first,variant:'B'};
  matchSelection([first,other],[other,first]);
  assert.throws(()=>matchSelection([first,first],[first,other]));
});
test('Заголовок вместе с пробелом и файл определяют ровно один запуск',()=>{
  const find=indexCandidates(report);
  assert.equal(find(spec),1);
  assert.throws(()=>find({...spec,title:'A'}));
  assert.throws(()=>find({...spec,file:'b.spec.ts'}));
  assert.throws(()=>indexCandidates({...report,suites:[...report.suites,...report.suites]})(spec));
  assert.throws(()=>indexCandidates({...report,errors:['сбой']}));
});
test('Прямой путь и части пути дают один вход, отсутствующий файл остаётся видимым',()=>{
  assert.deepEqual(inputs(`'data/common/xlsx/a.xlsx'; path.resolve("data", "common", "xlsx", "a.xlsx"); 'data/regression/1/О П.pptx'`),
    ['data/common/xlsx/a.xlsx','data/regression/1/О П.pptx']);
});
