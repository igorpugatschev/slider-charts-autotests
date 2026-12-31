import {test,expect} from '@playwright/test';
import {executorDependencies} from '../../src/config/executor-independence.js';
for(const [name,text] of Object.entries({module:"import {sky} from '@oai/sky';",dynamic:"await import('@opencode-ai/sdk')",global:'nodeRepl.write(1)',tool:'mcp__sky__click({})',launch:"await runSubprocess('opencode',['run'])",home:"await readFile('/home/u/.codex/config.toml')"}))test(`guard отклоняет ${name}`,()=>{expect(executorDependencies('runtime.ts',text).length).toBeGreaterThan(0);});
test('обычные проектные CLI, GUI и optional injected adapter не требуют агента',()=>{
 expect(executorDependencies('runtime.ts',"import {chromium} from 'playwright'; // nodeRepl in historical comment\nexport const f=async(sky:HostSkyClient)=>sky.list_windows(); await runSubprocess('pwsh',['-File','scripts/windows/owned-host-ui.ps1']);")).toEqual([]);
});
