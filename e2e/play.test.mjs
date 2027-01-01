import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const url = `${pathToFileURL(resolve('dist/index.html')).href}?seed=2`;
const sizes = { phone: { width: 390, height: 664 }, desktop: { width: 1280, height: 800 }, sideways: { width: 740, height: 360 } };
const software = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];

async function open(t, viewport, { touch = false, args = software } = {}) {
  const browser = await chromium.launch({ args });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport, hasTouch: touch });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.setDefaultTimeout(20000);
  await page.goto(url);
  return { page, errors, press: (l) => (touch ? l.tap() : l.click()) };
}

/** Waits for the turn's animation to finish. */
const settle = (page) => page.waitForFunction(() => !document.querySelector('main.busy'));
const energy = (page) => page.getByTestId('energy').getAttribute('aria-label');

async function playTurn(page, press) {
  await press(page.getByRole('button', { name: 'Play without tips' }));
  const card = page.locator('[data-card="dredge"]');
  const tile = page.getByTestId('tile-1-4');
  assert.equal(await page.locator('[data-card]').count(), 5);
  await press(card);
  await press(tile);
  assert.equal(await energy(page), '3 of 3 energy', 'first tap only previews');
  await press(tile);
  assert.equal(await energy(page), '2 of 3 energy');
  assert.equal(await tile.getAttribute('data-height'), '1');
  await settle(page);
  await press(page.getByRole('button', { name: 'End turn' }));
  await settle(page);
  assert.equal(await page.getByTestId('turn').textContent(), 'Turn 2');
  assert.equal(await page.locator('[data-card]').count(), 5);
}

for (const [name, viewport] of Object.entries(sizes)) {
  test(`plays a turn at ${name} size`, async (t) => {
    const { page, errors, press } = await open(t, viewport, { touch: name !== 'desktop' });
    await playTurn(page, press);
    const hidden = await page.evaluate(() => [...document.querySelectorAll('.tile, .card, .end, header, footer')]
      .filter((e) => { const r = e.getBoundingClientRect(); return r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1; })
      .map((e) => e.dataset.testid ?? e.className));
    assert.deepEqual(hidden, [], 'everything fits on screen');
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
    assert.deepEqual(errors, []);
  });
}

test('tips teach the first turn, then stay away', async (t) => {
  const { page, errors, press } = await open(t, sizes.phone, { touch: true });
  const popup = (title) => page.getByTestId('popup').filter({ hasText: title }).waitFor();
  await press(page.getByRole('button', { name: 'Teach me as I play' }));
  await popup('Raiders show their plans');
  await press(page.getByRole('button', { name: 'Got it' }));
  await popup('Watch the tide');
  await press(page.getByRole('button', { name: 'Got it' }));
  await popup('Get some wood');
  await press(page.locator('[data-card="fell"]').first());
  await popup('Pick a tile');
  await press(page.locator('.tile.valid').first());
  await popup('Check, then play');
  await press(page.locator('.tile.selected'));
  await popup('Build a tower');
  assert.equal((await page.getByTestId('wood').textContent()).trim(), '4');
  await page.reload();
  await settle(page);
  assert.equal(await page.locator('dialog').count(), 0, 'no welcome the second time');
  assert.equal(await page.getByText('Raiders show their plans').count(), 0);
  assert.deepEqual(errors, []);
});

test('taps explain themselves', async (t) => {
  const { page, press } = await open(t, sizes.phone, { touch: true });
  await press(page.getByRole('button', { name: 'Play without tips' }));
  await press(page.locator('[data-card="arrowTower"]').first());
  assert.match(await page.getByRole('status').textContent(), /needs 1 more wood/);
  await press(page.getByTestId('tile-3-0'));
  assert.match(await page.getByTestId('popup').textContent(), /Raider, 2 health/);
});

test('the tide gauge previews the sea without using a turn', async (t) => {
  const { page, press } = await open(t, sizes.phone, { touch: true });
  await press(page.getByRole('button', { name: 'Play without tips' }));
  await press(page.getByRole('button', { name: 'Water in 3 turns' }));
  assert.match(await page.getByRole('status').textContent(), /The sea in 3 turns/);
  await press(page.getByRole('button', { name: 'Water now' }));
  await settle(page);
  assert.equal(await page.getByTestId('turn').textContent(), 'Turn 1');
});

test('works from the keyboard', async (t) => {
  const { page } = await open(t, sizes.desktop);
  await page.getByRole('button', { name: 'Play without tips' }).click();
  await page.keyboard.press('1');
  assert.equal(await page.locator('[aria-pressed="true"]').count(), 1);
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('[aria-pressed="true"]').count(), 0);
  await page.keyboard.press('e');
  await settle(page);
  assert.equal(await page.getByTestId('turn').textContent(), 'Turn 2');
});

test('falls back to a flat board without WebGL', async (t) => {
  const { page, errors, press } = await open(t, sizes.phone, { touch: true, args: ['--disable-3d-apis'] });
  await playTurn(page, press);
  assert.equal(await page.locator('.board.flat').count(), 1);
  assert.deepEqual(errors, []);
});
