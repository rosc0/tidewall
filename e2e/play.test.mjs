import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const url = pathToFileURL(resolve('dist/index.html')).href;
const sizes = { phone: { width: 390, height: 664 }, desktop: { width: 1280, height: 800 } };

for (const [name, viewport] of Object.entries(sizes)) {
  test(`plays a turn at ${name} size`, async (t) => {
    const browser = await chromium.launch();
    t.after(() => browser.close());
    const wait = 5000;
    const page = await browser.newPage({ viewport, hasTouch: name === 'phone' });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.setDefaultTimeout(wait);
    await page.goto(`${url}?seed=2`);
    const press = (l) => (name === 'phone' ? l.tap() : l.click());
    const tile = page.getByTestId('tile-0-0');
    const card = page.locator('[data-card="dredge"]');

    assert.equal(await page.locator('[data-card]').count(), 5);
    await press(tile);
    await page.getByText('Height 2. Dry for the next 3 turns.').waitFor();

    await press(card);
    await press(tile);
    await page.getByText('Height 2 → 1. Dry for the next 3 turns.').waitFor();
    assert.equal(await page.getByTestId('energy').textContent(), '⚡ 3', 'first tap only previews');
    await press(tile);
    assert.equal(await page.getByTestId('energy').textContent(), '⚡ 2');
    assert.equal(await page.locator('[data-card]').count(), 4);
    await press(page.getByRole('button', { name: 'End turn' }));
    assert.equal(await page.getByTestId('turn').textContent(), 'Turn 2');
    assert.equal(await page.locator('[data-card]').count(), 5);

    // Water reaches 2 three turns from here, which covers the dredged tile.
    await press(page.getByTestId('tide-3'));
    assert.match(await tile.getAttribute('class'), /flooded/, 'peeking shows the later tide');
    await press(page.getByTestId('tide-0'));
    assert.doesNotMatch(await tile.getAttribute('class'), /flooded/);
    await press(tile);
    await page.getByText('Height 1. Floods in 3 turns.').waitFor();

    const overflow = await page.evaluate(() => ({
      x: document.documentElement.scrollWidth - innerWidth,
      y: document.documentElement.scrollHeight - innerHeight,
    }));
    assert.ok(overflow.x <= 0 && overflow.y <= 0, `page scrolls: ${JSON.stringify(overflow)}`);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
    assert.deepEqual(errors, []);
  });
}
