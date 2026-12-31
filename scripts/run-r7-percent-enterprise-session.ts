import { captureActivationProof, readFreshActivationStatus } from "./lib/license-activation-proof.js";
import { withResourceLifecycle } from "../src/desktop-office/resource-lifecycle.js";
import { runSubprocess } from "../src/config/async-subprocess.js";
import path from "node:path";
import { loadR7Options } from "../src/config/r7-options.js";
import { holdLicenseRunLock } from "../src/r7/license-run-lock.js";
const options = loadR7Options();
const release = await holdLicenseRunLock(options.artifactRoot, "percent-enterprise-session");
await withResourceLifecycle(async () => {
    const playwright = path.join(process.cwd(), "node_modules", "@playwright", "test", "cli.js");
    const env = {
        ...process.env,
        SLIDER_R7_RUNNER_ENABLED: "true",
        SLIDER_R7_ROLE: "ENTERPRISE"
    };
    const activationProof = await captureActivationProof(loadR7Options().artifactRoot);
    let failure = 0;
    let activated = false;
    let deactivated = false;
    await withResourceLifecycle(async () => {
        failure = await run("активация одного дневного ключа", "bar-license-session-activation.spec.ts");
        activated = failure === 0 && await readFreshActivationStatus(activationProof) === "passed";
        if (!activated)
            failure ||= 1;
        if (activated) {
            const visual = await run("ENTERPRISE вид и экспорт", "percent-visual-baseline.spec.ts");
            failure ||= visual;
            const transition = await run("штатная деактивация", "percent-license-deactivation.spec.ts");
            deactivated = transition === 0;
            failure ||= transition;
        }
    }, [async () => {
            if (activated && !deactivated) {
                const cleanup = await run("гарантированное восстановление FREE", "bar-license-deactivation.spec.ts");
                failure ||= cleanup;
            }
            else if (!activated) {
                const cleanup = await run("очистка после отклонённой активации", "bar-license-session-cleanup.spec.ts");
                failure ||= cleanup;
            }
        }]);
    process.exitCode = failure;
    async function run(label: string, file: string): Promise<number> {
        process.stdout.write(`\n[процентная ENTERPRISE-сессия] ${label}\n`);
        const result = await runSubprocess(process.execPath, [
            playwright, "test", "--project=r7-desktop", `tests/r7-desktop/${file}`
        ], { cwd: process.cwd(), env, onOutput: ({ stream, text }) => { process[stream].write(text); } });
        return result.code ?? 1;
    }
}, [async () => { await release(); }]);
