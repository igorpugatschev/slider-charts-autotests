import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';

const r7WindowsVersions = {
  windows: { version: expect.stringMatching(/^\d+\.\d+\./) },
  r7Office: expect.stringMatching(/^\d+\.\d+\./),
  chromium: { version: expect.stringMatching(/^\d+\.\d+\./) },
  server: expect.stringMatching(/^\d+\.\d+\./),
};
const r7LinuxVersions = {
  linux: { version: '11' },
  r7Office: expect.stringMatching(/^\d+\.\d+\./),
  chromium: { version: expect.stringMatching(/^\d+(?:\.\d+)*$/) },
  server: expect.stringMatching(/^\d+\.\d+\./),
};

const exportsUnderTest = [
  {
    host: 'PowerPoint',
    archive: process.env.SLIDER_DIAGNOSTIC_POWERPOINT_ZIP,
    versions: {
      officeApplication: 'PowerPoint',
      msOffice: expect.stringMatching(/^\d+\.\d+\./),
      windows: { version: expect.stringMatching(/^\d+\.\d+\./) },
      webView2: expect.stringMatching(/^\d+\.\d+\./),
    },
  },
  {
    host: 'Excel',
    archive: process.env.SLIDER_DIAGNOSTIC_EXCEL_ZIP,
    versions: {
      officeApplication: 'Excel',
      msOffice: expect.stringMatching(/^\d+\.\d+\./),
      windows: { version: expect.stringMatching(/^\d+\.\d+\./) },
      webView2: expect.stringMatching(/^\d+\.\d+\./),
    },
  },
  {
    host: 'Р-7 Linux',
    archive: process.env.SLIDER_DIAGNOSTIC_R7_LINUX_ZIP,
    versions: {
      linux: { version: expect.stringMatching(/\d/) },
      r7Office: expect.stringMatching(/^\d+\.\d+\./),
      chromium: { version: expect.stringMatching(/^\d+\.\d+\./) },
      server: expect.stringMatching(/^\d+\.\d+\./),
    },
  },
  {
    host: 'Р-7 Презентации Windows',
    archive: process.env.SLIDER_DIAGNOSTIC_R7_WINDOWS_ZIP,
    versions: r7WindowsVersions,
  },
  {
    host: 'Р-7 Таблицы Windows',
    archive: process.env.SLIDER_DIAGNOSTIC_R7_WINDOWS_TABLES_ZIP,
    versions: r7WindowsVersions,
  },
  {
    host: 'Р-7 Таблицы Debian',
    archive: process.env.SLIDER_DIAGNOSTIC_R7_DEBIAN_TABLES_ZIP,
    versions: {
      ...r7LinuxVersions,
      linux: { name: 'Debian GNU/Linux', version: '12' },
    },
  },
  {
    host: 'Р-7 Таблицы РЕД ОС',
    archive: process.env.SLIDER_DIAGNOSTIC_R7_REDOS_TABLES_ZIP,
    versions: {
      ...r7LinuxVersions,
      linux: { name: 'RED OS', version: expect.stringMatching(/^8\./) },
    },
  },
  {
    host: 'Р-7 Презентации РЕД ОС',
    archive: process.env.SLIDER_DIAGNOSTIC_R7_REDOS_PRESENTATIONS_ZIP,
    versions: {
      ...r7LinuxVersions,
      linux: { name: 'RED OS', version: expect.stringMatching(/^8\./) },
    },
  },
  {
    host: 'Р-7 Презентации ALT',
    archive: process.env.SLIDER_DIAGNOSTIC_R7_ALT_ZIP,
    versions: r7LinuxVersions,
  },
  {
    host: 'Р-7 Таблицы ALT',
    archive: process.env.SLIDER_DIAGNOSTIC_R7_ALT_TABLES_ZIP,
    versions: r7LinuxVersions,
  },
];

for (const {host, archive, versions} of exportsUnderTest) {
  test(`SD-29150-02: ${host}, в ZIP только выбранные версии программ и ОС`, async () => {
    test.skip(!archive, 'Нужен ZIP собственного прогона с выбранной категорией версий');
    const files = unzipSync(await readFile(archive!));
    expect(Object.keys(files)).toEqual(['versions.json']);
    const versionData = JSON.parse(strFromU8(files['versions.json']!));
    expect(versionData).toMatchObject({
      ...versions,
      addin: expect.stringMatching(/^\d+\.\d+\./),
    });
    if (versionData.chromium && /^\d+$/.test(versionData.chromium.version)) {
      expect(versionData.unavailableFields).toContain('chromium.fullVersion');
    }
  });
}

