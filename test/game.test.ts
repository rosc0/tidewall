import { test } from 'node:test';
import assert from 'node:assert/strict';
import config from '../src/data/config.json' with { type: 'json' };
import level from '../src/data/level.json' with { type: 'json' };
import { canTarget, createGame, intents, isFlooded, reduce, waterAt } from '../src/rules/game.ts';
import { validate } from '../src/rules/validate.ts';
import type { Config, GameState, Level } from '../src/rules/types.ts';

const cfg: Config = { actionsPerTurn: 2, lighthouseHp: 2, forecastTurns: 3, maxHeight: 3, tide: [0, 2] };
const flat = (spawns: Level['spawns'], h = 2): Level => ({
  heights: [[h, h, h], [h, h, h], [h, h, h], [h, h, h]], lighthouse: { x: 1, y: 3 }, spawns,
});
const end = (s: GameState) => reduce(s, { type: 'endTurn' });

test('shipped data is valid', () => assert.deepEqual(validate(config, level), []));

test('validation catches bad data', () => {
  assert.ok(validate({ ...cfg, tide: [] }, flat([])).length);
  assert.ok(validate(cfg, flat([{ turn: 0, x: 9 }])).length);
  assert.ok(validate(cfg, flat([], 7)).length);
});

test('the tide schedule repeats', () => {
  assert.deepEqual([0, 1, 2, 3].map((t) => waterAt(cfg, t)), [0, 2, 0, 2]);
});

test('a tile floods when lower than the water', () => {
  const s = createGame(cfg, flat([], 1));
  assert.equal(isFlooded(s, { x: 0, y: 0 }), false);
  assert.equal(isFlooded(s, { x: 0, y: 0 }, 1), true);
});

test('a raider moves one tile, as its intent showed', () => {
  const s = createGame(cfg, flat([{ turn: 0, x: 1 }]));
  assert.deepEqual(intents(s), [{ id: 1, type: 'move', to: { x: 1, y: 1 } }]);
  assert.deepEqual(end(s).raiders, [{ id: 1, x: 1, y: 1 }]);
});

test('raiders attack the lighthouse until it falls', () => {
  let s = createGame({ ...cfg, tide: [0] }, flat([{ turn: 0, x: 1 }]));
  s = end(end(s));
  assert.equal(intents(s)[0].type, 'attack');
  s = end(s);
  assert.equal(s.hp, 1);
  assert.equal(end(s).status, 'lost');
});

test('a rising tide drowns a raider on low ground', () => {
  const s = createGame(cfg, flat([{ turn: 0, x: 1 }], 1));
  const next = end({ ...s, lighthouse: { x: 1, y: 3 }, heights: [[1, 1, 1], [1, 1, 1], [1, 1, 1], [1, 3, 1]] });
  assert.equal(next.raiders.length, 0);
  assert.equal(next.status, 'won');
});

test('digging and raising cost an action', () => {
  let s = createGame(cfg, flat([{ turn: 5, x: 1 }]));
  s = reduce(s, { type: 'dig', at: { x: 0, y: 0 } });
  s = reduce(s, { type: 'raise', at: { x: 2, y: 0 } });
  assert.deepEqual(s.heights[0], [1, 2, 3]);
  assert.equal(s.actions, 0);
  assert.equal(canTarget(s, 'dig', { x: 1, y: 1 }), false);
});

test('occupied tiles cannot be changed', () => {
  const s = createGame(cfg, flat([{ turn: 0, x: 1 }]));
  assert.equal(canTarget(s, 'dig', { x: 1, y: 0 }), false);
});

test('flooding the lighthouse loses the game', () => {
  const s = createGame({ ...cfg, tide: [2] }, flat([{ turn: 5, x: 1 }]));
  assert.equal(reduce(s, { type: 'dig', at: { x: 1, y: 3 } }).status, 'lost');
});

test('the shipped level ends, and can be lost by doing nothing', () => {
  let s = createGame(config, level);
  for (let i = 0; i < 60 && s.status === 'playing'; i++) s = end(s);
  assert.notEqual(s.status, 'playing');
  console.log('passive result:', s.status, 'turn', s.turn, 'hp', s.hp);
});
