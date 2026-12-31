import {createResearchContext} from '../src/config/research-context.js';
const args=process.argv.slice(2);const values:Record<string,string>={};
for(let i=0;i<args.length;i+=2){const key=args[i]!,value=args[i+1];if(!['--source','--base','--head','--out'].includes(key)||values[key]||!value||value.startsWith('--'))throw Error('Использование: npm run qa:research -- --source ../repo --base SHA [--head HEAD] [--out artifacts/research]');values[key]=value;}
if(!values['--source']||!values['--base'])throw Error('Требуются --source и --base');
const result=await createResearchContext({source:values['--source'],base:values['--base'],head:values['--head'],artifactRoot:values['--out']});
process.stdout.write(JSON.stringify({status:result.status,output:result.output,base:result.base,head:result.head,modules:result.modules.length,dirty:result.dirty})+'\n');
