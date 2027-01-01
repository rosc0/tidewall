import { canPlay, intents, isFlooded, same } from '../rules/game.ts';
import type { GameState } from '../rules/types.ts';

export interface TipContext { game: GameState; selected: number | null; previewing: boolean }

/**
 * A pop-up that teaches one thing. The first unseen tip whose `when` is true is shown.
 * Tips with a button wait for it. Tips without one go away when the player does what they say.
 */
export interface Tip {
  id: string;
  title: string;
  text: string;
  /** CSS selector of the thing it points at. */
  anchor: (c: TipContext) => string;
  when: (c: TipContext) => boolean;
  button?: string;
}

const cardId = (c: TipContext) => (c.selected === null ? null : c.game.hand[c.selected]);
const playable = (g: GameState, id?: string) => g.hand.some((card, i) =>
  (!id || card === id) && g.heights.some((row, y) => row.some((_, x) => canPlay(g, i, { x, y }))));
const tile = (p: { x: number; y: number }) => `[data-testid="tile-${p.x}-${p.y}"]`;
const firstTile = (g: GameState, test: (p: { x: number; y: number }) => boolean) => {
  for (let y = 0; y < g.heights.length; y++) for (let x = 0; x < g.heights[0].length; x++) if (test({ x, y })) return { x, y };
  return g.lighthouse;
};
const floodingTower = (g: GameState) => g.towers.find((t) => isFlooded(g, t, g.turn + 1));

export const tips: Tip[] = [
  {
    id: 'confirm', title: 'Check, then play', text: 'This is a preview. Tap the same tile again to play the card, or tap another to compare.',
    when: (c) => c.previewing, anchor: () => '.tile.selected',
  },
  {
    id: 'place', title: 'Pick a tile', text: 'The tiles lit in white are where this card can go. Tap one.',
    when: (c) => c.selected !== null && playable(c.game, cardId(c)!) && !c.previewing, anchor: () => '.tile.valid',
  },
  {
    id: 'raider', title: 'Raiders show their plans', text: 'Each raider moves along its arrow when you end the turn. Keep them away from the lighthouse at the bottom.',
    when: (c) => c.game.raiders.length > 0, anchor: (c) => tile(c.game.raiders[0]), button: 'Got it',
  },
  {
    id: 'tide', title: 'Watch the tide', text: 'This is the water now and for the next three turns. Any ground it covers floods: raiders there drown, and towers there are lost.',
    when: () => true, anchor: () => '[data-tip="tide"]', button: 'Got it',
  },
  {
    id: 'fell', title: 'Get some wood', text: 'A tower costs 3 wood. Tap Fell, then a tree, to gain 2.',
    when: (c) => c.selected === null && playable(c.game, 'fell') && !playable(c.game, 'arrowTower'), anchor: () => '[data-card="fell"]',
  },
  {
    id: 'tower', title: 'Build a tower', text: 'You have enough wood. Towers shoot by themselves every turn, so place them beside a raider’s path, on ground that stays dry.',
    when: (c) => c.selected === null && playable(c.game, 'arrowTower'), anchor: () => '[data-card="arrowTower"]',
  },
  {
    id: 'end', title: 'End your turn', text: 'Nothing left to play. Ending the turn fires your towers, moves the raiders, then turns the tide. You’ll draw five new cards.',
    when: (c) => !playable(c.game), anchor: () => '.end',
  },
  {
    id: 'flood', title: 'This tower is about to flood', text: 'Tiles outlined in blue go under when you end the turn. Shore Up raises a tile and saves what’s on it.',
    when: (c) => floodingTower(c.game) !== undefined, anchor: (c) => tile(floodingTower(c.game)!), button: 'Got it',
  },
  {
    id: 'swimmer', title: 'A swimmer', text: 'Swimmers cross water and can’t drown. Only towers stop them.',
    when: (c) => c.game.raiders.some((r) => r.kind === 'swimmer'), anchor: (c) => tile(c.game.raiders.find((r) => r.kind === 'swimmer')!), button: 'Got it',
  },
  {
    id: 'danger', title: 'The lighthouse is under attack', text: 'A raider beside it lands a hit every turn. Get a tower in range or it will keep going.',
    when: (c) => intents(c.game).some((i) => i.type === 'attack' && same(i.to, c.game.lighthouse)), anchor: (c) => tile(c.game.lighthouse), button: 'Got it',
  },
  {
    id: 'inspect', title: 'Tap anything to learn about it', text: 'With no card picked, tap a tile, raider or tower to see what it does.',
    when: (c) => c.game.turn >= 2 && c.selected === null, anchor: (c) => tile(firstTile(c.game, (p) => c.game.features[`${p.x},${p.y}`] === 'rock')), button: 'Got it',
  },
];

export const nextTip = (c: TipContext, seen: ReadonlySet<string>): Tip | null =>
  c.game.status !== 'playing' ? null : tips.find((t) => !seen.has(t.id) && t.when(c)) ?? null;

// ---- Remembering what has been seen ----

const KEY = 'tidewall-tips';
export interface Progress { started: boolean; seen: string[] }

export function loadProgress(): Progress {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (saved && Array.isArray(saved.seen)) return { started: Boolean(saved.started), seen: saved.seen };
  } catch { /* Private browsing: tips just show again next time. */ }
  return { started: false, seen: [] };
}

export function saveProgress(progress: Progress) {
  try {
    localStorage.setItem(KEY, JSON.stringify(progress));
  } catch { /* As above. */ }
}
