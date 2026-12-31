import {readFile} from 'node:fs/promises';
import {startProjectUi} from '../src/config/project-ui.js';
import {parseRegressionPlan} from '../src/config/regression-plan.js';

const args=process.argv.slice(2);
if(args.length!==2||args[0]!=='--plan'||!args[1])throw Error('Использование: npm run test:ui -- --plan configs/plan.json');
const plan=parseRegressionPlan(JSON.parse(await readFile(args[1],'utf8')));
const ui=await startProjectUi({root:process.cwd(),plan});
process.stdout.write(`Проектный GUI Slider Diagram: ${ui.url}\nОстановка: Ctrl+C; активный прогон и cleanup будут завершены.\n`);
await new Promise<void>(resolve=>{
 const stop=():void=>{process.off('SIGINT',stop);process.off('SIGTERM',stop);resolve();};
 process.once('SIGINT',stop);process.once('SIGTERM',stop);
});
await ui.close();
