import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { expect, test } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';

const recoveryArchive = process.env.SLIDER_DIAGNOSTIC_SAVE_RECOVERY_ZIP;
const deniedMessage = 'Не удалось сохранить архив. Нет прав на запись в выбранное место.';

test('SD-29150-03: отказ записи объяснён, повтор сохраняет выбранную категорию', async () => {
  test.skip(!recoveryArchive, 'Нужны артефакты собственного прогона SD-29150-03');
  const evidence = dirname(recoveryArchive!);
  const saveLog = await readFile(join(evidence, 'save.log'), 'utf8');
  const recoveryLog = await readFile(join(evidence, 'recovery-save.log'), 'utf8');
  const status = JSON.parse(await readFile(join(evidence, 'status-during-denied.json'), 'utf8'));

  expect(saveLog).toMatch(/^OS_CONFIRMED_EACCES\r?$/m);
  const deniedPid = /^NO_ARCHIVE pid=([1-9]\d*) /m.exec(saveLog)?.[1];
  expect(deniedPid).toBeDefined();
  expect(status).toContain(deniedMessage);
  const savedPid = /^OWNED_SAVE pid=(\d+) window=[1-9]\d*\r?$/m.exec(recoveryLog)?.[1]
    ?? /^SAVE_WINDOW=[1-9]\d* PID=(\d+) TITLE=(?:Сохранить как|Save As)\r?$/m.exec(recoveryLog)?.[1];
  expect(savedPid, 'Повтор должен принадлежать тому же процессу Р-7').toBe(deniedPid);

  const entries = unzipSync(await readFile(recoveryArchive!));
  expect(Object.keys(entries)).toEqual(['versions.json']);
  const versions = entries['versions.json'];
  if (!versions) throw Error('В ZIP отсутствует versions.json');
  expect(JSON.parse(strFromU8(versions))).toMatchObject({
    linux: { version: expect.any(String) },
    server: expect.any(String),
  });
});
