import { captureActivationProof, readFreshActivationStatus } from "./lib/license-activation-proof.js";
import { withResourceLifecycle } from "../src/desktop-office/resource-lifecycle.js";
import { runSubprocess } from "../src/config/async-subprocess.js";
import path from "node:path";
import { loadR7Options } from "../src/config/r7-options.js";
import { holdLicenseRunLock } from "../src/r7/license-run-lock.js";
const releaseLicenseLock = await holdLicenseRunLock(loadR7Options().artifactRoot, "license-expiry-session");
await withResourceLifecycle(async () => {
    const phase = process.argv[2];
    if (phase !== "arm" && phase !== "verify") {
        throw new Error("ожидается фаза arm или verify");
    }
    if (phase === "arm" && process.env.SLIDER_R7_ALLOW_EXPIRY_ARM !== "true") {
        throw new Error("LICENSE_EXPIRY_ARM_NOT_APPROVED: задайте SLIDER_R7_ALLOW_EXPIRY_ARM=true");
    }
    const playwrightCli = path.join(process.cwd(), "node_modules", "@playwright", "test", "cli.js");
    const commonEnv = {
        ...process.env,
        SLIDER_R7_RUNNER_ENABLED: "true",
        SLIDER_R7_ROLE: "ENTERPRISE"
    };
    const activationProof = await captureActivationProof(loadR7Options().artifactRoot);
    let failure = 0;
    let armed = false;
    await withResourceLifecycle(async () => {
        if (phase === "arm") {
            failure = await runSpec("activate one daily ENTERPRISE key", "bar-license-session-activation.spec.ts");
            if (failure === 0 && await readFreshActivationStatus(activationProof) !== "passed")
                failure = 1;
            if (failure === 0) {
                failure = await runArmRegression();
            }
            if (failure === 0) {
                failure = await runExpiry("arm");
                armed = failure === 0;
            }
        }
        else {
            failure = await runExpiry("verify");
        }
    }, [async () => {
            // Успешный arm — единственный намеренный выход не в FREE: лицензия должна
            // естественно истечь к verify следующего локального дня.
            if (!armed) {
                const cleanup = await runSpec("guaranteed FREE cleanup", "bar-license-session-cleanup.spec.ts");
                failure ||= cleanup;
            }
        }]);
    if (armed) {
        process.stdout.write("\n[expiry session] ARMED: ENTERPRISE оставлен активным до verify; " +
            "не запускайте обычную деактивацию до следующего локального дня.\n");
    }
    process.exitCode = failure;
    async function runArmRegression(): Promise<number> {
        const specs: Array<[
            string,
            string
        ]> = [
            ["functional regression", "bar-regression-smoke.spec.ts"],
            ["ENTERPRISE visual regression", "bar-visual-baseline.spec.ts"],
            ["crash recovery", "bar-crash-recovery.spec.ts"]
        ];
        for (const [label, fileName] of specs) {
            const result = await runSpec(label, fileName);
            if (result !== 0)
                return result;
        }
        return 0;
    }
    async function runExpiry(expiryPhase: "arm" | "verify"): Promise<number> {
        process.stdout.write(`\n[expiry session] ${expiryPhase}\n`);
        const result = await runSubprocess(process.execPath, [
            playwrightCli,
            "test",
            "--project=r7-desktop",
            "tests/r7-desktop/bar-license-expiry.spec.ts"
        ], {
            cwd: process.cwd(),
            env: {
                ...commonEnv,
                SLIDER_R7_LICENSE_EXPIRY_PHASE: expiryPhase
            },
            onOutput: ({ stream, text }) => { process[stream].write(text); }
        });
        return result.code ?? 1;
    }
    async function runSpec(label: string, fileName: string): Promise<number> {
        process.stdout.write(`\n[expiry session] ${label}\n`);
        const result = await runSubprocess(process.execPath, [
            playwrightCli,
            "test",
            "--project=r7-desktop",
            `tests/r7-desktop/${fileName}`
        ], {
            cwd: process.cwd(),
            env: commonEnv,
            onOutput: ({ stream, text }) => { process[stream].write(text); }
        });
        return result.code ?? 1;
    }
}, [async () => { await releaseLicenseLock(); }]);
