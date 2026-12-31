import { expect,test } from '@playwright/test';
import { Script } from 'node:vm';
import ts from 'typescript';
import { readScenarioSource as readFile } from "../../../../src/config/scenario-source.js";
export function register03(){

test('TEXT-HEIGHT: фактически отправляемые evaluate templates компилируются без DOM',async()=>{
 const text=await readFile('tests/r7-desktop/multiline-label-editor-height-release.spec.ts','utf8');
 const tree=ts.createSourceFile('height.ts',text,ts.ScriptTarget.Latest,true,ts.ScriptKind.TS);
 let context='';const expressions:string[]=[];
 function visit(node:ts.Node){
  if(ts.isVariableDeclaration(node)&&node.name.getText(tree)==='context'&&node.initializer&&ts.isNoSubstitutionTemplateLiteral(node.initializer))context=node.initializer.text;
  if(ts.isCallExpression(node)&&ts.isPropertyAccessExpression(node.expression)&&node.expression.name.text==='evaluate'){
   const arg=node.arguments[0];if(arg&&(ts.isTemplateExpression(arg)||ts.isNoSubstitutionTemplateLiteral(arg)))expressions.push(arg.getText(tree));
  }
  ts.forEachChild(node,visit);
 }
 visit(tree);expect(context).toContain('frameEditor');expect(expressions.length).toBeGreaterThan(5);
 for(const expression of expressions)for(const size of [18,20])for(const report of [false,true]){
  const js=new Function('context','size','report','baseline',`return ${expression}`)(context,size,report,-1) as string;
  expect(()=>new Script(js),'Синтаксис generated JavaScript до CDP').not.toThrow();
 }
});
}

export function register04(){

test('TEXT-HEIGHT integration: generated JavaScript всех вариантов и DOM/raster компилируется',async()=>{
 const source=await readFile('tests/r7-desktop/multiline-label-layout-integration-release.spec.ts','utf8');
 const tree=ts.createSourceFile('layout.ts',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TS);
 let context='';const expressions:string[]=[];
 function visit(node:ts.Node){
  if(ts.isVariableDeclaration(node)&&node.name.getText(tree)==='ctx'&&node.initializer&&ts.isNoSubstitutionTemplateLiteral(node.initializer))context=node.initializer.text;
  if(ts.isCallExpression(node)&&ts.isPropertyAccessExpression(node.expression)&&node.expression.name.text==='evaluate'){
   const arg=node.arguments[0];if(arg&&(ts.isTemplateExpression(arg)||ts.isNoSubstitutionTemplateLiteral(arg)))expressions.push(arg.getText(tree));
  }
  ts.forEachChild(node,visit);
 }
 visit(tree);expect(context).toContain('frameEditor');expect(expressions.length).toBeGreaterThan(4);
 for(const rich of [false,true])for(const sizes of [[20,20,20,20],[20,18,20,20]])for(const withDom of [false,true])for(const expression of expressions){
  const js=new Function('ctx','variant','withDom','file',`return ${expression}`)(context,{rich,sizes},withDom,'C:/fixture.pptx') as string;
  expect(()=>new Script(js),'Generated integration expression без TypeScript в runtime').not.toThrow();
 }
});
}
