import {readScenarioSource as readFile} from '../../../../src/config/scenario-source.js';
import {Script} from 'node:vm';
import ts from 'typescript';
import {expect,test} from '@playwright/test';
test('MS copy style: фактические generated CDP expressions компилируются',async()=>{
 const file='tests/desktop-office/ms-copy-style-integration.spec.ts',source=await readFile(file,'utf8'),tree=ts.createSourceFile(file,source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TS);let ctx='';const expressions:string[]=[];
 function visit(n:ts.Node){if(ts.isVariableDeclaration(n)&&n.name.getText(tree)==='ctx'&&n.initializer&&ts.isNoSubstitutionTemplateLiteral(n.initializer))ctx=n.initializer.text;if(ts.isCallExpression(n)&&ts.isPropertyAccessExpression(n.expression)&&n.expression.name.text==='evaluate'){const a=n.arguments[0];if(a&&(ts.isTemplateExpression(a)||ts.isNoSubstitutionTemplateLiteral(a)))expressions.push(a.getText(tree));}ts.forEachChild(n,visit);}visit(tree);expect(ctx).toContain('__msCopyEditor');expect(expressions.length).toBeGreaterThan(6);
 for(const crossType of [false,true])for(const expression of expressions){const js=new Function('ctx','crossType','baseline','after','original','result',`return ${expression}`)(ctx,crossType,{chartType:'bar',datasets:[]},{chartType:'line'},JSON.stringify({chartType:'bar'}),{snapshot:{sourceChartType:'bar',datasets:[]}}) as string;expect(()=>new Script(js)).not.toThrow();}
});
