import { captureActivationProof, readFreshActivationStatus } from "./lib/license-activation-proof.js";
import { withResourceLifecycle } from "../src/desktop-office/resource-lifecycle.js";
import { runSubprocess } from "../src/config/async-subprocess.js";
import path from "node:path";
import { loadR7Options } from "../src/config/r7-options.js";
import { holdLicenseRunLock } from "../src/r7/license-run-lock.js";
const releaseLicenseLock = await holdLicenseRunLock(loadR7Options().artifactRoot, "enterprise-session");
await withResourceLifecycle(async () => {
    const playwrightCli = path.join(process.cwd(), "node_modules", "@playwright", "test", "cli.js");
    const commonEnv = {
        ...process.env,
        SLIDER_R7_RUNNER_ENABLED: "true",
        SLIDER_R7_ROLE: "ENTERPRISE"
    };
    const visualCandidates = process.argv.includes("--visual-candidates");
    const activationProof = await captureActivationProof(loadR7Options().artifactRoot);
    let failure = 0;
    let deactivation = 0;
    let activated = false;
    await withResourceLifecycle(async () => {
        failure = await runSpec("activation", "bar-license-session-activation.spec.ts");
        activated = failure === 0 && await readFreshActivationStatus(activationProof) === "passed";
        if (!activated)
            failure ||= 1;
        if (activated) {
            const functional = await runSpec("functional regression", "bar-regression-smoke.spec.ts");
            failure ||= functional;
            const visual = await runSpec("ENTERPRISE visual regression", "bar-visual-baseline.spec.ts", visualCandidates ? [
                "--grep",
                "канонический visual|visual baseline граничных|visual baseline осей",
                "--update-snapshots=missing"
            ] : []);
            failure ||= visual;
            const crash = await runSpec("crash recovery", "bar-crash-recovery.spec.ts");
            failure ||= crash;
        }
    }, [async () => {
            deactivation = activated
                ? await runSpec("deactivation", "bar-license-deactivation.spec.ts") : await runSpec("cleanup after rejected activation", "bar-license-session-cleanup.spec.ts");
            if (deactivation !== 0) {
                await runSpec("emergency cleanup", "bar-license-session-cleanup.spec.ts");
            }
        }]);
    process.exitCode = failure || deactivation;
    async function runSpec(label: string, fileName: string, extraArgs: string[] = []): Promise<number> {
        process.stdout.write(`\n[ENTERPRISE session] ${label}\n`);
        const result = await runSubprocess(process.execPath, [
            playwrightCli,
            "test",
            "--project=r7-desktop",
            `tests/r7-desktop/${fileName}`,
            ...extraArgs
        ], {
            cwd: process.cwd(),
            env: commonEnv,
            onOutput: ({ stream, text }) => { process[stream].write(text); }
        });
        return result.code ?? 1;
    }
}, [async () => { await releaseLicenseLock(); }]);
