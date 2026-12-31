import { mkdtemp, mkdir, readFile, writeFile, rm, symlink } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { readCodemapSource, hasCodemapImport } from "../../scripts/generate-codemap.js";

test("import evidence не зависит от кавычек и отвергает строку, комментарий и другой target", () => {
  for (const quote of ["'", '"']) expect(hasCodemapImport(`import { open } from ${quote}./support.js${quote};`, "./support.js")).toBe(true);
  for (const source of ["// import { open } from './support.js';", "const example=\"from './support.js'\";", "import { open } from './other.js';"]) expect(hasCodemapImport(source, "./support.js")).toBe(false);
});

test("codemap содержит boundary payload identity, CLI caller и безопасный file reader", async () => {
  const model = JSON.parse(await readFile(path.join(process.cwd(), "docs/codemap/codemap.json"), "utf8")) as {
    nodes: Array<{ id: string; path: string }>;
    edges: Array<{ from: string; to: string; evidence: Array<{ path: string; symbol: string }> }>;
  };
  expect(model.nodes).toContainEqual(expect.objectContaining({
    id: "payload-source-binding",
    path: "src/payload/payload-source-binding.ts"
  }));
  expect(model.edges).toContainEqual(expect.objectContaining({
    from: "runner-scripts",
    to: "payload-source-binding",
    evidence: expect.arrayContaining([expect.objectContaining({ path: "scripts/capture-payload-identity.ts" })])
  }));
  expect(model.edges).toContainEqual(expect.objectContaining({
    from: "payload-source-binding",
    to: "r7-macos-runtime",
    evidence: expect.arrayContaining([expect.objectContaining({ symbol: "readMacEvidenceFile" })])
  }));
});

async function fixture(action: (root: string) => Promise<void>) {
  const root = await mkdtemp(path.join(os.tmpdir(), "codemap-migration-"));
  try { await mkdir(path.join(root, "configs")); await action(root); }
  finally { await rm(root, { recursive: true, force: true }); }
}
async function put(root: string, file: string, body: string) {
  await mkdir(path.dirname(path.join(root, file)), { recursive: true });
  await writeFile(path.join(root, file), body);
}
test("пустая migration map сохраняет настоящее тело без нормализации", async () => {
  await fixture(async root => {
    await put(root, "configs/test-migration-map.json", JSON.stringify({ version: 1, moves: [] }));
    const body = "import { helper } from '../../src/helper.js';\nhelper();\n";
    await put(root, "tests/unit/example.spec.ts", body);
    expect(await readCodemapSource("tests/unit/example.spec.ts", root)).toBe(body);
  });
});
test("alias корня не меняет import evidence обычного и перенесённого сценария", async () => {
  await fixture(async root => {
    await put(root, "configs/test-migration-map.json", JSON.stringify({ version: 1, moves: [
      { legacyFile: "tests/unit/moved.spec.ts", physicalFile: "framework-tests/unit/nested/moved.spec.ts" }
    ] }));
    const body = "import { helper } from '../../src/helper.js';\nhelper();\n";
    await put(root, "tests/unit/plain.spec.ts", body);
    await put(root, "framework-tests/unit/nested/moved.spec.ts", body.replace("../../src/", "../../../src/"));
    const alias = path.join(root, "alias");
    await symlink(root, alias, process.platform === "win32" ? "junction" : "dir");
    for (const logicalRoot of [root, alias]) {
      expect(await readCodemapSource("tests/unit/plain.spec.ts", logicalRoot)).toBe(body);
      expect(await readCodemapSource("tests/unit/moved.spec.ts", logicalRoot)).toBe(body);
    }
  });
});
test("compat wrapper не является evidence: читается перенесённое тело и реальные import targets", async () => {
  await fixture(async root => {
    const moves = [
      { legacyFile: "tests/unit/example.spec.ts", physicalFile: "framework-tests/unit/nested/example.spec.ts" },
      { legacyFile: "tests/helpers/other.ts", physicalFile: "shared-tests/support/other.ts" }
    ];
    await put(root, "configs/test-migration-map.json", JSON.stringify({ version: 1, moves }));
    await put(root, "tests/unit/example.spec.ts", "// TEST_MIGRATION_COMPAT_ENTRY\nimport '../../framework-tests/unit/nested/example.spec.js'; // wrapperOnly\n");
    await put(root, "framework-tests/unit/nested/example.spec.ts", [
      "import { helper } from '../../../src/helper.js';",
      "export { other } from '../../../shared-tests/support/other.js';",
      "const lazy = import('../../../src/lazy.js');",
      "const literal = '../../../src/not-an-import.js';",
      "helper(); // actualEvidence"
    ].join("\n"));
    const body = await readCodemapSource("tests/unit/example.spec.ts", root);
    expect(body).toContain("from '../../src/helper.js'");
    expect(body).toContain("from '../helpers/other.js'");
    expect(body).toContain("import('../../src/lazy.js')");
    expect(body).toContain("const literal = '../../../src/not-an-import.js'");
    expect(body).toContain("helper(); // actualEvidence");
    expect(body).not.toContain("wrapperOnly");
    await put(root, "framework-tests/unit/nested/example.spec.ts", "// actualEvidence удалено\n");
    expect(await readCodemapSource("tests/unit/example.spec.ts", root)).not.toContain("helper();");
  });
});
test("подмена dependency сохраняет неверный target, не проходит прежнее import evidence", async () => {
  await fixture(async root => {
    await put(root, "configs/test-migration-map.json", JSON.stringify({ version: 1, moves: [{ legacyFile: "tests/unit/example.spec.ts", physicalFile: "framework-tests/unit/example.spec.ts" }] }));
    await put(root, "framework-tests/unit/example.spec.ts", "import { helper } from '../../wrong/helper.js'; helper();");
    const body = await readCodemapSource("tests/unit/example.spec.ts", root);
    expect(body).toContain("../../wrong/helper.js");
    expect(body).not.toContain("../../src/helper.js");
  });
});
test("compat entry без mapping отвергается вместо проверки wrapper текста", async () => {
  await fixture(async root => {
    await put(root, "configs/test-migration-map.json", JSON.stringify({ version: 1, moves: [] }));
    await put(root, "tests/unit/example.spec.ts", "// TEST_MIGRATION_COMPAT_ENTRY\n// actualEvidence");
    await expect(readCodemapSource("tests/unit/example.spec.ts", root)).rejects.toThrow("COMPAT_MAPPING_MISSING");
  });
});

