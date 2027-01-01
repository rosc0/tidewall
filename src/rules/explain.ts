import { canAfford, canPlay, damageTaken, intents, isFlooded, keyOf, reduce, same, towerPower, waterAt } from './game.ts';
import type { GameState, Point, Raider } from './types.ts';

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Why a card in hand cannot be paid for, or null if it can. */
export function whyNotCard(s: GameState, id: string): string | null {
  if (canAfford(s, id)) return null;
  const card = s.cards[id];
  if (s.energy < card.energy) return 'No energy left this turn. End the turn to get more.';
  const wood = (card.wood ?? 0) - s.wood;
  if (wood > 0) return `${card.name} needs ${wood} more wood. Play Fell on a tree to get some.`;
  return `${card.name} needs ${(card.stone ?? 0) - s.stone} more stone. Play Quarry on a rock to get some.`;
}

/** Why the chosen card cannot be played on a tile, or null if it can. */
export function whyNotTile(s: GameState, index: number, at: Point): string | null {
  const id = s.hand[index];
  if (!id || canPlay(s, index, at)) return null;
  const card = s.cards[id];
  const poor = whyNotCard(s, id);
  if (poor) return poor;
  if (same(at, s.lighthouse)) return 'Cards can’t be played on the lighthouse.';
  if (s.raiders.some((r) => same(r, at))) return 'There’s a raider in the way.';
  const feature = s.features[keyOf(at)];
  if (card.target === 'forest' && feature !== 'forest') return `${card.name} only works on trees.`;
  if (card.target === 'rock' && feature !== 'rock') return `${card.name} only works on rocks.`;
  const builds = card.effects.some((e) => e.type === 'build');
  if (isFlooded(s, at) && (feature || builds)) return 'That tile is under water. Wait for the tide to drop.';
  if (feature || s.towers.some((t) => same(t, at))) return `${card.name} needs an empty tile.`;
  if (builds) return 'Raiders land on the top row, so nothing can be built there.';
  return card.effects.some((e) => e.type === 'height' && e.delta > 0) ? 'That tile is as high as it goes.' : 'That tile is as low as it goes.';
}

export const groundNames = ['Wet sand', 'Dry sand', 'Grass', 'High rock'];

/** Name and plain description of whatever is on a tile. */
export function describe(s: GameState, at: Point): { title: string; text: string } {
  const h = s.heights[at.y][at.x];
  const raider = s.raiders.find((r) => same(r, at));
  const tower = s.towers.find((t) => same(t, at));
  const floods = whenFloods(s, at);
  if (same(at, s.lighthouse)) return { title: 'Your lighthouse', text: `It can take ${plural(Math.max(s.hp, 0), 'more hit')}. Raiders next to it attack every turn.` };
  if (raider) {
    const hits = damageTaken(s).get(raider.id) ?? 0;
    const plan = intents(s).find((i) => i.id === raider.id);
    const next = !plan ? 'Your towers will finish it this turn.'
      : plan.type === 'wait' ? 'It has nowhere to go this turn.'
      : plan.type === 'attack' ? `It will attack ${same(plan.to, s.lighthouse) ? 'the lighthouse' : 'a tower'}.`
      : 'It moves where its arrow points.';
    if (plan && forecast(s).drowned.includes(raider.id)) return { title: `Raider, ${raider.hp} health`, text: 'The tide will drown it when you end this turn.' };
    const nature = raider.kind === 'swimmer' ? 'Crosses water and can’t drown. ' : '';
    return { title: `${raider.kind === 'swimmer' ? 'Swimmer' : 'Raider'}, ${raider.hp} health`, text: `${nature}${hits && plan ? `Your towers will do ${hits} damage. ` : ''}${next}` };
  }
  if (tower) return { title: `Tower, ${tower.hp} health`, text: `${powerText(s, at)} Hits the raider closest to the lighthouse. ${floods}` };
  const feature = s.features[keyOf(at)];
  if (feature === 'forest') return { title: 'Forest', text: `Blocks raiders. Fell it for wood. ${floods}` };
  if (feature === 'rock') return { title: 'Rock', text: `Blocks raiders. Quarry it for stone. ${floods}` };
  return { title: groundNames[h] ?? 'Ground', text: floods };
}

