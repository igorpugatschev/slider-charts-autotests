import assert from 'node:assert/strict';
import {inspectSliderShapes} from '../../ooxml/pptx-inspector.js';

// Книга 03_percent.xlsx, ValuesColumns: Sales и доли Units по четырём категориям.
export function checkPercent(values:unknown[][]) {
  const expected=[[10,20,50,60],[.01,.02,.05,.06],[30,40,70,80],[.03,.04,.07,.08]];
  assert.deepEqual(values,expected,'P-28670-08: неверные доли или порядок рядов');
  for(const [i,sum] of [40.04,60.06,120.12,140.14].entries()) {
    const actual:number=values.reduce((total,series)=>total+Number(series[i]),0);
    assert.ok(Math.abs(sum-actual)<1e-9,`Неверная сумма категории ${i+1}`);
  }
}

export function checkPivot(before:unknown[][],after:unknown[][],initial:number,target:number) {
  assert.notEqual(initial,target);
  assert.equal(before[0]?.[0],initial);
  const expected=structuredClone(before);
  expected[0]![0]=target;
  assert.deepEqual(after,expected,'P-28670-03: обновление D2 или соседние значения');
}

export async function readPivot(file:string) {
  const shapes=await inspectSliderShapes(file);
  assert.equal(shapes.length,1);
  const {datasets,dataLinks}=shapes[0]!.model;
  assert.ok(Array.isArray(datasets) && datasets.length && Array.isArray(dataLinks) && dataLinks.length===1);
  const link=dataLinks[0];
  assert.ok([link.path,link.sheet,link.range].every(v=>typeof v==='string' && v.length));
  const values= datasets.map(row=>{
    assert.ok(Array.isArray(row.values) && row.values.length);
    return row.values as unknown[];
  });
  return {values,source:String(link.path),sheet:String(link.sheet),range:String(link.range)};
}

type Pivot=Awaited<ReturnType<typeof readPivot>>;
export function checkClosedPivot(before:Pivot,after:Pivot) {
  assert.equal(before.sheet,'ValuesColumns');
  assert.equal(before.range,'C4:I13');
  assert.equal(before.source,after.source);
  assert.equal(before.sheet,after.sheet);
  assert.equal(before.range,after.range);
  checkPercent(before.values);
  checkPivot(before.values,after.values,10,37);
}
