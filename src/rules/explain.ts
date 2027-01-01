import { canAfford, canPlay, intents, isFlooded, keyOf, same, shots, waterAt } from './game.ts';
import type { GameState, Point } from './types.ts';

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
  const floods = h >= s.config.maxHeight ? 'Never floods.'
    : isFlooded(s, at) ? 'Under water now.'
    : isFlooded(s, at, s.turn + 1) ? 'Floods when you end this turn.'
    : floodsIn(s, h);
  if (same(at, s.lighthouse)) return { title: 'Your lighthouse', text: `It can take ${plural(Math.max(s.hp, 0), 'more hit')}. Raiders next to it attack every turn.` };
  if (raider) {
    const hits = shots(s).filter((x) => x.target === raider.id).length * s.config.towerDamage;
    const plan = intents(s).find((i) => i.id === raider.id);
    const next = !plan ? 'Your towers will finish it this turn.'
      : plan.type === 'wait' ? 'It has nowhere to go this turn.'
      : plan.type === 'attack' ? `It will attack ${same(plan.to, s.lighthouse) ? 'the lighthouse' : 'a tower'}.`
      : raider.kind === 'raider' && isFlooded(s, plan.to, s.turn + 1) ? 'It’s about to walk onto a tile that floods, and drown.' : 'It moves where its arrow points.';
    const nature = raider.kind === 'swimmer' ? 'Crosses water and can’t drown. ' : '';
    return { title: `${raider.kind === 'swimmer' ? 'Swimmer' : 'Raider'}, ${raider.hp} health`, text: `${nature}${hits && plan ? `Your towers will do ${hits} damage. ` : ''}${next}` };
  }
  if (tower) return { title: `Tower, ${tower.hp} health`, text: `Hits the raider closest to the lighthouse, up to ${plural(s.config.towerRange, 'tile')} away. ${floods}` };
  const feature = s.features[keyOf(at)];
  if (feature === 'forest') return { title: 'Forest', text: `Blocks raiders. Fell it for wood. ${floods}` };
  if (feature === 'rock') return { title: 'Rock', text: `Blocks raiders. Quarry it for stone. ${floods}` };
  return { title: groundNames[h] ?? 'Ground', text: floods };
}

function floodsIn(s: GameState, height: number): string {
  for (let i = 2; i <= s.config.forecastTurns; i++) {
    if (height < waterAt(s.config, s.turn + i)) return `Floods in ${i} turns.`;
  }
  return 'Dry for the turns ahead.';
}

/** One or two sentences on what ending the turn did, or null if nothing much happened. */
export function report(prev: GameState, next: GameState): string | null {
  const damage = new Map<number, number>();
  for (const shot of shots(prev)) damage.set(shot.target, (damage.get(shot.target) ?? 0) + prev.config.towerDamage);
  const shotDown = prev.raiders.filter((r) => (damage.get(r.id) ?? 0) >= r.hp).length;
  const drowned = prev.raiders.filter((r) => !next.raiders.some((n) => n.id === r.id)).length - shotDown;
  const lost = prev.towers.length - next.towers.length;
  const lines = [
    prev.hp > next.hp && `The lighthouse took ${plural(prev.hp - next.hp, 'hit')}.`,
    lost > 0 && `You lost ${plural(lost, 'tower')}.`,
    shotDown > 0 && `Your towers stopped ${plural(shotDown, 'raider')}.`,
    drowned > 0 && `The tide drowned ${plural(drowned, 'raider')}.`,
  ].filter(Boolean);
  return lines.length ? lines.join(' ') : null;
}
