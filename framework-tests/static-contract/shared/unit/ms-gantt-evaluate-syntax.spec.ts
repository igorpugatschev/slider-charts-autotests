import {readScenarioSource as readFile} from '../../../../src/config/scenario-source.js';
import {Script} from 'node:vm';
import ts from 'typescript';
import {expect,test} from '@playwright/test';

test('MS Gantt: actual generated expressions компилируются без GUI',async()=>{
 const file='tests/desktop-office/ms-gantt-integration.spec.ts',source=await readFile(file,'utf8'),tree=ts.createSourceFile(file,source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TS);
 let ctx='';const expressions:string[]=[];
 function visit(node:ts.Node){if(ts.isVariableDeclaration(node)&&node.name.getText(tree)==='ctx'&&node.initializer&&ts.isNoSubstitutionTemplateLiteral(node.initializer))ctx=node.initializer.text;if(ts.isCallExpression(node)&&ts.isPropertyAccessExpression(node.expression)&&node.expression.name.text==='evaluate'){const a=node.arguments[0];if(a&&(ts.isTemplateExpression(a)||ts.isNoSubstitutionTemplateLiteral(a)))expressions.push(a.getText(tree));}ts.forEachChild(node,visit);}visit(tree);
 const builder=tree.statements.find((n):n is ts.FunctionDeclaration=>ts.isFunctionDeclaration(n)&&n.name?.text==='menuFind');expect(builder).toBeDefined();
 const compiled=ts.transpileModule(builder!.getText(tree),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.None}}).outputText;
 const menuFind=new Function(compiled+';return menuFind;')() as (parameter:string)=>string;

 expect(ctx).toContain('__msGanttEditor');expect(expressions.length).toBeGreaterThan(7);
 for(const ids of [[],['qa-ms-task-0'],['qa-ms-task-0','qa-ms-task-2']])for(const action of ['format','hide'])for(const expression of expressions){const js=new Function('ctx','menuFind','ids','id','action','original',`return ${expression}`)(ctx,menuFind,ids,'qa-ms-task-0',action,JSON.stringify({chartType:'gantt'})) as string;expect(()=>new Script(js)).not.toThrow();}
});
