import { execFile } from "node:child_process";
import { promisify } from "node:util";


export const command = promisify(execFile);