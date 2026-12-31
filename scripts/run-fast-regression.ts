import {runFastRegression} from '../src/config/fast-regression-runner.js';
const args=process.argv.slice(2);let workers:[number,number,number]|undefined;
if(args.length){if(args.length!==2||args[0]!=='--workers'||!/^\d+,\d+,\d+$/.test(args[1]!))throw Error('Использование: npx tsx scripts/run-fast-regression.ts [--workers 6,2,2]');workers=args[1]!.split(',').map(Number) as [number,number,number];}
const result=await runFastRegression({root:process.cwd(),workers,onProgress:event=>{process.stdout.write(JSON.stringify(event)+'\n');}});process.stdout.write(JSON.stringify(result,null,2)+'\n');process.exitCode=result.exitCode;
