import {readScenarioSource as readFile} from '../../../../src/config/scenario-source.js';
import {Script} from 'node:vm';
import ts from 'typescript';
import {expect,test} from '@playwright/test';

test('MS Table alignment: actual generated CDP JavaScript имеет корректный синтаксис',async()=>{
 const file='tests/desktop-office/ms-table-alignment-integration.spec.ts',source=await readFile(file,'utf8');
 const tree=ts.createSourceFile(file,source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TS);
 const literals:Record<string,string>={},expressions:string[]=[];
 function visit(node:ts.Node){
  if(ts.isVariableDeclaration(node)&&node.initializer&&ts.isNoSubstitutionTemplateLiteral(node.initializer))literals[node.name.getText(tree)]=node.initializer.text;
  if(ts.isCallExpression(node)&&ts.isPropertyAccessExpression(node.expression)&&node.expression.name.text==='evaluate'){
   const arg=node.arguments[0];if(arg&&(ts.isTemplateExpression(arg)||ts.isNoSubstitutionTemplateLiteral(arg)))expressions.push(arg.getText(tree));
  }ts.forEachChild(node,visit);
 }visit(tree);
 expect(literals.ctx).toContain('__msTableEditor');expect(literals.select).toContain('getContext');expect(expressions.length).toBeGreaterThan(7);
 for(const count of [1,2])for(const h of ['left','center','right'])for(const v of ['top','center','bottom'])for(const expression of expressions){
  const js=new Function('ctx','select','count','h','v','original',`return ${expression}`)(literals.ctx,literals.select,count,h,v,JSON.stringify({chartType:'table',data:{values:[]}})) as string;
  expect(()=>new Script(js),'Generated JS без TS и ошибок интерполяции').not.toThrow();
 }
});
