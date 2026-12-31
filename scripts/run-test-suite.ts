import {writeFile} from "node:fs/promises";
import {sharedEntry} from '../src/config/shared-runner.js';
await sharedEntry('suite');
import { parseArchitectureArguments, runArchitectureSuite } from "../src/config/architecture-runner.js";
const result = await runArchitectureSuite({ root: process.cwd(), ...parseArchitectureArguments(process.argv.slice(2)) });
process.stdout.write(JSON.stringify(result, null, 2) + "\n");
if(process.env.CHARTS_JOB_REPORT) await writeFile(process.env.CHARTS_JOB_REPORT,JSON.stringify(result,null,2)+"\n",{flag:"wx"});
process.exitCode = result.exitCode;
