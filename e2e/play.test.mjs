import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const url = pathToFileURL(resolve('dist/index.html')).href;
const sizes = { phone: { width: 390, height: 664 }, desktop: { width: 1280, height: 800 } };

for (const [name, viewport] of Object.entries(sizes)) {
  test(`plays a turn at ${name} size`, async () => {
    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport, hasTouch: name === 'phone' });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(url);
    const tile = page.getByTestId('tile-0-0');
    const tap = () => (name === 'phone' ? tile.tap() : tile.click());

    await tap();
    assert.equal(await tile.getAttribute('data-height'), '2', 'first tap only previews');
    await tap();
    assert.equal(await tile.getAttribute('data-height'), '1');
    await page.getByRole('button', { name: 'End turn' }).click();
    assert.equal(await page.getByTestId('turn').textContent(), 'Turn 2');

    const overflow = await page.evaluate(() => ({
      x: document.documentElement.scrollWidth - innerWidth,
      y: document.documentElement.scrollHeight - innerHeight,
    }));
    assert.ok(overflow.x <= 0 && overflow.y <= 0, `page scrolls: ${JSON.stringify(overflow)}`);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
    assert.deepEqual(errors, []);
    await browser.close();
  });
}
