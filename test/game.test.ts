import { test } from 'node:test';
import assert from 'node:assert/strict';
import cardData from '../src/data/cards.json' with { type: 'json' };
import config from '../src/data/config.json' with { type: 'json' };
import level from '../src/data/level.json' with { type: 'json' };
import { canPlay, createGame, intents, isFlooded, reduce, shots, towerPower, waterAt } from '../src/rules/game.ts';
import { bots, playGame } from '../scripts/simulate.ts';
import { validate } from '../src/rules/validate.ts';
import type { Cards, Config, GameState, Level, Point } from '../src/rules/types.ts';

const cards = cardData as Cards;
/** Towers that hit for nothing. */
const harmless = { towerByHeight: config.towerByHeight.map((t) => ({ ...t, damage: 0 })) };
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
  assert.ok(validate({ ...cfg, towerByHeight: [] }, cards, flat()).length);
  assert.ok(validate(cfg, cards, flat([{ turn: 0, x: 1, hp: 0 }])).length);
  assert.ok(validate(cfg, cards, flat([{ turn: 0, x: 1, kind: 'whale' as 'raider' }])).length);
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
  let s = play(game(flat([{ turn: 0, x: 1 }]), { ...cfg, startWood: 3 }), 'arrowTower', { x: 0, y: 1 });
  assert.equal(s.wood, 0);
  s = end(s);
  assert.equal(s.raiders[0].hp, 1);
  s = end(s);
  assert.equal(s.status, 'won');
});

test('a raider attacks a tower that blocks the only path', () => {
  const lv: Level = { ...flat([{ turn: 0, x: 1 }]), forests: [{ x: 0, y: 1 }, { x: 2, y: 1 }] };
  const s = play(game(lv, { ...cfg, startWood: 3, ...harmless }), 'arrowTower', { x: 1, y: 1 });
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
  let s = game(lv, { ...cfg, tide: [0, 2], startWood: 3, ...harmless });
  s = end(play(s, 'arrowTower', { x: 0, y: 2 }));
  assert.equal(s.raiders.length, 0);
  assert.equal(s.towers.length, 0);
});

test('the shipped level is lost by doing nothing', () => {
  let s = createGame(config, cards, level as Level);
  for (let i = 0; i < 60 && s.status === 'playing'; i++) s = end(s);
  assert.equal(s.status, 'lost');
});

test('a landing can set its own raider health', () => {
  assert.equal(game(flat([{ turn: 0, x: 1, hp: 5 }])).raiders[0].hp, 5);
  assert.equal(game(flat([{ turn: 0, x: 1 }])).raiders[0].hp, cfg.raiderHp);
});

test('swimmers land in and cross water that stops and drowns raiders', () => {
  const lv = (kind: 'raider' | 'swimmer') => {
    const l = flat([{ turn: 0, x: 1, kind }], 1);
    l.heights[4][1] = 3;
    return l;
  };
  const c = { ...cfg, tide: [2] };
  assert.equal(game(lv('raider'), c).raiders.length, 0);
  let s = game(lv('swimmer'), c);
  assert.deepEqual(intents(s), [{ id: 1, type: 'move', to: { x: 1, y: 1 } }]);
  s = end(s);
  assert.deepEqual([s.raiders[0].x, s.raiders[0].y], [1, 1]);
});

test('the tide alone cannot win the shipped level', () => {
  const s = playGame({ ...config, ...harmless }, cards, level as Level, bots.strong, 1);
  assert.equal(s.status, 'lost');
});

test('random play rarely wins the shipped level', () => {
  const games = Array.from({ length: 100 }, (_, i) => playGame(config, cards, level as Level, bots.random, i + 1));
  assert.ok(games.filter((s) => s.status === 'won').length <= 30);
});

test('towers cannot block the landing beach', () => {
  assert.equal(canPlay({ ...game(), hand: ['arrowTower'] }, 0, { x: 0, y: 0 }), false);
});

test('higher ground gives a tower more range and, at the top, more damage', () => {
  const at = (h: number, y: number) => shots({
    ...game(flat(undefined, h)), towers: [{ x: 1, y: 3, hp: 2 }], raiders: [{ id: 1, x: 1, y, hp: 9, kind: 'raider' }],
  });
  assert.equal(at(1, 2).length, 1);
  assert.equal(at(1, 1).length, 0);
  assert.equal(at(2, 1)[0].damage, 1);
  assert.equal(at(2, 0).length, 0);
  assert.equal(at(3, 0)[0].damage, 2);
});

test('shoring up under a tower gives it the higher ground', () => {
  let s = { ...game(flat(), { ...cfg, startWood: 3, startStone: 1 }) };
  s = play(play(s, 'arrowTower', { x: 0, y: 2 }), 'shoreUp', { x: 0, y: 2 });
  assert.deepEqual(towerPower(s, s.towers[0]), { range: 3, damage: 2 });
});
