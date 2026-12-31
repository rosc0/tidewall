import { test } from 'node:test';
import assert from 'node:assert/strict';
import cardData from '../src/data/cards.json' with { type: 'json' };
import config from '../src/data/config.json' with { type: 'json' };
import level from '../src/data/level.json' with { type: 'json' };
import { canPlay, createGame, floodsIn, intents, isFlooded, reduce, walksToLighthouse, waterAt } from '../src/rules/game.ts';
import { validate } from '../src/rules/validate.ts';
import type { Cards, Config, GameState, Level, Point } from '../src/rules/types.ts';

const cards = cardData as Cards;
const cfg: Config = { ...config, lighthouseHp: 2, tide: [0] };
const flat = (spawns: Level['spawns'] = [{ turn: 99, x: 1 }], h = 2): Level => ({
  heights: Array.from({ length: 5 }, () => [h, h, h]), lighthouse: { x: 1, y: 4 }, forests: [], rocks: [], spawns,
});
const game = (lv = flat(), c = cfg) => createGame(c, cards, lv);
const end = (s: GameState) => reduce(s, { type: 'endTurn' });
const play = (s: GameState, id: string, at: Point) => reduce({ ...s, hand: [id, ...s.hand] }, { type: 'play', card: 0, at });

test('shipped data is valid', () => assert.deepEqual(validate(config, cards, level as Level), []));

test('validation catches bad data', () => {
  assert.ok(validate({ ...cfg, deck: ['nope'] }, cards, flat()).length);
  assert.ok(validate(cfg, cards, flat([{ turn: 0, x: 9 }])).length);
  assert.ok(validate(cfg, cards, flat(undefined, 7)).length);
});

test('the tide repeats and floods lower tiles', () => {
  const c = { ...cfg, tide: [0, 2] };
  assert.deepEqual([0, 1, 2, 3].map((t) => waterAt(c, t)), [0, 2, 0, 2]);
  const s = game(flat(undefined, 1), c);
  assert.equal(isFlooded(s, { x: 0, y: 0 }), false);
  assert.equal(isFlooded(s, { x: 0, y: 0 }, 1), true);
});

test('each turn deals a fresh hand and keeps all ten cards', () => {
  let s = game();
  for (let i = 0; i < 6; i++) {
    assert.equal(s.hand.length, 5);
    assert.equal(s.hand.length + s.draw.length + s.discard.length, 10);
    s = end(s);
  }
});

test('the same seed deals the same cards', () => {
  assert.deepEqual(createGame(cfg, cards, flat(), 7).hand, createGame(cfg, cards, flat(), 7).hand);
});

test('felling gives wood, clears the forest and lowers the tile', () => {
  const s = play(game({ ...flat(), forests: [{ x: 0, y: 1 }] }), 'fell', { x: 0, y: 1 });
  assert.equal(s.wood, cfg.startWood + 2);
  assert.equal(s.heights[1][0], 1);
  assert.equal(s.features['0,1'], undefined);
  assert.equal(s.energy, cfg.energy - 1);
});

test('quarrying gives stone, which pays for shoring up', () => {
  let s = game({ ...flat(), rocks: [{ x: 0, y: 1 }] });
  assert.equal(canPlay({ ...s, hand: ['shoreUp'] }, 0, { x: 2, y: 2 }), false);
  s = play(s, 'quarry', { x: 0, y: 1 });
  s = play(s, 'shoreUp', { x: 2, y: 2 });
  assert.equal(s.stone, 1);
  assert.equal(s.heights[2][2], 3);
});

test('dredging lowers an empty tile only', () => {
  const s = game({ ...flat(), forests: [{ x: 0, y: 1 }] });
  assert.equal(play(s, 'dredge', { x: 2, y: 2 }).heights[2][2], 1);
  assert.equal(canPlay({ ...s, hand: ['dredge'] }, 0, { x: 0, y: 1 }), false);
});

test('a tower shoots a raider dead over two turns', () => {
  let s = play(game(flat([{ turn: 0, x: 1 }])), 'arrowTower', { x: 0, y: 1 });
  assert.equal(s.wood, cfg.startWood - 2);
  s = end(s);
  assert.equal(s.raiders[0].hp, 1);
  s = end(s);
  assert.equal(s.status, 'won');
});

test('a raider attacks a tower that blocks the only path', () => {
  const lv: Level = { ...flat([{ turn: 0, x: 1 }]), forests: [{ x: 0, y: 1 }, { x: 2, y: 1 }] };
  const s = play(game(lv, { ...cfg, towerDamage: 0 }), 'arrowTower', { x: 1, y: 1 });
  assert.deepEqual(intents(s), [{ id: 1, type: 'attack', to: { x: 1, y: 1 } }]);
  assert.equal(end(end(s)).towers.length, 0);
});

