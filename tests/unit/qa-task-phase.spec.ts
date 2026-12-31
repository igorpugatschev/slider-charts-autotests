import { expect, test } from "@playwright/test";
import { ESLint } from "eslint";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { runSubprocess } from "../../src/config/async-subprocess.js";
import { gatePhase, summarizePlatforms } from "../../src/qa/task-phases.js";

function baseState(overrides: Record<string, unknown> = {}) {
  return {
    schema_version: 3,
    contract: "slider-diagram-task-state-v3",
    task_id: "28554",
    lifecycle: "CONTEXT_REVIEW",
    context_review: {
      contextBasisId: "basis-a",
      approval: { status: "PENDING", basisId: null as string | null },
    },
    product_testing: { verdict: null },
    release_regression: { targetScope: [] },
    publication: { userReviewed: false, approval: { status: "PENDING" } },
    ...overrides,
  };
}

test("контекстный review разрешён только в своей фазе", () => {
  const allowed = gatePhase("context-review", baseState());
  expect(allowed.outcome).toBe("RUN");
  expect(allowed.nextLifecycle).toBe("TEST_BASIS_APPROVED");

  const refused = gatePhase("context-review", baseState({ lifecycle: "PRODUCT_TESTING" }));
  expect(refused.outcome).toBe("REFUSED");
  expect(refused.reasons).toContain("PHASE_NOT_AVAILABLE_AT_PRODUCT_TESTING");
});

test("тестирование требует утверждённого базиса и не начинается само", () => {
  const withoutApproval = gatePhase("product-testing", baseState({ lifecycle: "TEST_BASIS_APPROVED" }));
  expect(withoutApproval.outcome).toBe("REFUSED");
  expect(withoutApproval.reasons).toContain("TEST_BASIS_NOT_APPROVED");

  const approved = baseState({ lifecycle: "TEST_BASIS_APPROVED" });
  approved.context_review.approval = { status: "APPROVED", basisId: "basis-a" };
  const decision = gatePhase("product-testing", approved);
  expect(decision.outcome).toBe("RUN");
  expect(decision.nextLifecycle).toBe("PRODUCT_VERDICT_READY");
});

test("устаревший базис блокирует тестирование", () => {
  const stale = baseState({ lifecycle: "TEST_BASIS_APPROVED" });
  stale.context_review.approval = { status: "APPROVED", basisId: "basis-old" };
  const decision = gatePhase("product-testing", stale);
  expect(decision.outcome).toBe("REFUSED");
  expect(decision.reasons).toContain("TEST_BASIS_STALE");
});

test("регрессия требует прежний вердикт и непустой scope", () => {
  const empty = baseState({ lifecycle: "PRODUCT_VERDICT_READY" });
  const decision = gatePhase("release-regression", empty);
  expect(decision.outcome).toBe("REFUSED");
  expect(decision.reasons).toContain("PRODUCT_VERDICT_MISSING");
  expect(decision.reasons).toContain("REGRESSION_SCOPE_EMPTY");
});

test("публикация требует пользовательского review и отдельного approval", () => {
  const decision = gatePhase("publication-review", baseState({ lifecycle: "USER_REVIEW" }));
  expect(decision.outcome).toBe("REFUSED");
  expect(decision.reasons).toContain("USER_REVIEW_REQUIRED");
  expect(decision.reasons).toContain("PUBLICATION_APPROVAL_REQUIRED");
});

test("NOT_RUN не превращается в PASS, частичное покрытие даёт SCOPED", () => {
  const partial = summarizePlatforms([
    { platform: "macos", host: "Р-7 Презентации", state: "PASS", evidence: "run-1" },
    { platform: "windows", host: "PowerPoint", state: "NOT_RUN" },
  ]);
  expect(partial.verdict).toBe("SCOPED");
  expect(partial.measured).toBe(1);
  expect(partial.notRun).toBe(1);

  const nothing = summarizePlatforms([{ platform: "windows", host: "Excel", state: "NOT_RUN" }]);
  expect(nothing.verdict).toBe("NOT_RUN");

  const failing = summarizePlatforms([
    { platform: "macos", host: "Р-7 Презентации", state: "PASS" },
    { platform: "windows", host: "Excel", state: "FAIL" },
  ]);
  expect(failing.verdict).toBe("FAIL");
  expect(failing.failing).toEqual(["windows×Excel"]);
});