test('SD-29150-02: смешанный ZIP содержит только версии и характеристики', async () => {
  const archive = process.env.SLIDER_DIAGNOSTIC_VERSIONS_AND_SPECIFICATIONS_ZIP;
  test.skip(!archive, 'Нужен ZIP собственного прогона с двумя выбранными категориями');
  const files = unzipSync(await readFile(archive!));
  expect(Object.keys(files).sort()).toEqual(['specifications.json', 'versions.json']);
  expect(JSON.parse(strFromU8(files['versions.json']!))).toMatchObject({
    addin: expect.stringMatching(/^\d+\.\d+\./),
  });
  expect(Object.keys(JSON.parse(strFromU8(files['specifications.json']!))).length).toBeGreaterThan(0);
});

test('SD-29150-03: после подтверждённой отмены ZIP отсутствует', async () => {
  const resultPath = process.env.SLIDER_DIAGNOSTIC_CANCEL_RECEIPT;
  test.skip(!resultPath, 'Нужна квитанция собственного прогона с отменой сохранения');
  const result = JSON.parse(await readFile(resultPath!, 'utf8')) as {
    stage: string; cleanup: string; artifact: string;
  };
  expect(result).toMatchObject({stage: 'cancelled', cleanup: 'clean'});
  await expect(stat(result.artifact)).rejects.toMatchObject({code: 'ENOENT'});
});

test('SD-29150-02: полный ZIP Р-7 содержит шесть выбранных категорий', async () => {
  const archive = process.env.SLIDER_DIAGNOSTIC_R7_ALL_CATEGORIES_ZIP;
  test.skip(!archive, 'Нужен ZIP собственного прогона Р-7 со всеми категориями и логами');
  const entries = Object.keys(unzipSync(await readFile(archive!))).filter(name => !name.endsWith('/'));
  const day = String.raw`(?:\d{2}-\d{2}-\d{4}|\d{4}-\d{2}-\d{2})`;
  const categories = {
    addin: new RegExp(`^addinLogs/${day}\\.log$`),
    server: new RegExp(`^serverLogs/${day}\\.log$`),
    install: new RegExp(`^installLogs/${day}/[^/]+\\.log$`),
    user: /^user_info\.txt$/,
    versions: /^versions\.json$/,
    specifications: /^specifications\.json$/,
  };
  for (const [category, pattern] of Object.entries(categories)) {
    expect(entries.some(entry => pattern.test(entry)), category).toBe(true);
  }
  expect(entries.every(entry => Object.values(categories).some(pattern => pattern.test(entry)))).toBe(true);
});

test('SD-29150-02 / SD-29150-04: Р-7 Презентации, выбранные категории и исключение файла пользователя', async () => {
  const directory = process.env.SLIDER_DIAGNOSTIC_R7_SELECTION_MATRIX;
  test.skip(!directory, 'Нужны восемь ZIP собственного прогона Р-7');
  const categories = [
    /^addinLogs\/\d{2}-\d{2}-\d{4}\.log$/,
    /^serverLogs\/\d{2}-\d{2}-\d{4}\.log$/,
    /^installLogs\/\d{2}-\d{2}-\d{4}\/[^/]+\.log$/,
    /^user_info\.txt$/,
    /^versions\.json$/,
    /^specifications\.json$/,
  ];
  const selections = [[0], [1], [2], [3], [4], [5], [0, 1, 2, 4, 5], [4, 5]];
  for (const selection of selections) {
    const archive = join(directory!, `selection-${selection.join('-')}.zip`);
    const entries = Object.keys(unzipSync(await readFile(archive)));
    const found = categories.flatMap((pattern, index) => entries.some(entry => pattern.test(entry)) ? [index] : []);
    expect(found, archive).toEqual(selection);
    expect(entries.filter(entry => !categories.some(pattern => pattern.test(entry))), archive).toEqual([]);
  }
});
