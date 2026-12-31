import path from 'node:path';
import {expect} from '@playwright/test';
import type {SliderDiagramDriver} from '../../r7/slider/slider-diagram-driver.js';
import type {XlsxPreviewDriver} from '../../r7/slider/xlsx-preview-driver.js';

// Относительные адреса из A1:E4 при смещении на одну строку и один столбец.
const expected = {
  1: ['=10+5-7','=SUM(B3:C3)','=B3+C3'],
  2: ['=10+5-7','=SUM(C4:D4)','=C4+D4']
};
const values = [8,15,15];

export function matchesLinkedFormulas(position:1|2,actual:string[]) {
  return actual.length===values.length && actual.every((value,i)=>
    value.replace(/\s+/g,'').replace(/СУММ/gi,'SUM').toUpperCase()===expected[position][i]);
}

async function checkCells(slider:SliderDiagramDriver,position:1|2,phase:string) {
  let formulas:string[]=[];
  await expect.poll(async()=>{
    formulas=[];
    try {
      for(let i=0;i<values.length;i++)
        formulas.push((await slider.readBarFormulaBar(position,position+i)).formulaBar);
      return matchesLinkedFormulas(position,formulas) ? true : formulas;
    } catch { return null; } // Панель перерисовывается после перемещения.
  },{message:`${phase}: ожидаются ${expected[position]}`}).toBe(true);
  for(const [i,value] of values.entries()){
    const cell=await slider.readBarFormulaBar(position,position+i);
    expect.soft(Number(cell.calculatedValue),`${phase}: значение ${i}`).toBeCloseTo(value,8);
  }
  return formulas;
}

export async function moveLinkedFormulas(slider:SliderDiagramDriver,preview:XlsxPreviewDriver,observations:unknown[]=[]) {
  await preview.importFile(path.resolve('data/common/xlsx/bar-xlsx-formulas.xlsx'),'Формулы','A1:E4');
  const position=async()=> (await slider.readBarDataLinkRuntimeState()).links[0]?.position;
  await expect.poll(position).toEqual({row:0,column:0});
  observations.push({phase:'imported',formulas:await checkCells(slider,1,'Импорт')});
  await slider.openLinksMoveWindow();
  observations.push({phase:'dragged',drag:await slider.moveLinkedRange(1,1)});
  await checkCells(slider,2,'Перенос');
  await slider.clearNotLinkedData();
  observations.push({phase:'cleared',formulas:await checkCells(slider,2,'Очистка')});
  await slider.applyLinksMoveWindow();
  await preview.openDataEditor();
  await expect.poll(position).toEqual({row:1,column:1});
  await checkCells(slider,2,'Применение');
  observations.push({phase:'applied',links:(await slider.readBarDataLinkRuntimeState()).links});
}
