import { test } from "node:test";
import assert from "node:assert/strict";
import { lstat, readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const git = promisify(execFile);
const entries = JSON.parse(await readFile("data/catalog.json", "utf8"));
test('21196: по параметрам доступны все 42 ступени четырёх профилей',async()=>{
  const groups=JSON.parse(await readFile('configs/scenario-sources.json','utf8'));
  const ids=groups.find(g=>g.ids.includes('FB-21196-02')).dataIds;
  const entry=entries.find(e=>e.id==='load-profiles-json');
  assert.ok(entry && ids.includes(entry.id) && ids.includes('load-profiles-py'),'Нет профилей нагрузки');
  const plan=JSON.parse(await readFile(entry.path,'utf8'));
  const series=JSON.parse(await readFile('data/load/series.json','utf8'));
  assert.deepEqual(plan.steps,series.map(([rows,names])=>[rows,names]));
  assert.deepEqual(plan.images,[500,10500,15500,20500,25500,30500,35500,40500,51000]);
  assert.equal(plan.steps.length*3+plan.images.length,42);
  assert.deepEqual([plan.raw,plan.external,plan.seed,plan.bytes],[17,5,21196,960]);
});

test("FB-21196-04: 52 вставки и одна контрольная, обе пары 777 → 202", async () => {
  const entry = entries.find(item => item.id === "regression-28670-bulk-links-json");
  assert.ok(entry, "Нет входов для массового обновления");
  const input = JSON.parse(await readFile(entry.path, "utf8"));
  const series = JSON.parse(await readFile("data/load/series.json", "utf8"));
  assert.deepEqual(input.books, [
    { rows: 500, names: 0, slides: 52 },
    { rows: 10500, names: 1000, slides: 1 }
  ]);
  for (const book of input.books)
    assert.ok(series.some(([rows,names]) => rows === book.rows && names === book.names));
  assert.deepEqual([input.sheet,input.range,input.cell,input.before,input.after], ["Lines","A1:J10","B2",777,202]);
  const groups = JSON.parse(await readFile("configs/scenario-sources.json", "utf8"));
  assert.ok(groups.find(group => group.ids.includes("FB-21196-04")).dataIds.includes(entry.id));
  for (const id of groups.flatMap(group => group.dataIds)) assert.ok(entries.some(item => item.id === id), id);
});

function checkCatalog(rows, files) {
  for (const field of ["id", "path", "sha256"]) {
    const seen = new Set();
    for (const row of rows) {
      const key = row[field].normalize().toLowerCase();
      assert.ok(!seen.has(key), `Повтор ${field}: ${row.path}`);
      seen.add(key);
    }
  }
  assert.deepEqual(rows.map(row => row.path).sort(), files.toSorted());
}

test("Все входы в Git учтены один раз, хэши и ссылки актуальны", async () => {
  const { stdout } = await git("git", ["ls-files", "-z", "data", "tests/fixtures", "fixtures", "test-data",
    "*.xlsx", "*.pptx", "*.xlsm", "*.pptm", "*.ods", "*.odp", "*.csv"]);
  const paths = stdout.split("\0").filter(Boolean);
  const files = paths.filter(p => p !== "data/catalog.json" && !p.endsWith(".md")
    && !p.startsWith("fixtures/licenses/") && !(p.startsWith("tests/fixtures/") && p.endsWith(".ts")));
  const extra = await git("git", ["ls-files", "--others", "--exclude-standard", "data"]);
  assert.equal(extra.stdout, "", "Добавьте новые входы в Git");
  checkCatalog(entries, files);
  for (const row of entries) {
    assert.match(row.path, /^data\//);
    for (const field of ["id", "scope", "purpose", "source", "reference"]) {
      assert.match(row[field], /\S/, `${row.path}: ${field}`);
    }
    assert.ok((await lstat(row.path)).isFile(), row.path);
    assert.equal(createHash("sha256").update(await readFile(row.path)).digest("hex"), row.sha256, row.path);
  }
  const refs = new Set(entries.map(row => row.reference));
  const recipe = JSON.parse(await readFile("data/regression/28670/closed-pivot.json", "utf8"));
  refs.add(recipe.report);
  for (const item of recipe.cases) assert.ok(files.includes(item.input), item.input);
  const tracked = await git("git", ["ls-files", "-z", "--", ...refs]);
  assert.deepEqual(new Set(tracked.stdout.split("\0").filter(Boolean)), refs);
  for (const ref of refs) assert.ok((await lstat(ref)).isFile(), ref);
});

test("Сценарии используют актуальные пути к общим входам", async t => {
  const pattern = String.raw`(tests/fixtures/(xlsx|pptx|fonts|migration)|fixtures/(28670-29052|conditional-formatting|slider-diagram-29190)|test-data/contracts)/`;
  await assert.rejects(git("git", ["grep", "-lE", pattern, "--", "*.ts", "*.js", "*.mjs", ":!scripts/data.test.mjs"]),
    { code: 1 });
  const guide = await readFile("data/README.md", "utf8");
  for (const [, path] of guide.matchAll(/^\| `((?:28554|conversion)\/[^`]+)`/gm)) {
    if (!entries.some(row => row.path === `data/regression/${path}`)) t.diagnostic(`NOT_RUN: нет оригинала ${path}`);
  }
});

test("Дубли и неполная опись отклоняются", () => {
  const [a, b] = entries;
  for (const field of ["id", "path", "sha256"]) {
    assert.throws(() => checkCatalog([a, { ...b, [field]: a[field] }], [a.path, b.path]), /Повтор/);
  }
  assert.throws(() => checkCatalog([a], [a.path, b.path]), assert.AssertionError);
});

test("Эталон сводных доступен в Git вместе с каталогом", async () => {
  const book = entries.find(item => item.path === "data/pivot-tables/excel/03_percent.xlsx");
  assert.match(book.sha256, /^[a-f0-9]{64}$/);
  assert.ok((await readFile(book.path)).length > 0);
});
