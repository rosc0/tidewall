import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera } from 'three';
import cardData from '../src/data/cards.json' with { type: 'json' };
import config from '../src/data/config.json' with { type: 'json' };
import level from '../src/data/level.json' with { type: 'json' };
import { describe, forecast, forecastText, previewText, report, whyNotCard, whyNotTile } from '../src/rules/explain.ts';
import { canPlay, createGame, reduce } from '../src/rules/game.ts';
import type { Cards, GameState, Level } from '../src/rules/types.ts';
import { fitCamera, framePoints, project, seaLevel, topOf } from '../src/scene/layout.ts';
import { Tweens } from '../src/scene/tweens.ts';
import { placePopup } from '../src/ui/Popup.tsx';
import { nextTip, tips } from '../src/ui/tips.ts';

const game = (over: Partial<GameState> = {}): GameState => ({ ...createGame(config, cardData as Cards, level as Level, 2), ...over });
const end = (s: GameState) => reduce(s, { type: 'endTurn' });

test('every refused tile gets a reason, and every allowed one does not', () => {
  const s = game({ hand: Object.keys(cardData), wood: 9, stone: 9 });
  for (const turn of [0, 4]) for (let i = 0; i < s.hand.length; i++) {
    const now = { ...s, turn };
    s.heights.forEach((row, y) => row.forEach((_, x) => {
      assert.equal(whyNotTile(now, i, { x, y }) === null, canPlay(now, i, { x, y }), `${s.hand[i]} at ${x},${y}`);
    }));
  }
});

test('an unaffordable card says what is missing', () => {
  assert.match(whyNotCard(game({ wood: 2 }), 'arrowTower')!, /1 more wood/);
  assert.match(whyNotCard(game({ energy: 0 }), 'fell')!, /energy/);
  assert.equal(whyNotCard(game({ wood: 3 }), 'arrowTower'), null);
});

test('describes units, ground and floods', () => {
  const s = game();
  assert.match(describe(s, { x: 3, y: 0 }).title, /Raider, 2 health/);
  assert.match(describe(s, { x: 3, y: 0 }).text, /arrow/);
  assert.match(describe({ ...s, turn: 2 }, { x: 2, y: 0 }).text, /Floods in 2 turns/);
  assert.match(describe({ ...s, turn: 3 }, { x: 2, y: 0 }).text, /when you end this turn/);
  assert.match(describe(s, s.lighthouse).text, /3 more hits/);
});

test('reports shots and drownings from the turn just played', () => {
  let s = game({ towers: [{ x: 3, y: 1, hp: 2 }], raiders: [{ id: 1, x: 3, y: 0, hp: 1, kind: 'raider' }] });
  assert.match(report(s, end(s))!, /stopped 1 raider\./);
  s = game({ turn: 3, raiders: [{ id: 1, x: 1, y: 1, hp: 9, kind: 'raider' }] });
  assert.match(report(s, end(s))!, /tide drowned 1 raider\./);
});

test('tips come one at a time and follow what the player is doing', () => {
  const c = { game: game(), selected: null, previewing: false };
  const seen = new Set<string>();
  assert.equal(nextTip(c, seen)!.id, 'raider');
  seen.add('raider');
  assert.equal(nextTip(c, seen)!.id, 'tide');
  seen.add('tide');
  assert.equal(nextTip(c, seen)!.id, 'fell');
  const fell = c.game.hand.indexOf('fell');
  assert.equal(nextTip({ ...c, selected: fell }, seen)!.id, 'place');
  assert.equal(nextTip({ ...c, selected: fell, previewing: true }, seen)!.id, 'confirm');
  assert.equal(nextTip({ ...c, game: game({ energy: 0 }) }, seen)!.id, 'end');
  assert.equal(nextTip(c, new Set(tips.map((t) => t.id))), null);
  assert.equal(nextTip({ ...c, game: game({ status: 'lost' }) }, new Set()), null);
});