async function mixedFixture(root: string) {
  const legacy = "tests/unit/mixed.spec.ts";
  const parts = [
    { role: "primary", file: "framework-tests/unit/shared/unit/mixed.spec.ts", dependency: "../../../../src/primary.js" },
    { role: "additional", file: "framework-tests/static-contract/shared/unit/mixed.spec.ts", dependency: "../../../../src/additional.js" },
    { role: "support", file: "shared-tests/shared/unit/mixed.support.ts", dependency: "../../../src/support.js" }
  ];
  await put(root, "configs/test-migration-map.json", JSON.stringify({ version: 1, moves: [{
    legacyFile: legacy, physicalFile: parts[0]!.file, additionalFiles: parts.slice(1).map(part => part.file)
  }] }));
  await put(root, legacy, "// TEST_MIGRATION_COMPAT_ENTRY\n// wrapperEvidence();\n");
  await Promise.all(parts.map(part => put(root, part.file,
    `import { ${part.role}Dependency } from '${part.dependency}';\n${part.role}Dependency();\n${part.role}Evidence();\n`)));
  return { legacy, parts };
}

test("mixed codemap включает primary, additional и support evidence с настоящими import targets", async () => {
  await fixture(async root => {
    const { legacy, parts } = await mixedFixture(root);
    const body = await readCodemapSource(legacy, root);
    for (const part of parts) {
      expect(body).toContain(`from '../../src/${part.role}.js'`);
      expect(body).toContain(`${part.role}Dependency();`);
      expect(body.match(new RegExp(`${part.role}Evidence\\(\\);`, "g"))).toHaveLength(1);
    }
    expect(body.indexOf("primaryEvidence();")).toBeLessThan(body.indexOf("additionalEvidence();"));
    expect(body.indexOf("additionalEvidence();")).toBeLessThan(body.indexOf("supportEvidence();"));
    expect(body).not.toContain("wrapperEvidence");
  });
});

for (const role of ["primary", "additional", "support"]) {
  test(`mixed codemap: отсутствующий ${role} блокирует неполное evidence`, async () => {
    await fixture(async root => {
      const { legacy, parts } = await mixedFixture(root);
      await rm(path.join(root, parts.find(part => part.role === role)!.file));
      await expect(readCodemapSource(legacy, root)).rejects.toMatchObject({ code: "ENOENT" });
    });
  });
  test(`mixed codemap: wrapper вместо ${role} не становится source evidence`, async () => {
    await fixture(async root => {
      const { legacy, parts } = await mixedFixture(root);
      await put(root, parts.find(part => part.role === role)!.file,
        `// TEST_MIGRATION_COMPAT_ENTRY\n// ${role}Evidence();\nimport './unverified.js';\n`);
      await expect(readCodemapSource(legacy, root)).rejects.toThrow("COMPAT");
    });
  });
}

test("mixed codemap перечитывает заменённую часть без прежнего evidence и не маскирует wrong dependency", async () => {
  await fixture(async root => {
    const { legacy, parts } = await mixedFixture(root);
    expect(await readCodemapSource(legacy, root)).toContain("supportEvidence();");
    for (const part of parts) {
      const dependency = part.dependency.replace(`/src/${part.role}.js`, `/wrong/${part.role}.js`);
      await put(root, part.file, `import { changed } from '${dependency}'; changed();\n`);
      const body = await readCodemapSource(legacy, root);
      expect(body).not.toContain(`${part.role}Evidence();`);
      expect(body).not.toContain(`from '../../src/${part.role}.js'`);
      expect(body).toContain(`from '../../wrong/${part.role}.js'`);
    }
  });
});
