/**
 * Plays many games with bots of different skill and reports how hard the level is.
 *   npm run simulate -- [games per bot] [bot,bot] [json overrides for config]
 * Bots only use what a player can see, plus the landing order (which a repeat player learns).
 */
import { pathToFileURL } from 'node:url';
import cardData from '../src/data/cards.json' with { type: 'json' };
import configData from '../src/data/config.json' with { type: 'json' };
import levelData from '../src/data/level.json' with { type: 'json' };
import { canPlay, createGame, isFlooded, range, reduce } from '../src/rules/game.ts';
import type { Action, Cards, Config, GameState, Level } from '../src/rules/types.ts';

type Rng = () => number;
type Bot = (s: GameState, rng: Rng) => Action;
const END: Action = { type: 'endTurn' };
const MAX_TURNS = 80;

export function rngFrom(seed: number): Rng {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function legal(s: GameState): Extract<Action, { type: 'play' }>[] {
  const out: Extract<Action, { type: 'play' }>[] = [];
  s.hand.forEach((id, card) => {
    if (s.hand.indexOf(id) !== card) return;
    s.heights.forEach((row, y) => row.forEach((_, x) => {
      if (canPlay(s, card, { x, y })) out.push({ type: 'play', card, at: { x, y } });
    }));
  });
  return out;
}

/** Plays legal cards at random. */
const random: Bot = (s, rng) => {
  const options = legal(s);
  return options.length ? options[Math.floor(rng() * options.length)] : END;
};

/** First-timer: towers near the lighthouse, gathers wood, ignores the tide. */
const beginner: Bot = (s, rng) => {
  const options = legal(s);
  const pick = (id: string) => options.filter((o) => s.hand[o.card] === id);
  const towers = pick('arrowTower').filter((o) => range(o.at, s.lighthouse) <= 3);
  if (towers.length) return towers[Math.floor(rng() * towers.length)];
  const fells = pick('fell');
  return fells.length ? fells[Math.floor(rng() * fells.length)] : END;
};

/** Imagines ending turns without playing anything else, and scores what is left. */
function score(s: GameState, depth: number): number {
  const wood = Math.min(s.wood, 6);
  const stone = Math.min(s.stone, 3);
  let t = s;
  let total = 0;
  for (let i = 0; i < depth && t.status === 'playing'; i++) {
    t = reduce(t, END);
    total -= t.raiders.reduce((sum, r) => sum + r.hp * (1 + r.y / 4), 0);
  }
  if (t.status === 'lost') return -10000 + t.turn * 100 + wood;
  const dry = t.towers.filter((w) => !isFlooded(t, w)).length;
  return total + t.hp * 100 + dry * 3 + wood * 2 + stone;
}

/** Tries every legal play and keeps the best while it helps. Sometimes slips up. */
const planner = (depth: number, mistakes: number): Bot => (s, rng) => {
  if (rng() < mistakes) return random(s, rng);
  let best: Action = END;
  let bestScore = score(s, depth);
  for (const option of legal(s)) {
    const value = score(reduce(s, option), depth);
    if (value > bestScore) [best, bestScore] = [option, value];
  }
  return best;
};

export const bots: Record<string, Bot> = {
  idle: () => END,
  random,
  beginner,
  average: planner(3, 0.25),
  strong: planner(8, 0),
};

export function playGame(config: Config, cards: Cards, level: Level, bot: Bot, seed: number): GameState {
  const rng = rngFrom(seed * 7919);
  let s = createGame(config, cards, level, seed);
  while (s.status === 'playing' && s.turn < MAX_TURNS) s = reduce(s, bot(s, rng));
  return s;
}

export function summarise(games: GameState[]) {
  const share = (n: number) => Math.round((n / games.length) * 100);
  const mean = (f: (s: GameState) => number) => games.reduce((a, s) => a + f(s), 0) / games.length;
  return {
    win: share(games.filter((s) => s.status === 'won').length),
    flawless: share(games.filter((s) => s.status === 'won' && s.hp === s.config.lighthouseHp).length),
    stuck: share(games.filter((s) => s.status === 'playing').length),
    hp: +mean((s) => Math.max(s.hp, 0)).toFixed(1),
    turns: +mean((s) => s.turn).toFixed(1),
    towers: +mean((s) => s.towers.length).toFixed(1),
  };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [count = '200', names = Object.keys(bots).join(), overrides = '{}'] = process.argv.slice(2);
  const config: Config = { ...configData, ...JSON.parse(overrides) };
  const rows: Record<string, unknown> = {};
  for (const name of names.split(',')) {
    rows[name] = summarise(Array.from({ length: Number(count) }, (_, i) =>
      playGame(config, cardData as Cards, levelData as Level, bots[name], i + 1)));
  }
  console.table(rows);
}
