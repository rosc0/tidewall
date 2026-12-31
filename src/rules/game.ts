import { drawHand, shuffle } from './deck.ts';
import type { Action, Cards, Config, GameState, Level, Point, Raider, Tower } from './types.ts';

export const same = (a: Point, b: Point) => a.x === b.x && a.y === b.y;
export const keyOf = (p: Point) => `${p.x},${p.y}`;
export const range = (a: Point, b: Point) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
export const waterAt = (config: Config, turn: number) => config.tide[turn % config.tide.length];
export const isFlooded = (s: GameState, p: Point, turn = s.turn) =>
  s.heights[p.y][p.x] < waterAt(s.config, turn);

/** Turns until a tile floods: 0 if it is under water now, null if it stays dry for the whole forecast. */
export function floodsIn(s: GameState, p: Point): number | null {
  for (let i = 0; i <= s.config.forecastTurns; i++) if (isFlooded(s, p, s.turn + i)) return i;
  return null;
}

export function createGame(config: Config, cards: Cards, level: Level, seed = 1): GameState {
  const [draw, nextSeed] = shuffle(config.deck, seed);
  const features: GameState['features'] = {};
  for (const p of level.forests) features[keyOf(p)] = 'forest';
  for (const p of level.rocks) features[keyOf(p)] = 'rock';
  return spawn(drawHand({
    config, cards, lighthouse: level.lighthouse, heights: level.heights.map((r) => [...r]), features,
    towers: [], raiders: [], pending: [...level.spawns], draw, hand: [], discard: [], seed: nextSeed,
    turn: 0, energy: config.energy, wood: config.startWood, stone: config.startStone,
    hp: config.lighthouseHp, nextId: 1, status: 'playing',
  }));
}

function neighbours(s: GameState, p: Point): Point[] {
  // Down first, so raiders head for the lighthouse when paths tie.
  return [{ x: p.x, y: p.y + 1 }, { x: p.x - 1, y: p.y }, { x: p.x + 1, y: p.y }, { x: p.x, y: p.y - 1 }]
    .filter((n) => n.y >= 0 && n.y < s.heights.length && n.x >= 0 && n.x < s.heights[0].length);
}

/** More than any walk around the board, so raiders dig only when there is no other way. */
const DIG_COST = 10000;
/** Per tile of top-level ground, so raiders dig out the lane rather than ramp up and walk along the banks. */
const HIGH_COST = 50;

/** Cost of stepping between neighbours. Raiders walk level or down; each level up must be dug. A tower is a long detour. */
function stepCost(s: GameState, from: Point, to: Point): number {
  if (same(to, s.lighthouse)) return 1;
  const climb = Math.max(0, s.heights[to.y][to.x] - s.heights[from.y][from.x]);
  const high = s.heights[to.y][to.x] >= s.config.maxHeight ? HIGH_COST : 0;
  return 1 + high + climb * DIG_COST + (s.towers.some((t) => same(t, to)) ? s.config.towerHp * 2 : 0);
}

/** Cost to reach the lighthouse. Water, forest and rock block. */
function distances(s: GameState): Map<string, number> {
  const dist = new Map([[keyOf(s.lighthouse), 0]]);
  const queue: Point[] = [s.lighthouse];
  while (queue.length) {
    const to = queue.shift()!;
    for (const from of neighbours(s, to)) {
      const cost = dist.get(keyOf(to))! + stepCost(s, from, to);
      if (isFlooded(s, from) || s.features[keyOf(from)] || cost >= (dist.get(keyOf(from)) ?? Infinity)) continue;
      dist.set(keyOf(from), cost);
      queue.push(from);
    }
  }
  return dist;
}

export const walksToLighthouse = (s: GameState, from: Point) =>
  (distances(s).get(keyOf(from)) ?? Infinity) < DIG_COST;

/** Which raider each tower will hit: the one in range closest to the lighthouse. */
export function shots(s: GameState): { from: Tower; target: number }[] {
  const dist = distances(s);
  const at = (p: Point) => dist.get(keyOf(p)) ?? Infinity;
  const hp = new Map(s.raiders.map((r) => [r.id, r.hp]));
  const result: { from: Tower; target: number }[] = [];
  for (const tower of s.towers) {
    const target = s.raiders
      .filter((r) => hp.get(r.id)! > 0 && range(tower, r) <= s.config.towerRange)
      .sort((a, b) => at(a) - at(b) || a.id - b.id)[0];
    if (!target) continue;
    hp.set(target.id, hp.get(target.id)! - s.config.towerDamage);
    result.push({ from: tower, target: target.id });
  }
  return result;
}

function fire(s: GameState): Raider[] {
  const hits = shots(s);
  return s.raiders
    .map((r) => ({ ...r, hp: r.hp - hits.filter((h) => h.target === r.id).length * s.config.towerDamage }))
    .filter((r) => r.hp > 0);
}

/** For a dig, turns is how many are left and result is the change to the ground when it is done. */
export type Intent = { id: number } & (
  | { type: 'attack' | 'move'; to: Point }
  | { type: 'dig'; to: Point; turns: number; result: { at: Point; delta: number } }
  | { type: 'wait' });

