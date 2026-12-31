import { expect,test } from '@playwright/test';
import { Script } from 'node:vm';
import ts from 'typescript';
import { readScenarioSource as readFile } from "../../../../src/config/scenario-source.js";
import { WARNING_CLICK_TARGET_READ,WARNING_SOURCE_SHEETS_READ } from "../../../../src/desktop-office/warning-observer.js";

export function register003() {
test('warning integration: реально генерируемые CDP expressions имеют корректный JS',async()=>{
 const source=await readFile('tests/desktop-office/ms-formula-warning-integration.spec.ts','utf8');
 const tree=ts.createSourceFile('warning.ts',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TS);
 let visible='';const expressions:string[]=[];
 function visit(node:ts.Node){
  if(ts.isVariableDeclaration(node)&&node.name.getText(tree)==='visible'&&node.initializer&&ts.isNoSubstitutionTemplateLiteral(node.initializer))visible=node.initializer.text;
  if(ts.isCallExpression(node)&&ts.isPropertyAccessExpression(node.expression)&&node.expression.name.text==='evaluate'){
   const expression=node.arguments[0];if(expression&&(ts.isTemplateExpression(expression)||ts.isNoSubstitutionTemplateLiteral(expression)))expressions.push(expression.getText(tree));
  }
  ts.forEachChild(node,visit);
 }
 visit(tree);expect(expressions.length).toBeGreaterThan(3);
 for(const text of [undefined,'Хорошо'])for(const expression of expressions){
  const script=new Function('visible','selector','text','fixture','name','WARNING_SOURCE_SHEETS_READ','expectedNames','WARNING_CLICK_TARGET_READ',`return ${expression}`)(visible,'.warning-confirm',text,{sheets:2},'Второй',WARNING_SOURCE_SHEETS_READ,['Данные','Второй'],WARNING_CLICK_TARGET_READ) as string;
  expect(()=>new Script(script)).not.toThrow();
 }
});
}