function powerText(s: GameState, at: Point): string {
  const { range, damage } = towerPower(s, at);
  return `Range ${range}, ${damage} damage.`;
}

function whenFloods(s: GameState, at: Point): string {
  const height = s.heights[at.y][at.x];
  if (height >= Math.max(...s.config.tide)) return 'Never floods.';
  if (isFlooded(s, at)) return 'Under water now.';
  if (isFlooded(s, at, s.turn + 1)) return 'Floods when you end this turn.';
  for (let i = 2; i <= s.config.forecastTurns; i++) {
    if (height < waterAt(s.config, s.turn + i)) return `Floods in ${i} turns.`;
  }
  return 'Dry for the turns ahead.';
}

/** What ending a turn does, worked out by comparing before and after. */
export interface Outcome { shot: number[]; drowned: number[]; flooded: Point[]; broken: Point[]; hits: number }

function compare(prev: GameState, next: GameState): Outcome {
  const damage = damageTaken(prev);
  const gone = prev.raiders.filter((r) => !next.raiders.some((n) => n.id === r.id));
  const isShot = (r: Raider) => (damage.get(r.id) ?? 0) >= r.hp;
  const lost = prev.towers.filter((t) => !next.towers.some((n) => same(n, t)));
  const floods = (p: Point) => isFlooded(prev, p, next.turn);
  return {
    shot: gone.filter(isShot).map((r) => r.id), drowned: gone.filter((r) => !isShot(r)).map((r) => r.id),
    flooded: lost.filter(floods), broken: lost.filter((p) => !floods(p)), hits: prev.hp - next.hp,
  };
}

/** What will happen if the turn ends now. */
export const forecast = (s: GameState): Outcome => compare(s, reduce(s, { type: 'endTurn' }));

/** The forecast as a sentence, or null if nothing much will happen. */
export function forecastText(s: GameState): string | null {
  const o = forecast(s);
  const count = (n: number, one: string, verb: string) => n > 0 && `${plural(n, one)} ${n === 1 ? `${verb}s` : verb}`;
  const parts = [
    o.hits > 0 && `the lighthouse takes ${plural(o.hits, 'hit')}`,
    count(o.drowned.length, 'raider', 'drown'),
    o.shot.length > 0 && `${plural(o.shot.length, 'raider')} ${o.shot.length === 1 ? 'is' : 'are'} shot`,
    count(o.flooded.length, 'tower', 'flood'),
    o.broken.length > 0 && `raiders destroy ${plural(o.broken.length, 'tower')}`,
  ].filter(Boolean);
  return parts.length ? `If you end now: ${parts.join(', ')}.` : null;
}

/** What the tile will be like if the chosen card is played there. */
export function previewText(s: GameState, index: number, at: Point): string {
  const card = s.cards[s.hand[index]];
  const after = reduce(s, { type: 'play', card: index, at });
  const h = after.heights[at.y][at.x];
  const built = after.towers.some((t) => same(t, at));
  const ground = card.effects.some((e) => e.type === 'height') ? `Becomes ${(groundNames[h] ?? 'ground').toLowerCase()}. ` : '';
  return `${ground}${built ? `${powerText(after, at)} ` : ''}${whenFloods(after, at)}`;
}

/** One or two sentences on what ending the turn did, or null if nothing much happened. */
export function report(prev: GameState, next: GameState): string | null {
  const o = compare(prev, next);
  const lines = [
    o.hits > 0 && `The lighthouse took ${plural(o.hits, 'hit')}.`,
    o.flooded.length > 0 && `The tide took ${plural(o.flooded.length, 'tower')}.`,
    o.broken.length > 0 && `Raiders destroyed ${plural(o.broken.length, 'tower')}.`,
    o.shot.length > 0 && `Your towers stopped ${plural(o.shot.length, 'raider')}.`,
    o.drowned.length > 0 && `The tide drowned ${plural(o.drowned.length, 'raider')}.`,
  ].filter(Boolean);
  return lines.length ? lines.join(' ') : null;
}