test('raiders move as shown, then attack the lighthouse until it falls', () => {
  let s = game(flat([{ turn: 0, x: 1 }]));
  assert.deepEqual(intents(s), [{ id: 1, type: 'move', to: { x: 1, y: 1 } }]);
  s = end(end(end(s)));
  assert.equal(intents(s)[0].type, 'attack');
  s = end(s);
  assert.equal(s.hp, 1);
  assert.equal(end(s).status, 'lost');
});

test('a rising tide drowns raiders and towers on low ground', () => {
  const lv = flat([{ turn: 0, x: 1 }], 1);
  lv.heights[4][1] = 3;
  let s = game(lv, { ...cfg, tide: [0, 2], towerDamage: 0 });
  s = end(play(s, 'arrowTower', { x: 0, y: 2 }));
  assert.equal(s.raiders.length, 0);
  assert.equal(s.towers.length, 0);
});

test('the shipped level is lost by doing nothing', () => {
  let s = createGame(config, cards, level as Level);
  for (let i = 0; i < 60 && s.status === 'playing'; i++) s = end(s);
  assert.equal(s.status, 'lost');
});

test('towers cannot block the landing beach', () => {
  assert.equal(canPlay({ ...game(), hand: ['arrowTower'] }, 0, { x: 0, y: 0 }), false);
});

test('flood countdown matches the forecast', () => {
  const at = { x: 0, y: 0 };
  const c = { ...cfg, tide: [0, 0, 2, 0, 3], forecastTurns: 3 };
  assert.equal(floodsIn(game(flat(undefined, 1), c), at), 2);
  assert.equal(floodsIn(game(flat(undefined, 2), c), at), null, 'beyond the forecast stays hidden');
  assert.equal(floodsIn(game(flat(undefined, 1), { ...c, tide: [2] }), at), 0);
});

/** A one-tile-wide lane down the middle, with banks at height 3. */
const lane = (heights = [2, 2, 2, 2, 2]): Level => ({
  ...flat([{ turn: 0, x: 1 }]), heights: heights.map((h) => [3, h, 3]),
});

test('raiders go around higher ground instead of climbing it', () => {
  const lv = flat([{ turn: 0, x: 1 }]);
  lv.heights[1][1] = 3;
  const s = game(lv);
  assert.deepEqual(intents(s), [{ id: 1, type: 'move', to: { x: 0, y: 0 } }]);
  assert.equal(walksToLighthouse(s, { x: 1, y: 0 }), true);
});

test('a walled-off raider spends two turns digging the wall down, then walks on', () => {
  let s = game(lane([2, 3, 2, 2, 2]));
  assert.equal(walksToLighthouse(s, { x: 1, y: 0 }), false);
  s = end(s);
  assert.equal(s.heights[1][1], 3);
  assert.equal(s.raiders[0].y, 0);
  s = end(s);
  assert.equal(s.heights[1][1], 2);
  assert.equal(s.raiders[0].y, 0);
  assert.equal(end(s).raiders[0].y, 1);
});

test('a raider in a pit fills it in, and the next one walks over', () => {
  let s = end(game(lane([2, 1, 2, 2, 2])));
  assert.equal(s.raiders[0].y, 1);
  s = end(end(s));
  assert.equal(s.heights[1][1], 2);
  assert.equal(end(s).raiders[0].y, 2);
});

test('a raider in a pit drowns if the tide comes first', () => {
  const s = end(end(game(lane([2, 1, 2, 2, 2]), { ...cfg, tide: [0, 0, 2] })));
  assert.equal(s.raiders.length, 0);
});

test('on the shipped map, a pit or a wall in the lane does not send raiders over the banks', () => {
  for (const id of ['dredge', 'shoreUp']) {
    let s: GameState = { ...createGame({ ...config, tide: [0] }, cards, level as Level), stone: 1 };
    s = play(s, id, { x: 2, y: 2 });
    for (let i = 0; i < 25 && s.status === 'playing'; i++) {
      s = end(s);
      for (const r of s.raiders) assert.ok(r.y === 0 || s.heights[r.y][r.x] < 3, `${id}: raider on a bank at ${r.x},${r.y}`);
    }
    assert.equal(s.status, 'lost');
  }
});

test('a map whose raiders must dig from the start is rejected', () => {
  assert.ok(validate(cfg, cards, lane([2, 3, 2, 2, 2])).length);
});
