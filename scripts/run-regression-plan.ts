import {readFile} from 'node:fs/promises';
import {parseRegressionPlan,runRegressionPlan} from '../src/config/regression-plan.js';
const args=process.argv.slice(2);
if(args.length!==1)throw Error('Использование: npm run test:plan -- configs/my-regression-plan.json');
const plan=parseRegressionPlan(JSON.parse(await readFile(args[0]!,'utf8')));
const result=await runRegressionPlan({root:process.cwd(),plan,onProgress:event=>{process.stdout.write(JSON.stringify(event)+'\n');}});
process.stdout.write(JSON.stringify(result,null,2)+'\n');process.exitCode=result.exitCode;
