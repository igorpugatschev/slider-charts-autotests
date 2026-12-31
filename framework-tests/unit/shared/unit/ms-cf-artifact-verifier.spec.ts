
import { expect,test } from '@playwright/test';
import { owner } from "../../../../shared-tests/shared/unit/ms-cf-artifact-verifier.support.js";
import { assertCfOwnership,isCfInstalledEditorTarget,sameCfLocalPath } from "../../../../src/desktop-office/ms-cf-artifact-verifier.js";
export function register09(){
test('Ownership contract допускает только точный host/PID/start/document/chart/window', () => {
  const actual = { ...owner, unique: true, windowPid: 123 };
  expect(() => assertCfOwnership(owner, actual)).not.toThrow();
  for (const change of [{ pid: 124 }, { startedUtc: '2026-10-20T00:00:01Z' }, { document: 'C:/other.xlsx' }, { chartId: 'other' }, { unique: false }, { windowPid: 124 }, { startedUtc: '2026-10-20T00:00:00' }, { pid: true }]) expect(() => assertCfOwnership(owner, { ...actual, ...change })).toThrow();
});
}

export function register10(){

test('Editor target guard чистый: только exact local file, без подключения GUI', () => {
  expect(isCfInstalledEditorTarget('file:///C:/Own%20Editor/editor.html?host=excel', 'C:/Own Editor/editor.html')).toBe(true);
  for (const url of ['https://example.test/editor.html', 'file://other/C:/Own%20Editor/editor.html', 'file:///C:/other/editor.html', 'badurl', 'file:///C:/%ZZ']) expect(isCfInstalledEditorTarget(url, 'C:/Own Editor/editor.html')).toBe(false);
});
}

export function register11(){

test('Windows path case/slashes нормализуются; POSIX/Mac case сохраняется', () => {
  expect(sameCfLocalPath('C:/Own/Editor.html', 'c:\\own\\editor.html')).toBe(true);
  expect(isCfInstalledEditorTarget('file:///C:/OWN/EDITOR.HTML', 'c:\\own\\editor.html')).toBe(true);
  expect(isCfInstalledEditorTarget('file:///home/qa/editor.html', '/home/qa/editor.html')).toBe(true);
  expect(isCfInstalledEditorTarget('file:///home/qa/editor.html', '/users/own/editor.html')).toBe(false);
  expect(() => assertCfOwnership(owner, { ...owner, document: 'c:\\OWN\\BOOK.XLSX', unique: true, windowPid: 123 })).not.toThrow();
  const mac = { ...owner, document: '/home/qa/book.xlsx' };
  expect(() => assertCfOwnership(mac, { ...mac, document: '/users/own/book.xlsx', unique: true, windowPid: 123 })).toThrow('ownership mismatch');
});
}