test('pop-ups stay on screen and off their target', () => {
  const rect = (left: number, top: number, width: number, height: number) => ({ left, top, width, height, right: left + width, bottom: top + height }) as DOMRect;
  for (const [w, h] of [[390, 664], [1280, 800]]) for (const [x, y] of [[0, 0], [w - 60, 40], [w / 2, h / 2], [0, h - 100], [w - 60, h - 100]]) {
    const target = rect(x, y, 50, 40);
    const p = placePopup(target, 290, 150, w, h);
    assert.ok(p.left >= 0 && p.top >= 0 && p.left + 290 <= w && p.top + 150 <= h, `off screen at ${x},${y}`);
    const apart = p.left + 290 <= target.left || p.left >= target.right || p.top + 150 <= target.top || p.top >= target.bottom;
    assert.ok(apart, `covers its target at ${x},${y}`);
  }
});

test('the sea covers exactly the ground the rules flood', () => {
  for (let water = 0; water <= 3; water++) for (let h = 0; h <= 3; h++) {
    assert.equal(topOf(h) < seaLevel(water), h < water);
  }
});

test('the whole board fits in the free space on any screen', () => {
  const camera = new PerspectiveCamera(24, 1, 1, 260);
  const points = framePoints(7, 9);
  for (const [w, h, safe] of [
    [390, 664, { x: 6, y: 90, width: 378, height: 360 }],
    [1280, 800, { x: 250, y: 14, width: 720, height: 772 }],
    [740, 360, { x: 170, y: 14, width: 340, height: 332 }],
  ] as const) {
    fitCamera(camera, points, w, h, safe);
    for (const p of points.map((v) => project(camera, v, w, h))) {
      assert.ok(p.x >= safe.x - 2 && p.x <= safe.x + safe.width + 2, `x ${p.x} on ${w}`);
      assert.ok(p.y >= safe.y - 2 && p.y <= safe.y + safe.height + 2, `y ${p.y} on ${w}`);
    }
  }
});

test('finishing animations early lands on their end state, in order', () => {
  const tweens = new Tweens();
  let x = 0;
  const order: string[] = [];
  tweens.add(1, 1, (t) => { x = t; }, () => order.push('late'));
  tweens.add(0, 0.5, () => {}, () => order.push('early'));
  tweens.tick(0.1);
  tweens.finish();
  assert.equal(x, 1);
  assert.deepEqual(order, ['early', 'late']);
  assert.equal(tweens.busy, false);
});

test('the forecast matches what then happens, all the way through a game', () => {
  let s = game({ towers: [{ x: 2, y: 4, hp: 2 }, { x: 1, y: 4, hp: 2 }] });
  while (s.status === 'playing') {
    const o = forecast(s);
    const next = end(s);
    const gone = s.raiders.filter((r) => !next.raiders.some((n) => n.id === r.id)).length;
    assert.equal(o.shot.length + o.drowned.length, gone);
    assert.equal(o.flooded.length + o.broken.length, s.towers.length - next.towers.length);
    assert.equal(o.hits, s.hp - next.hp);
    assert.equal(forecastText(s) === null, report(s, next) === null);
    s = next;
  }
});

test('dredging under a raider’s path is forecast to drown it', () => {
  const s = game({ turn: 1, hand: ['dredge'], raiders: [{ id: 1, x: 1, y: 3, hp: 5, kind: 'raider' }] });
  s.heights[4][1] = 1;
  assert.deepEqual(forecast(s).drowned, []);
  assert.match(previewText(s, 0, { x: 1, y: 4 }), /Becomes wet sand\. Floods when you end this turn/);
  const dug = reduce(s, { type: 'play', card: 0, at: { x: 1, y: 4 } });
  assert.deepEqual(forecast(dug).drowned, [1]);
  assert.match(forecastText(dug)!, /1 raider drowns/);
});

test('a tower preview gives its range and damage', () => {
  const s = game({ hand: ['arrowTower'], wood: 3 });
  assert.match(previewText(s, 0, { x: 1, y: 3 }), /Range 2, 1 damage\. /);
});