test("CLI разрешает фазу и отказывает без нужного перехода", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "qa-task-phase-"));
  try {
    const approved = baseState({ lifecycle: "TEST_BASIS_APPROVED" });
    approved.context_review.approval = { status: "APPROVED", basisId: "basis-a" };
    const approvedPath = path.join(dir, "approved.json");
    await writeFile(approvedPath, JSON.stringify(approved));
    const allowed = await runSubprocess(process.execPath, ["--import", "tsx", "scripts/qa/task-phase.ts", "product-testing", "--state", approvedPath], { timeoutMs: 15_000 });
    expect(allowed.code, allowed.stderr).toBe(0);
    expect(JSON.parse(allowed.stdout).status).toBe("PHASE_ALLOWED");

    const pendingPath = path.join(dir, "pending.json");
    await writeFile(pendingPath, JSON.stringify(baseState({ lifecycle: "TEST_BASIS_APPROVED" })));
    const refused = await runSubprocess(process.execPath, ["--import", "tsx", "scripts/qa/task-phase.ts", "product-testing", "--state", pendingPath], { timeoutMs: 15_000 });
    expect(refused.code).toBe(2);
    expect(JSON.parse(refused.stdout).reasons).toContain("TEST_BASIS_NOT_APPROVED");

    const status = await runSubprocess(process.execPath, ["--import", "tsx", "scripts/qa/task-phase.ts", "status", "--state", pendingPath], { timeoutMs: 15_000 });
    expect(status.code).toBe(0);
    expect(JSON.parse(status.stdout).lifecycle).toBe("TEST_BASIS_APPROVED");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

for (const blockedPlatform of ["macos", "windows"] as const) {
  test(`BLOCKED ${blockedPlatform} не скрывается за PASS другого хоста`, async () => {
    const result = summarizePlatforms([
      { platform: "macos", host: "Р-7 Презентации", state: "PASS" },
      { platform: blockedPlatform, host: "Excel", state: "BLOCKED" },
    ]);
    expect(result.verdict).toBe("BLOCKED");
    expect(result).toMatchObject({ measured: 1, blocked: [`${blockedPlatform}×Excel`] });
  });
}

test("только BLOCKED остаётся BLOCKED, FAIL приоритетнее BLOCKED", async () => {
  expect(summarizePlatforms([{ platform: "macos", host: "Excel", state: "BLOCKED" }]).verdict).toBe("BLOCKED");
  const mixed = summarizePlatforms([
    { platform: "macos", host: "Excel", state: "BLOCKED" },
    { platform: "windows", host: "PowerPoint", state: "FAIL" },
    { platform: "macos", host: "Р-7 Таблицы", state: "NOT_RUN" },
  ]);
  expect(mixed.verdict).toBe("FAIL");
  expect(mixed).toMatchObject({ blocked: ["macos×Excel"], failing: ["windows×PowerPoint"], notRun: 1 });
});

test("все PASS дают PASS, пустой набор NOT_RUN", async () => {
  expect(summarizePlatforms([{ platform: "macos", host: "Excel", state: "PASS" }]).verdict).toBe("PASS");
  expect(summarizePlatforms([]).verdict).toBe("NOT_RUN");
});

test("CLI status сохраняет BLOCKED и изолирует одновременные вызовы", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "qa-task-phase-parallel-"));
  try {
    const statePath = path.join(dir, "state.json");
    const blockedPath = path.join(dir, "blocked.json");
    const passedPath = path.join(dir, "passed.json");
    await Promise.all([
      writeFile(statePath, JSON.stringify(baseState())),
      writeFile(blockedPath, JSON.stringify([
        { platform: "macos", host: "PowerPoint", state: "PASS" },
        { platform: "macos", host: "Excel", state: "BLOCKED" },
      ])),
      writeFile(passedPath, JSON.stringify([{ platform: "windows", host: "Excel", state: "PASS" }])),
    ]);
    const results = await Promise.allSettled([blockedPath, passedPath].map(platformsPath => runSubprocess(process.execPath,
      ["--import", "tsx", "scripts/qa/task-phase.ts", "status", "--state", statePath, "--platforms", platformsPath], { timeoutMs: 15_000 })));
    for (const result of results) expect(result.status).toBe("fulfilled");
    const parsed = results.map(result => {
      if (result.status !== "fulfilled") throw result.reason;
      expect(result.value.code, result.value.stderr).toBe(0);
      return JSON.parse(result.value.stdout);
    });
    expect(parsed[0].platforms).toMatchObject({ verdict: "BLOCKED", blocked: ["macos×Excel"] });
    expect(parsed[1].platforms).toMatchObject({ verdict: "PASS", blocked: [] });
  } finally { await rm(dir, { recursive: true, force: true }); }
});

