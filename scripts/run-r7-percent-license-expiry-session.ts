import { captureActivationProof, readFreshActivationStatus } from "./lib/license-activation-proof.js";
import { withResourceLifecycle } from "../src/desktop-office/resource-lifecycle.js";
import { runSubprocess } from "../src/config/async-subprocess.js";
import path from "node:path";
import { loadR7Options } from "../src/config/r7-options.js";
import { holdLicenseRunLock } from "../src/r7/license-run-lock.js";
const phase = process.argv[2];
if (phase !== "arm" && phase !== "verify") {
    throw new Error("ожидается фаза arm или verify");
}
if (phase === "arm" && process.env.SLIDER_R7_ALLOW_EXPIRY_ARM !== "true") {
    throw new Error("LICENSE_EXPIRY_ARM_NOT_APPROVED: задайте SLIDER_R7_ALLOW_EXPIRY_ARM=true");
}
const options = loadR7Options();
const release = await holdLicenseRunLock(options.artifactRoot, "percent-license-expiry-session");
await withResourceLifecycle(async () => {
    const playwright = path.join(process.cwd(), "node_modules", "@playwright", "test", "cli.js");
    const env = {
        ...process.env,
        SLIDER_R7_RUNNER_ENABLED: "true",
        SLIDER_R7_ROLE: "ENTERPRISE",
        SLIDER_R7_CHART_TYPE: "100percent"
    };
    const activationProof = await captureActivationProof(loadR7Options().artifactRoot);
    let failure = 0;
    let activated = false;
    let armed = false;
    await withResourceLifecycle(async () => {
        if (phase === "arm") {
            failure = await run("активация одного дневного ключа", "bar-license-session-activation.spec.ts");
            activated = failure === 0 && await readFreshActivationStatus(activationProof) === "passed";
            if (!activated)
                failure ||= 1;
            if (activated) {
                const visual = await run("ENTERPRISE-регресс процентной диаграммы", "percent-visual-baseline.spec.ts");
                failure ||= visual;
            }
            if (failure === 0) {
                const arm = await runExpiry("arm");
                armed = arm === 0;
                failure ||= arm;
            }
        }
        else {
            failure = await runExpiry("verify");
        }
    }, [async () => {
            if (!armed && activated) {
                const cleanup = await run("восстановление FREE с проверкой нового процесса", "bar-license-deactivation.spec.ts");
                failure ||= cleanup;
            }
            else if (!armed && phase === "arm") {
                const cleanup = await run("очистка после отклонённой активации", "bar-license-session-cleanup.spec.ts");
                failure ||= cleanup;
            }
        }]);
    if (armed) {
        process.stdout.write("\n[истечение процентной лицензии] ПОДГОТОВЛЕНО: ENTERPRISE оставлен " +
            "до начала следующего локального дня.\n");
    }
    process.exitCode = failure;
    async function runExpiry(expiryPhase: "arm" | "verify"): Promise<number> {
        return await run("проверка естественного истечения", "bar-license-expiry.spec.ts", {
            SLIDER_R7_LICENSE_EXPIRY_PHASE: expiryPhase
        });
    }
    async function run(label: string, file: string, extraEnv: Record<string, string> = {}): Promise<number> {
        process.stdout.write(`\n[истечение процентной лицензии] ${label}\n`);
        const result = await runSubprocess(process.execPath, [
            playwright, "test", "--project=r7-desktop", `tests/r7-desktop/${file}`
        ], { cwd: process.cwd(), env: { ...env, ...extraEnv }, onOutput: ({ stream, text }) => { process[stream].write(text); } });
        return result.code ?? 1;
    }
}, [async () => { await release(); }]);
