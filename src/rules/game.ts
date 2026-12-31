import type { Action, Config, GameState, Level, Point, Raider } from './types.ts';

export const same = (a: Point, b: Point) => a.x === b.x && a.y === b.y;
export const waterAt = (config: Config, turn: number) => config.tide[turn % config.tide.length];
export const isFlooded = (s: GameState, p: Point, turn = s.turn) =>
  s.heights[p.y][p.x] < waterAt(s.config, turn);

export function createGame(config: Config, level: Level): GameState {
  return spawn({
    config, lighthouse: level.lighthouse, heights: level.heights.map((r) => [...r]),
    raiders: [], pending: [...level.spawns], turn: 0, actions: config.actionsPerTurn,
    hp: config.lighthouseHp, nextId: 1, status: 'playing',
  });
}

function neighbours(s: GameState, p: Point): Point[] {
  // Down first, so raiders head for the lighthouse when paths tie.
  return [{ x: p.x, y: p.y + 1 }, { x: p.x - 1, y: p.y }, { x: p.x + 1, y: p.y }, { x: p.x, y: p.y - 1 }]
    .filter((n) => n.y >= 0 && n.y < s.heights.length && n.x >= 0 && n.x < s.heights[0].length);
}

/** Steps to the lighthouse from every dry tile that can reach it. */
function distances(s: GameState): Map<string, number> {
  const dist = new Map([[`${s.lighthouse.x},${s.lighthouse.y}`, 0]]);
  const queue: Point[] = [s.lighthouse];
  for (let i = 0; i < queue.length; i++) {
    const from = queue[i];
    for (const n of neighbours(s, from)) {
      const key = `${n.x},${n.y}`;
      if (dist.has(key) || isFlooded(s, n)) continue;
      dist.set(key, dist.get(`${from.x},${from.y}`)! + 1);
      queue.push(n);
    }
  }
  return dist;
}

export type Intent = { id: number } & ({ type: 'attack' | 'move'; to: Point } | { type: 'wait' });

/** What each raider will do when the turn ends, in the order they act. */
export function intents(s: GameState): Intent[] {
  const dist = distances(s);
  const at = (p: Point) => dist.get(`${p.x},${p.y}`) ?? Infinity;
  const taken = new Set(s.raiders.map((r) => `${r.x},${r.y}`));
  return [...s.raiders]
    .sort((a, b) => at(a) - at(b) || a.id - b.id)
    .map((r): Intent => {
      if (neighbours(s, r).some((n) => same(n, s.lighthouse))) return { id: r.id, type: 'attack', to: s.lighthouse };
      const to = neighbours(s, r)
        .filter((n) => at(n) < at(r) && !taken.has(`${n.x},${n.y}`))
        .sort((a, b) => at(a) - at(b))[0];
      if (!to) return { id: r.id, type: 'wait' };
      taken.delete(`${r.x},${r.y}`);
      taken.add(`${to.x},${to.y}`);
      return { id: r.id, type: 'move', to };
    });
}

/** Lands any raider that is due. A flooded or occupied landing tile delays it. */
function spawn(s: GameState): GameState {
  const raiders: Raider[] = [...s.raiders];
  let nextId = s.nextId;
  const pending = s.pending.filter((p) => {
    const tile = { x: p.x, y: 0 };
    if (p.turn > s.turn || isFlooded(s, tile) || raiders.some((r) => same(r, tile))) return true;
    raiders.push({ id: nextId++, ...tile });
    return false;
  });
  return { ...s, raiders, pending, nextId };
}

function endTurn(s: GameState): GameState {
  let hp = s.hp;
  const plan = new Map(intents(s).map((i) => [i.id, i]));
  const moved = s.raiders.map((r) => {
    const intent = plan.get(r.id)!;
    if (intent.type === 'attack') hp -= 1;
    return intent.type === 'move' ? { id: r.id, ...intent.to } : r;
  });
  const next: GameState = { ...s, hp, turn: s.turn + 1, actions: s.config.actionsPerTurn };
  next.raiders = moved.filter((r) => !isFlooded(next, r));
  if (hp <= 0 || isFlooded(next, next.lighthouse)) return { ...next, status: 'lost' };
  const landed = spawn(next);
  return !landed.raiders.length && !landed.pending.length ? { ...landed, status: 'won' } : landed;
}

export function canTarget(s: GameState, type: 'dig' | 'raise', at: Point): boolean {
  const h = s.heights[at.y]?.[at.x];
  if (s.status !== 'playing' || s.actions < 1 || h === undefined) return false;
  if (s.raiders.some((r) => same(r, at))) return false;
  if (type === 'dig') return h > 0;
  return h < s.config.maxHeight;
}

export function reduce(s: GameState, action: Action): GameState {
  if (s.status !== 'playing') return s;
  if (action.type === 'endTurn') return endTurn(s);
  if (!canTarget(s, action.type, action.at)) return s;
  const heights = s.heights.map((r) => [...r]);
  heights[action.at.y][action.at.x] += action.type === 'dig' ? -1 : 1;
  const next = { ...s, heights, actions: s.actions - 1 };
  return isFlooded(next, next.lighthouse) ? { ...next, status: 'lost' } : next;
}