for (const target of ["state", "platforms"] as const) {
  for (const problem of ["missing", "invalid-json"] as const) {
    test(`CLI возвращает STATE_UNREADABLE: ${target} / ${problem}`, async () => {
      const dir = await mkdtemp(path.join(tmpdir(), "qa-task-phase-error-"));
      try {
        const statePath = path.join(dir, "state.json");
        const brokenPath = path.join(dir, "broken.json");
        await writeFile(statePath, JSON.stringify(baseState()));
        if (problem === "invalid-json") await writeFile(brokenPath, "{broken");
        const args = ["--import", "tsx", "scripts/qa/task-phase.ts", "status", "--state", target === "state" ? brokenPath : statePath];
        if (target === "platforms") args.push("--platforms", brokenPath);
        const result = await runSubprocess(process.execPath, args, { timeoutMs: 15_000 });
        expect(result.code).toBe(2);
        expect(result.stdout).toBe("");
        expect(JSON.parse(result.stderr.split("\n").find(line => line.startsWith("{")) ?? "")).toMatchObject({ status: "BLOCKED", code: "STATE_UNREADABLE" });
        expect(result.stderr).not.toContain("UnhandledPromiseRejection");
      } finally { await rm(dir, { recursive: true, force: true }); }
    });
  }
}

for (const file of ["scripts/qa/task-phase.ts", "tests/unit/qa-task-phase.spec.ts"]) {
  test(`async guards защищают ${file}`, async () => {
    const eslint = new ESLint({ cwd: process.cwd() });
    const check = async (code: string) => (await eslint.lintText(code, { filePath: path.resolve(file) }))
      .flatMap(result => result.messages).map(message => message.ruleId);
    expect(await check("import {readFileSync} from 'node:fs'; readFileSync('x');"))
      .toContain("async-safety/no-blocking-io");
    expect(await check("import {readFile} from 'node:fs/promises'; readFile('x');"))
      .toContain("@typescript-eslint/no-floating-promises");
    expect(await check("import {readFile} from 'node:fs/promises'; await readFile('x');"))
      .toEqual([]);
  });
}

test("гейт сохраняет отказы схемы, секций и базиса", async () => {
  expect(gatePhase("context-review", null).reasons).toEqual(["LIFECYCLE_UNKNOWN", "STATE_SCHEMA_NOT_V3", "STATE_SECTIONS_MISSING"]);
  expect(gatePhase("context-review", { schema_version: 3, lifecycle: "CONTEXT_REVIEW" }).reasons).toEqual(["STATE_SECTIONS_MISSING"]);
  const state = baseState({ lifecycle: "TEST_BASIS_APPROVED" });
  state.context_review.approval = { status: "APPROVED", basisId: null };
  expect(gatePhase("product-testing", state).reasons).toEqual(["TEST_BASIS_APPROVAL_BASIS_MISMATCH"]);
});

test("гейт разрешает регрессию и публикацию только с полными основаниями", async () => {
  const regression = baseState({ lifecycle: "PRODUCT_VERDICT_READY", product_testing: { verdict: "FAIL" }, release_regression: { targetScope: ["fix"] } });
  expect(gatePhase("release-regression", regression)).toMatchObject({ outcome: "RUN", nextLifecycle: "REGRESSION_RESULT_READY" });
  const publication = baseState({ lifecycle: "PUBLICATION_APPROVED", publication: { userReviewed: true, approval: { status: "APPROVED" } } });
  expect(gatePhase("publication-review", publication)).toMatchObject({ outcome: "RUN", nextLifecycle: "PUBLISHED_AND_READ_BACK" });
});

function canonicalState(overrides: Record<string, unknown> = {}) {
  return {
    schemaVersion: 3,
    contract: "slider-diagram-task-state-v3",
    taskId: "29206",
    lifecycle: "TEST_BASIS_APPROVED",
    contextReview: { contextBasisId: "basis-a" as string | null, approval: { status: "APPROVED" as string, basisId: "basis-a" as string | null } },
    productTesting: { verdict: null },
    releaseRegression: { targetScope: ["scope"] },
    publication: { userReviewed: false, approval: { status: "NONE" } },
    ...overrides,
  };
}

test("canonical camelCase state (control-plane v3) проходит gate", () => {
  expect(gatePhase("context-review", canonicalState({ lifecycle: "CONTEXT_REVIEW" })).outcome).toBe("RUN");
  expect(gatePhase("product-testing", canonicalState())).toMatchObject({ outcome: "RUN", nextLifecycle: "PRODUCT_VERDICT_READY" });
});

