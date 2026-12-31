import {readScenarioSource as readFile} from '../../../../src/config/scenario-source.js';
import {Script} from 'node:vm';
import ts from 'typescript';
import {expect,test} from '@playwright/test';

test('MS layout integration: actual generated CDP JavaScript компилируется до runtime',async()=>{
 const file='tests/desktop-office/multiline-label-layout-integration.spec.ts';
 const source=await readFile(file,'utf8');
 const tree=ts.createSourceFile(file,source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TS);
 let context='';const expressions:string[]=[];
 function visit(node:ts.Node){
  if(ts.isVariableDeclaration(node)&&node.name.getText(tree)==='ctx'&&node.initializer&&ts.isNoSubstitutionTemplateLiteral(node.initializer))context=node.initializer.text;
  if(ts.isCallExpression(node)&&ts.isPropertyAccessExpression(node.expression)&&node.expression.name.text==='evaluate'){
   const arg=node.arguments[0];
   if(arg&&(ts.isTemplateExpression(arg)||ts.isNoSubstitutionTemplateLiteral(arg)))expressions.push(arg.getText(tree));
  }
  ts.forEachChild(node,visit);
 }
 visit(tree);expect(context).toContain('__msLayoutEditor');expect(expressions.length).toBeGreaterThan(5);
 // Не исполняем DOM/CDP: проверяем фактический сериализованный JS, включая finally restore.
 for(const rich of [false,true])for(const withDom of [false,true])for(const sizes of [[20,20,20,20],[20,18,20,20]])for(const expression of expressions){
  const js=new Function('ctx','variant','withDom','parts','original',`return ${expression}`)(context,{rich,sizes},withDom,[],JSON.stringify({chartType:'bar'})) as string;
  expect(()=>new Script(js),'Generated JS без TypeScript/ошибок escaping').not.toThrow();
 }
});