function moves(s: GameState): Intent[] {
  const dist = distances(s);
  const at = (p: Point) => dist.get(keyOf(p)) ?? Infinity;
  const taken = new Set(s.raiders.map(keyOf));
  return [...s.raiders]
    .sort((a, b) => at(a) - at(b) || a.id - b.id)
    .map((r): Intent => {
      if (neighbours(s, r).some((n) => same(n, s.lighthouse))) return { id: r.id, type: 'attack', to: s.lighthouse };
      const via = (from: Point) => (n: Point) => at(n) + stepCost(s, from, n);
      const cost = via(r);
      const to = neighbours(s, r).find((n) => cost(n) <= at(r) && !taken.has(keyOf(n)));
      if (!to) return { id: r.id, type: 'wait' };
      if (s.towers.some((t) => same(t, to))) return { id: r.id, type: 'attack', to };
      const height = (p: Point) => s.heights[p.y][p.x];
      if (height(to) > height(r)) {
        // A wall with lower ground behind it is dug down. Otherwise the raider builds its own tile up, as in a pit.
        const after = via(to);
        const next = neighbours(s, to).sort((a, b) => after(a) - after(b))[0];
        const wall = !same(next, s.lighthouse) && height(next) < height(to);
        const result = wall ? { at: to, delta: -1 } : { at: { x: r.x, y: r.y }, delta: 1 };
        return { id: r.id, type: 'dig', to, turns: s.config.digTurns - (r.dig ?? 0), result };
      }
      taken.delete(keyOf(r));
      taken.add(keyOf(to));
      return { id: r.id, type: 'move', to };
    });
}

/** What each raider that survives the towers will do when the turn ends. */
export const intents = (s: GameState): Intent[] => moves({ ...s, raiders: fire(s) });

/** Lands any raider that is due. A blocked landing tile delays it. */
function spawn(s: GameState): GameState {
  const raiders = [...s.raiders];
  let nextId = s.nextId;
  const pending = s.pending.filter((p) => {
    const tile = { x: p.x, y: 0 };
    const blocked = isFlooded(s, tile) || s.features[keyOf(tile)] ||
      raiders.some((r) => same(r, tile)) || s.towers.some((t) => same(t, tile));
    if (p.turn > s.turn || blocked) return true;
    raiders.push({ id: nextId++, hp: s.config.raiderHp, ...tile });
    return false;
  });
  return { ...s, raiders, pending, nextId };
}

/** Towers fire, raiders act, then the tide turns. */
function endTurn(s: GameState): GameState {
  const survivors = fire(s);
  const plan = new Map(moves({ ...s, raiders: survivors }).map((i) => [i.id, i]));
  let hp = s.hp;
  const towers = s.towers.map((t) => ({ ...t }));
  const heights = s.heights.map((row) => [...row]);
  const raiders = survivors.map(({ dig = 0, ...r }): Raider => {
    const intent = plan.get(r.id)!;
    if (intent.type === 'dig') {
      if (intent.turns > 1) return { ...r, dig: dig + 1 };
      const { at, delta } = intent.result;
      // Two raiders can finish the same ledge together; it still drops only one level.
      if (heights[at.y][at.x] === s.heights[at.y][at.x]) heights[at.y][at.x] += delta;
      return r;
    }
    if (intent.type === 'move') return { ...r, ...intent.to };
    if (intent.type === 'attack') {
      const tower = towers.find((t) => same(t, intent.to));
      if (tower) tower.hp -= 1;
      else hp -= 1;
    }
    return r;
  });
  const next: GameState = { ...s, hp, heights, turn: s.turn + 1, energy: s.config.energy };
  next.towers = towers.filter((t) => t.hp > 0 && !isFlooded(next, t));
  next.raiders = raiders.filter((r) => !isFlooded(next, r));
  if (hp <= 0 || isFlooded(next, next.lighthouse)) return { ...next, status: 'lost' };
  const landed = spawn(drawHand(next));
  return !landed.raiders.length && !landed.pending.length ? { ...landed, status: 'won' } : landed;
}

export const canAfford = (s: GameState, id: string) => {
  const card = s.cards[id];
  return s.energy >= card.energy && s.wood >= (card.wood ?? 0) && s.stone >= (card.stone ?? 0);
};

export function canPlay(s: GameState, index: number, at: Point): boolean {
  const id = s.hand[index];
  const h = s.heights[at.y]?.[at.x];
  if (s.status !== 'playing' || !id || h === undefined || !canAfford(s, id)) return false;
  if (s.raiders.some((r) => same(r, at)) || same(at, s.lighthouse)) return false;
  const card = s.cards[id];
  const feature = s.features[keyOf(at)];
  const tower = s.towers.some((t) => same(t, at));
  if ((card.target === 'forest' || card.target === 'rock') && (feature !== card.target || isFlooded(s, at))) return false;
  if (card.target === 'empty' && (feature || tower)) return false;
  return card.effects.every((e) => {
    if (e.type === 'height') return h + e.delta >= 0 && h + e.delta <= s.config.maxHeight;
    // The top row is the landing beach: a tower there would stop raiders arriving.
    if (e.type === 'build') return at.y > 0 && !isFlooded(s, at);
    return true;
  });
}

function play(s: GameState, index: number, at: Point): GameState {
  if (!canPlay(s, index, at)) return s;
  const id = s.hand[index];
  const card = s.cards[id];
  const next: GameState = {
    ...s,
    energy: s.energy - card.energy, wood: s.wood - (card.wood ?? 0), stone: s.stone - (card.stone ?? 0),
    heights: s.heights.map((r) => [...r]), features: { ...s.features }, towers: [...s.towers],
    hand: s.hand.filter((_, i) => i !== index), discard: [...s.discard, id],
  };
  for (const e of card.effects) {
    if (e.type === 'gain') next[e.resource] += e.amount;
    else if (e.type === 'clear') delete next.features[keyOf(at)];
    else if (e.type === 'height') next.heights[at.y][at.x] += e.delta;
    else next.towers.push({ ...at, hp: s.config.towerHp });
  }
  next.towers = next.towers.filter((t) => !isFlooded(next, t));
  return next;
}

export function reduce(s: GameState, action: Action): GameState {
  if (s.status !== 'playing') return s;
  return action.type === 'endTurn' ? endTurn(s) : play(s, action.card, action.at);
}