test("canonical state: NONE/stale/null basis отказываются", () => {
  const none = canonicalState();
  none.contextReview.approval = { status: "NONE", basisId: null };
  expect(gatePhase("product-testing", none).reasons).toContain("TEST_BASIS_NOT_APPROVED");

  const stale = canonicalState();
  stale.contextReview.approval = { status: "APPROVED", basisId: "old" };
  expect(gatePhase("product-testing", stale).reasons).toContain("TEST_BASIS_STALE");

  const nullBasis = canonicalState();
  nullBasis.contextReview.contextBasisId = null;
  expect(gatePhase("product-testing", nullBasis).reasons).toContain("TEST_BASIS_APPROVAL_BASIS_MISMATCH");
});

test("конфликтующие legacy/canonical aliases отклоняются fail-closed", () => {
  const schemaConflict = { ...canonicalState({ lifecycle: "CONTEXT_REVIEW" }), schema_version: 2 };
  expect(gatePhase("context-review", schemaConflict).reasons).toContain("STATE_ALIAS_CONFLICT_SCHEMA_VERSION");

  const sectionConflict = { ...canonicalState(), context_review: { contextBasisId: "other", approval: { status: "APPROVED", basisId: "other" } } };
  expect(gatePhase("product-testing", sectionConflict).reasons.some(reason => reason.startsWith("STATE_ALIAS_CONFLICT"))).toBe(true);

  const equalAliases = { ...canonicalState(), schema_version: 3 };
  expect(gatePhase("product-testing", equalAliases).outcome).toBe("RUN");
});

test("CLI принимает canonical JSON и сохраняет legacy", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "qa-task-phase-canonical-"));
  try {
    const canonicalPath = path.join(dir, "canonical.json");
    await writeFile(canonicalPath, JSON.stringify(canonicalState()));
    const allowed = await runSubprocess(process.execPath, ["--import", "tsx", "scripts/qa/task-phase.ts", "product-testing", "--state", canonicalPath], { timeoutMs: 15_000 });
    expect(allowed.code, allowed.stderr).toBe(0);
    expect(JSON.parse(allowed.stdout).status).toBe("PHASE_ALLOWED");

    const legacyPath = path.join(dir, "legacy.json");
    const legacy = baseState({ lifecycle: "TEST_BASIS_APPROVED" });
    legacy.context_review.approval = { status: "APPROVED", basisId: "basis-a" };
    await writeFile(legacyPath, JSON.stringify(legacy));
    const legacyRun = await runSubprocess(process.execPath, ["--import", "tsx", "scripts/qa/task-phase.ts", "product-testing", "--state", legacyPath], { timeoutMs: 15_000 });
    expect(legacyRun.code, legacyRun.stderr).toBe(0);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("пустые basis отклоняются: обе null, обе undefined, пустые строки, legacy", () => {
  const pairs: Array<[string | null | undefined, string | null | undefined]> = [
    [null, null],
    [undefined, undefined],
    ["", ""],
    ["basis-a", null],
    [null, "basis-a"],
  ];
  for (const [contextBasis, approvalBasis] of pairs) {
    const canonical = canonicalState();
    canonical.contextReview.contextBasisId = contextBasis as string | null;
    canonical.contextReview.approval = { status: "APPROVED", basisId: approvalBasis as string | null };
    const canonicalDecision = gatePhase("product-testing", canonical);
    expect(canonicalDecision.outcome, `canonical ${String(contextBasis)}/${String(approvalBasis)}`).toBe("REFUSED");
    expect(canonicalDecision.reasons).toContain("TEST_BASIS_APPROVAL_BASIS_MISMATCH");

    const legacy = baseState({ lifecycle: "TEST_BASIS_APPROVED" });
    legacy.context_review.contextBasisId = contextBasis as string;
    legacy.context_review.approval = { status: "APPROVED", basisId: approvalBasis as string };
    expect(gatePhase("product-testing", legacy).outcome, `legacy ${String(contextBasis)}/${String(approvalBasis)}`).toBe("REFUSED");
  }
});

test("CLI status показывает canonical taskId", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "qa-task-phase-status-canonical-"));
  try {
    const statePath = path.join(dir, "canonical.json");
    await writeFile(statePath, JSON.stringify(canonicalState({ lifecycle: "CONTEXT_REVIEW" })));
    const result = await runSubprocess(process.execPath, ["--import", "tsx", "scripts/qa/task-phase.ts", "status", "--state", statePath], { timeoutMs: 15_000 });
    expect(result.code, result.stderr).toBe(0);
    expect(JSON.parse(result.stdout).taskId).toBe("29206");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
