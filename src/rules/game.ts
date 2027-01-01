import { drawHand, shuffle } from './deck.ts';
import type { Action, Cards, Config, GameState, Level, Point, Raider, RaiderKind, Tower } from './types.ts';

export const same = (a: Point, b: Point) => a.x === b.x && a.y === b.y;
export const keyOf = (p: Point) => `${p.x},${p.y}`;
export const range = (a: Point, b: Point) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
export const waterAt = (config: Config, turn: number) => config.tide[turn % config.tide.length];
export const isFlooded = (s: GameState, p: Point, turn = s.turn) =>
  s.heights[p.y][p.x] < waterAt(s.config, turn);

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

/**
 * Cost to reach the lighthouse. Forest and rock block, and so does water unless swimming.
 * A tower counts as a long detour.
 */
function distances(s: GameState, kind: RaiderKind): Map<string, number> {
  const dist = new Map([[keyOf(s.lighthouse), 0]]);
  const queue: Point[] = [s.lighthouse];
  while (queue.length) {
    const from = queue.shift()!;
    const stepCost = s.towers.some((t) => same(t, from)) ? 1 + s.config.towerHp * 2 : 1;
    const cost = dist.get(keyOf(from))! + stepCost;
    for (const n of neighbours(s, from)) {
      if ((kind !== 'swimmer' && isFlooded(s, n)) || s.features[keyOf(n)] || cost >= (dist.get(keyOf(n)) ?? Infinity)) continue;
      dist.set(keyOf(n), cost);
      queue.push(n);
    }
  }
  return dist;
}

/** How far each raider is from the lighthouse, by the paths its kind can use. */
function raiderDistances(s: GameState) {
  const maps = new Map<RaiderKind, Map<string, number>>();
  for (const { kind } of s.raiders) if (!maps.has(kind)) maps.set(kind, distances(s, kind));
  return (r: Raider, p: Point = r) => maps.get(r.kind)!.get(keyOf(p)) ?? Infinity;
}

/** Higher ground lets a tower shoot further, and the highest makes it hit harder. */
export const towerPower = (s: GameState, p: Point) => s.config.towerByHeight[s.heights[p.y][p.x]];

export interface Shot { from: Tower; target: number; damage: number }

/** Which raider each tower will hit: the one in range closest to the lighthouse. */
export function shots(s: GameState): Shot[] {
  const at = raiderDistances(s);
  const hp = new Map(s.raiders.map((r) => [r.id, r.hp]));
  const result: Shot[] = [];
  for (const tower of s.towers) {
    const power = towerPower(s, tower);
    const target = s.raiders
      .filter((r) => hp.get(r.id)! > 0 && range(tower, r) <= power.range)
      .sort((a, b) => at(a) - at(b) || a.id - b.id)[0];
    if (!target) continue;
    hp.set(target.id, hp.get(target.id)! - power.damage);
    result.push({ from: tower, target: target.id, damage: power.damage });
  }
  return result;
}

/** Total damage each raider is about to take, by id. */
export function damageTaken(s: GameState): Map<number, number> {
  const total = new Map<number, number>();
  for (const shot of shots(s)) total.set(shot.target, (total.get(shot.target) ?? 0) + shot.damage);
  return total;
}

function fire(s: GameState): Raider[] {
  const damage = damageTaken(s);
  return s.raiders
    .map((r) => ({ ...r, hp: r.hp - (damage.get(r.id) ?? 0) }))
    .filter((r) => r.hp > 0);
}

export type Intent = { id: number } & ({ type: 'attack' | 'move'; to: Point } | { type: 'wait' });

function moves(s: GameState): Intent[] {
  const at = raiderDistances(s);
  const taken = new Set(s.raiders.map(keyOf));
  return [...s.raiders]
    .sort((a, b) => at(a) - at(b) || a.id - b.id)
    .map((r): Intent => {
      if (neighbours(s, r).some((n) => same(n, s.lighthouse))) return { id: r.id, type: 'attack', to: s.lighthouse };
      const to = neighbours(s, r)
        .filter((n) => at(r, n) < at(r) && !taken.has(keyOf(n)))
        .sort((a, b) => at(r, a) - at(r, b))[0];
      if (!to) return { id: r.id, type: 'wait' };
      if (s.towers.some((t) => same(t, to))) return { id: r.id, type: 'attack', to };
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
    const kind = p.kind ?? 'raider';
    const blocked = (kind !== 'swimmer' && isFlooded(s, tile)) || s.features[keyOf(tile)] ||
      raiders.some((r) => same(r, tile)) || s.towers.some((t) => same(t, tile));
    if (p.turn > s.turn || blocked) return true;
    raiders.push({ id: nextId++, hp: p.hp ?? s.config.raiderHp, kind, ...tile });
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
  const raiders = survivors.map((r) => {
    const intent = plan.get(r.id)!;
    if (intent.type === 'move') return { ...r, ...intent.to };
    if (intent.type === 'attack') {
      const tower = towers.find((t) => same(t, intent.to));
      if (tower) tower.hp -= 1;
      else hp -= 1;
    }
    return r;
  });
  const next: GameState = { ...s, hp, turn: s.turn + 1, energy: s.config.energy };
  next.towers = towers.filter((t) => t.hp > 0 && !isFlooded(next, t));
  next.raiders = raiders.filter((r) => r.kind === 'swimmer' || !isFlooded(next, r));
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
