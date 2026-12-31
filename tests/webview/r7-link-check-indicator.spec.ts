import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';

const revision = '56d58a94f3eeb471d7e2b1c78ab58bb9f0f010c9';
const core = process.env.SLIDER_CORE_ROOT ?? path.resolve('../slider-charts-core');
const channel = process.env.SLIDER_TEST_CHROMIUM_CHANNEL;

test.use({ channel });

function readSource(file: string): string {
  return execFileSync('git', ['-C', core, 'show', `${revision}:${file}`], { encoding: 'utf8' });
}

test('SD-29206-04: CSS индикатора скрыт до 300 мс и видим с 300 мс', async ({ page }) => {
  const sourceAvailable = existsSync(core)
    && spawnSync('git', ['-C', core, 'cat-file', '-e', `${revision}^{commit}`], { stdio: 'ignore' }).status === 0;
  test.skip(!process.env.SLIDER_CORE_ROOT && !sourceAvailable, 'Нужна локальная копия core с Git SHA задачи 29206');
  expect(sourceAvailable, 'Git SHA задачи должен быть доступен в явно заданном source root').toBe(true);
  const entry = readSource('src/index.ts');
  const check = entry.indexOf('await getUnavailableDataLinks(chartData)');
  const indicator = entry.lastIndexOf('new LoadingScreen(', check);
  const destroy = entry.indexOf('loadingSecreen?.$destroy()', check);
  const dialog = entry.indexOf('await confirmRemoveUnavailableDataLinks(', destroy);
  expect(indicator).toBeGreaterThanOrEqual(0);
  expect(destroy).toBeGreaterThan(check);
  expect(dialog).toBeGreaterThan(destroy);
  const delay = Number(entry.slice(indicator, check).match(/appearanceDelay:\s*(\d+)/)?.[1]);
  expect(delay).toBe(300);

  const blankScreen = readSource('src/views/svelte/BlankScreen.svelte');
  const css = blankScreen.match(/<style>([\s\S]*?)<\/style>/)?.[1];
  expect(css, 'CSS из точного Git SHA').toBeTruthy();
  await page.setContent(`<style>${css}</style><div class="wrapper delayed" style="--appearance-delay:${delay}ms">Проверка привязок</div>`);

  const opacity = await page.locator('.wrapper').evaluate(async element => {
    const animations = element.getAnimations();
    if (animations.length !== 1) throw new Error('Ожидалась одна анимация CSS');
    const [animation] = animations;
    animation!.pause();
    await animation!.ready;
    return [0, 299, 300, 301].map(milliseconds => {
      animation!.currentTime = milliseconds;
      return getComputedStyle(element).opacity;
    });
  });
  expect(opacity).toEqual(['0', '0', '1', '1']);
});
